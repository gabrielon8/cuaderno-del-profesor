import { alertsVia } from '../model/phoneAlerts';
// Sincronización en los dos sentidos con Google Calendar.
//
//  1. Baja los eventos del calendario elegido que cambiaron desde la última vez
//     (entre 60 días atrás y 400 días adelante) y los fusiona: gana el cambio más reciente.
//  2. Sube los eventos de la app que cambiaron desde la última subida en ESTE dispositivo.
//
// Los eventos creados en la app tienen en Google un id fijo derivado del suyo
// (gcalIdFor), así que dos dispositivos que suben el mismo evento no lo duplican.
import { useSyncExternalStore } from 'react';
import { fromGoogle, gcalIdFor, localIdFor, sameEvent, toGoogle, type GEvent, isTaskEvent } from '../model/calendar';
import { getDoc, mergeIn } from '../model/store';
import { hasMiDia } from '../model/midia';
import { emptyDoc, type CalEvent } from '../model/types';

const API = 'https://www.googleapis.com/calendar/v3';

export interface CalendarInfo { id: string; summary: string; primary?: boolean; accessRole?: string }

export interface CalendarApi {
  calendars(): Promise<CalendarInfo[]>;
  /** Todos los eventos (instancias sueltas) del intervalo, incluidos los cancelados. */
  list(calendarId: string, p: { timeMin: string; timeMax: string; updatedMin?: string }): Promise<GEvent[]>;
  update(calendarId: string, id: string, body: object): Promise<GEvent>;
  insert(calendarId: string, body: object): Promise<GEvent>;
  remove(calendarId: string, id: string): Promise<void>;
}

export class CalendarError extends Error {
  constructor(message: string, public status: number, public reason = '') { super(message); }
}

