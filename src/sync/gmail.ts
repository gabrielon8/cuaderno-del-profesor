import { useSyncExternalStore } from 'react';
import { connectedEmail, loadGis } from './drive';
import type { MailAttachment, MailMsg } from '../model/mail';

/**
 * Lectura (solo lectura) de la etiqueta «EducaMadrid» de la Gmail del cuaderno, para «📥 Correo».
 * El permiso de Gmail se pide aparte del de Drive, solo cuando el maestro pulsa «Conectar Gmail»:
 * así quien no lo use no ve otra ventana de Google.
 */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const MAIL_LABEL = 'EducaMadrid';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const ON_KEY = 'cuaderno-gmail-on';
const TOKEN_KEY = 'cuaderno-gmailtoken';
const ls = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
export const clientId = () => ls('cuaderno-gclient') || import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export const gmailOn = () => ls(ON_KEY) === '1';

let token = '', expires = 0, client: any = null, pending: Promise<string> | null = null;
try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null'); if (t?.expires > Date.now()) { token = t.token; expires = t.expires; } } catch { /* nada */ }

async function getToken(interactive: boolean): Promise<string> {
  if (!interactive && token && Date.now() < expires) return token;
  if (pending) return pending;
  pending = (async () => {
    await loadGis();
    const cid = clientId();
    if (!cid) throw new Error('Primero conecta Google Drive en «💾 Copias y datos».');
    const hint = connectedEmail();
    client = window.google.accounts.oauth2.initTokenClient({ client_id: cid, scope: GMAIL_SCOPE, callback: () => {}, ...(hint ? { login_hint: hint } : {}) });
    return await new Promise<string>((resolve, reject) => {
      client.callback = (r: any) => {
        if (r.error) return reject(new Error(r.error_description || r.error));
        if (!String(r.scope ?? '').includes('gmail.readonly')) return reject(new Error('No se marcó el permiso de leer el correo en la ventana de Google.'));
        token = r.access_token; expires = Date.now() + (Number(r.expires_in) - 60) * 1000;
        try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, expires })); localStorage.setItem(ON_KEY, '1'); } catch { /* nada */ }
        resolve(token);
      };
      client.error_callback = (e: any) => reject(new Error(e?.type === 'popup_closed' ? 'Se cerró la ventana de Google.' : e?.message || e?.type || 'No se pudo conectar'));
      client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
    });
  })().finally(() => { pending = null; });
  return pending;
}

export function gmailOff() {
  if (token) window.google?.accounts.oauth2.revoke(token, () => {});
  token = ''; expires = 0;
  try { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(ON_KEY); } catch { /* nada */ }
  set({ phase: 'off', msgs: [], error: '' });
}

async function call(path: string, interactive = false): Promise<any> {
  const t = await getToken(interactive);
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${t}` } });
  if (r.status === 401) { token = ''; throw new Error('Hay que volver a conectar Gmail.'); }
  if (!r.ok) {
    let m = r.statusText;
    try { const j = await r.json(); m = j.error?.message ?? m; } catch { /* nada */ }
    if (/has not been used|is disabled|accessNotConfigured/i.test(m)) m = 'La API de Gmail no está activada en tu proyecto de Google Cloud (mira docs/GOOGLE-CLOUD.md, paso 2).';
    throw new Error(m);
  }
  return r.json();
}

const b64 = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/');
function decodeText(data?: string): string {
  if (!data) return '';
  const bin = atob(b64(data));
  return new TextDecoder('utf-8').decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const htmlToText = (h: string) => {
  const d = new DOMParser().parseFromString(h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n'), 'text/html');
  return (d.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
};

export function parseMessage(m: any): MailMsg {
  const h = (n: string) => m.payload?.headers?.find((x: any) => x.name.toLowerCase() === n)?.value ?? '';
  let plain = '', html = '';
  const atts: MailAttachment[] = [];
  const walk = (p: any) => {
    if (!p) return;
    if (p.filename && p.body?.attachmentId) atts.push({ name: p.filename, mime: p.mimeType, attId: p.body.attachmentId, size: p.body.size ?? 0 });
    else if (p.mimeType === 'text/plain' && !plain) plain = decodeText(p.body?.data);
    else if (p.mimeType === 'text/html' && !html) html = decodeText(p.body?.data);
    (p.parts ?? []).forEach(walk);
  };
  walk(m.payload);
  const d = new Date(Number(m.internalDate) || Date.parse(h('date')) || Date.now());
  const date = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const from = h('from').replace(/<[^>]*>/, '').replace(/"/g, '').trim() || h('from');
  return { id: m.id, from, subject: h('subject'), date, text: (plain || (html ? htmlToText(html) : m.snippet || '')).trim(), attachments: atts };
}

export async function downloadAttachment(msgId: string, a: MailAttachment): Promise<Blob> {
  const r = await call(`/messages/${msgId}/attachments/${a.attId}`);
  const bin = atob(b64(r.data));
  return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: a.mime || 'application/octet-stream' });
}

// ---------- Estado compartido (lista de correos de la etiqueta) ----------

export interface MailState { phase: 'off' | 'loading' | 'ok' | 'error' | 'needs-login'; msgs: MailMsg[]; error: string; at?: number }
let state: MailState = { phase: gmailOn() ? 'needs-login' : 'off', msgs: [], error: '' };
const subs = new Set<() => void>();
const set = (s: Partial<MailState>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };
export const mailMsgs = () => state.msgs;
export const useMail = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);

const cache = new Map<string, MailMsg>();
/** Trae los correos de los últimos 30 días de la etiqueta. `interactive` solo desde un toque (la ventana de Google). */
export async function fetchMail(interactive = false): Promise<void> {
  if (!interactive && !gmailOn()) return;
  set({ phase: 'loading', error: '' });
  try {
    const q = encodeURIComponent(`label:${MAIL_LABEL} newer_than:30d`);
    const list = await call(`/messages?q=${q}&maxResults=60`, interactive);
    const ids: string[] = (list.messages ?? []).map((x: any) => x.id);
    for (const id of ids) {
      if (!cache.has(id)) cache.set(id, parseMessage(await call(`/messages/${id}?format=full`)));
    }
    set({ phase: 'ok', msgs: ids.map((id) => cache.get(id)!).sort((a, b) => b.date.localeCompare(a.date)), at: Date.now() });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    set({ phase: /conectar|popup|ventana|interaction|consent/i.test(msg) ? 'needs-login' : 'error', error: msg });
  }
}