export function restCalendar(getToken: () => Promise<string>): CalendarApi {
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await getToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!res.ok) {
      let msg = res.statusText, reason = '';
      try { const j = await res.json(); msg = j.error?.message ?? msg; reason = j.error?.errors?.[0]?.reason ?? j.error?.status ?? ''; } catch { /* sin cuerpo */ }
      throw new CalendarError(`Google Calendar: ${msg}`, res.status, reason);
    }
    return res;
  }
  const cal = (id: string) => `${API}/calendars/${encodeURIComponent(id)}/events`;
  return {
    async calendars() {
      const r = await (await call(`${API}/users/me/calendarList?minAccessRole=writer&fields=items(id,summary,primary,accessRole)`)).json();
      return r.items ?? [];
    },
    async list(calendarId, p) {
      const out: GEvent[] = [];
      let page = '';
      do {
        const qs = new URLSearchParams({ singleEvents: 'true', showDeleted: 'true', maxResults: '2500', timeMin: p.timeMin, timeMax: p.timeMax });
        if (p.updatedMin) qs.set('updatedMin', p.updatedMin);
        if (page) qs.set('pageToken', page);
        const r = await (await call(`${cal(calendarId)}?${qs}`)).json();
        out.push(...(r.items ?? []));
        page = r.nextPageToken ?? '';
      } while (page);
      return out;
    },
    async update(calendarId, id, body) {
      return (await call(`${cal(calendarId)}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(body) })).json();
    },
    async insert(calendarId, body) {
      return (await call(cal(calendarId), { method: 'POST', body: JSON.stringify(body) })).json();
    },
    async remove(calendarId, id) {
      await call(`${cal(calendarId)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
  };
}

// ---------- Estado de este dispositivo ----------

export interface CalMeta {
  calendarId: string;
  /** Hasta cuándo se han bajado cambios (ISO). */
  lastPull?: string;
  /** Por evento: el _ts que tenía cuando se subió o se bajó en este dispositivo. */
  synced: Record<string, number>;
  /** Si se subieron sin aviso (avisos en la app del móvil). Al cambiarlo se vuelven a subir los que tienen aviso. */
  silent?: boolean;
  /** Ya se han quitado de Google los avisos de tareas que se subían antes como eventos. */
  noTasks?: boolean;
}

const KEY = 'midia-gcal';
export interface CalSettings { on: boolean; calendarId: string; calendarName?: string }
export function loadCalSettings(): CalSettings {
  try { return { on: true, calendarId: 'primary', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { on: true, calendarId: 'primary' }; }
}
export function saveCalSettings(s: CalSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sin almacenamiento */ }
  // Otro calendario: hay que bajarlo entero y volver a subir lo de la app.
  const m = loadCalMeta();
  if (m.calendarId !== s.calendarId) saveCalMeta({ calendarId: s.calendarId, synced: {} });
}
const META_KEY = 'midia-gcal-meta';
export function loadCalMeta(): CalMeta {
  try { return { calendarId: loadCalSettings().calendarId, synced: {}, ...JSON.parse(localStorage.getItem(META_KEY) ?? '{}') }; } catch { return { calendarId: 'primary', synced: {} }; }
}
export function saveCalMeta(m: CalMeta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch { /* sin almacenamiento */ }
}

// ---------- Una pasada ----------

/** Eventos que el Cuaderno subió como cosa del cole. */
export const isSchool = (g: GEvent) => !!g.extendedProperties?.private?.cuadernoId && g.extendedProperties.private.personal !== '1';

export interface CalResult { pulled: number; pushed: number; removed: number; meta: CalMeta }

const iso = (ms: number) => new Date(ms).toISOString();

export async function syncCalendarOnce(api: CalendarApi, meta: CalMeta = loadCalMeta(), now = Date.now()): Promise<CalResult> {
  const calId = meta.calendarId || 'primary';
  const synced = { ...meta.synced };
  const silent = alertsVia(getDoc()) === 'app';
  const force = new Set<string>(); // eventos que hay que volver a subir aunque vengan de Google
  const window = { timeMin: iso(now - 60 * 864e5), timeMax: iso(now + 400 * 864e5) };
  const startedAt = iso(now - 2 * 60e3); // margen por relojes desajustados

  // 1. Bajar lo que cambió en Google.
  let items: GEvent[];
  try {
    items = await api.list(calId, { ...window, updatedMin: meta.lastPull });
  } catch (e: any) {
    if (meta.lastPull && (e?.status === 410 || e?.status === 400)) items = await api.list(calId, window);
    else throw e;
  }
  const incoming = emptyDoc();
  let pulled = 0;
  const doc = getDoc();
  let ts = Math.max(now, ...Object.values(doc.events).map((r) => r._ts + 1));
  for (const g of items) {
    // Lo del cole (creado por el Cuaderno) se queda en el Cuaderno.
    if (isSchool(g)) continue;
    const id = localIdFor(g);
    // Un aviso de tarea que siga en Google se quita allí; lo que diga Google de él no toca el cuaderno.
    if (isTaskEvent(id)) {
      if (g.status !== 'cancelled') {
        try { await api.remove(calId, g.id); } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
      }
      continue;
    }
    const local = doc.events[id] as CalEvent | undefined;
    const gUpdated = g.updated ? Date.parse(g.updated) : now;
    // Si en la app se cambió después que en Google, gana la app (se sube en el paso 2).
    if (local && local._ts > gUpdated && synced[id] !== local._ts) continue;
    // Mientras Google tenga los eventos sin aviso (o al volver a Google Calendar), el aviso que vale es el del cuaderno.
    const data = fromGoogle(g, local && !local._del ? local : undefined, undefined, silent || !!meta.silent, hasMiDia(doc));
    if (!data) {
      if (local && !local._del) {
        incoming.events[id] = { ...local, _del: true, _ts: ts, _dev: 'gcal' };
        synced[id] = ts++; pulled++;
      }
      continue;
    }
    if (local && !local._del && sameEvent(local, data)) { synced[id] = local._ts; continue; }
    if (silent && !local && data.remind?.length) force.add(id); // nuevo en Google con aviso: se le quita allí (avisa la app)
    incoming.events[id] = { ...data, _ts: ts, _dev: 'gcal' };
    synced[id] = ts++; pulled++;
  }
  if (pulled) mergeIn({ ...incoming, schema: emptyDoc().schema });

  // 2. Subir lo que cambió en la app.
  // Si se ha cambiado por dónde llegan los avisos, se vuelven a subir los eventos con aviso (con él o sin él). 
  if (!!meta.silent !== silent) for (const e of Object.values(getDoc().events)) if (e.remind?.length && !e._del) { delete synced[e.id]; force.add(e.id); }
  for (const id of force) delete synced[id];
  // Una vez: quitar de Google los avisos de tareas subidos antes.
  if (!meta.noTasks) for (const e of Object.values(getDoc().events)) if (isTaskEvent(e.id) && !e._del) delete synced[e.id];
  let pushed = 0, removed = 0;
  for (const r of Object.values(getDoc().events)) {
    if (synced[r.id] === r._ts) continue;
    if (isTaskEvent(r.id)) {
      try { await api.remove(calId, gcalIdFor(r)); removed++; } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
      synced[r.id] = r._ts;
      continue;
    }
    if (r._dev === 'gcal' && !force.has(r.id)) { synced[r.id] = r._ts; continue; } // lo bajó otro dispositivo: ya está en Google
    const gid = gcalIdFor(r);
    if (r._del) {
      try { await api.remove(calId, gid); removed++; } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
      synced[r.id] = r._ts;
      continue;
    }
    const body = toGoogle(r, undefined, silent);
    try {
      await api.update(calId, gid, body);
    } catch (e: any) {
      if (e?.status !== 404) throw e;
      if (r.gcalId) { synced[r.id] = r._ts; continue; } // se borró en Google y no podemos recrearlo con su id
      try { await api.insert(calId, body); } catch (e2: any) {
        if (e2?.status !== 409) throw e2;
        await api.update(calId, gid, body); // otro dispositivo lo creó a la vez
      }
    }
    synced[r.id] = r._ts;
    pushed++;
  }

  // Olvidar lo que ya no existe en el cuaderno.
  const events = getDoc().events;
  for (const id of Object.keys(synced)) if (!events[id]) delete synced[id];

  const next: CalMeta = { calendarId: calId, lastPull: startedAt, synced, noTasks: true, ...(silent ? { silent } : {}) };
  return { pulled, pushed, removed, meta: next };
}

// ---------- Estado para la interfaz ----------


export interface CalState {
  phase: 'off' | 'idle' | 'syncing' | 'error' | 'needs-consent';
  lastSync?: number;
  error?: string;
  last?: { pulled: number; pushed: number; removed: number };
}
let calState: CalState = { phase: loadCalSettings().on ? 'idle' : 'off' };
const calSubs = new Set<() => void>();
const setCal = (p: Partial<CalState>) => { calState = { ...calState, ...p }; calSubs.forEach((s) => s()); };
export const useCalSync = () => useSyncExternalStore((l) => (calSubs.add(l), () => calSubs.delete(l)), () => calState);

/** Paso de calendario para cada sincronización (lo engancha DrivePanel). */
export function calendarStep(api: CalendarApi): () => Promise<void> {
  return async () => {
    if (!loadCalSettings().on) { setCal({ phase: 'off' }); return; }
    setCal({ phase: 'syncing', error: undefined });
    try {
      const r = await syncCalendarOnce(api);
      saveCalMeta(r.meta);
      setCal({ phase: 'idle', lastSync: Date.now(), last: { pulled: r.pulled, pushed: r.pushed, removed: r.removed } });
    } catch (e: any) {
      const consent = e?.status === 401 || (e?.status === 403 && /scope|insufficient|permission/i.test(`${e?.reason} ${e?.message}`));
      const disabled = e?.status === 403 && /accessNotConfigured|has not been used|disabled/i.test(`${e?.reason} ${e?.message}`);
      setCal({
        phase: consent && !disabled ? 'needs-consent' : 'error',
        error: disabled ? 'La API de Google Calendar no está activada en el proyecto de Google Cloud (ver docs/GOOGLE-CLOUD.md, paso 2).' : String(e?.message ?? e),
      });
    }
  };
}
export const calendarOff = () => setCal({ phase: 'off' });
