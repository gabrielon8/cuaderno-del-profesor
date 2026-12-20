// «Aventura en el Cole» (el juego del maestro): aciertos por asignatura y tema de cada alumno.
// El juego solo conoce el código y el apodo; aquí se unen con el «Usuario juego» de la ficha.
import { live } from './grading';
import { matchStudent } from './pasteGrades';
import { transact } from './store';
import type { Doc, Student } from './types';

export const GAME_MIN = 10, GAME_STRONG = 80, GAME_WEAK = 60; // como en el informe del juego

export interface GameTopic { subject: string; topic: string; p: number; n: number }
export interface GameSummary { total: number; pct: number | null; weak: GameTopic[]; strong: GameTopic[]; at?: string }

export function gameSummary(s: Student): GameSummary | null {
  const st = s.gameStats;
  if (!st) return null;
  const topics: GameTopic[] = [];
  let ok = 0, n = 0;
  for (const [subject, ts] of Object.entries(st)) for (const [topic, v] of Object.entries(ts ?? {})) {
    if (!Array.isArray(v) || !v[1]) continue;
    ok += v[0]; n += v[1];
    topics.push({ subject, topic, p: Math.round((100 * v[0]) / v[1]), n: v[1] });
  }
  const sure = topics.filter((t) => t.n >= GAME_MIN);
  return {
    total: n, pct: n ? Math.round((100 * ok) / n) : null, at: s.gameAt,
    weak: sure.filter((t) => t.p < GAME_WEAK).sort((a, b) => a.p - b.p),
    strong: sure.filter((t) => t.p >= GAME_STRONG).sort((a, b) => b.p - a.p),
  };
}

const lc = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
/** «restar llevando (Matemáticas, 45 %)» para la junta; sin % para la familia. */
export const topicText = (t: GameTopic, pct = true) => `${lc(t.topic)} (${t.subject}${pct ? `, ${t.p} %` : ''})`;

export interface GameRow { codigo?: string; code?: string; apodo?: string; nick?: string; stats?: Record<string, Record<string, [number, number]>> }

const normCode = (c?: string) => (c ?? '').trim().toUpperCase().replace(/\s+/g, '');

/** Guarda los aciertos de cada código en el alumno con ese «Usuario juego». Devuelve los unidos y los códigos sin alumno. */
export function applyGameRows(doc: Doc, rows: GameRow[], at = new Date().toISOString().slice(0, 10)) {
  const byCode = new Map(live(doc.students).filter((s) => s.gameUser?.trim()).map((s) => [normCode(s.gameUser), s]));
  const matched: Student[] = [], unknown: string[] = [];
  transact('Datos del juego', (tx) => {
    for (const r of rows) {
      const code = normCode(r.codigo ?? r.code);
      const s = byCode.get(code);
      if (!s) { if (code) unknown.push(`${code}${r.apodo ?? r.nick ? ` (${r.apodo ?? r.nick})` : ''}`); continue; }
      if (!r.stats || typeof r.stats !== 'object') continue;
      tx.patch('students', s.id, { gameStats: r.stats, gameAt: at });
      matched.push(s);
    }
  }, { auto: true });
  return { matched, unknown };
}

// ---------- Conexión directa (en este dispositivo) ----------

const LS = 'cuaderno.juego';
export const DEFAULT_GAME_URL = 'https://calm-wind-ff4a.profe20.workers.dev';
export interface GameConn { url: string; key: string; last?: number }
export function gameConn(): GameConn | null {
  try {
    const c = JSON.parse(localStorage.getItem(LS) ?? 'null');
    if (c?.url) c.url = String(c.url).replace('.galvarezmarquez.workers.dev', '.profe20.workers.dev'); // dirección antigua, que no existe
    return c?.url && c?.key ? c : null;
  } catch { return null; }
}
export function setGameConn(c: GameConn | null) {
  try { if (c) localStorage.setItem(LS, JSON.stringify(c)); else localStorage.removeItem(LS); } catch { /* sin almacenamiento */ }
}

/** Pide al juego los aciertos de los alumnos del maestro (con su clave) y los guarda. */
export async function fetchGame(doc: Doc, c: GameConn) {
  const url = c.url.trim().replace(/\/+$/, '');
  let r: Response;
  try { r = await fetch(`${url}/api/teacher?export=1`, { headers: { 'x-teacher-key': c.key.trim() }, cache: 'no-store' }); }
  catch { throw new Error('no se pudo conectar con el juego (¿dirección bien escrita? ¿hay internet?)'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error('la clave del profe no es correcta');
  if (!r.ok) throw new Error(j.error ?? `el juego respondió ${r.status}`);
  setGameConn({ ...c, last: Date.now() });
  return applyGameRows(doc, (j.alumnos ?? []).map((a: any) => ({ code: a.code, nick: a.nick, stats: a.stats })));
}

// ---------- Códigos del juego en las fichas ----------

const CODE_RE = /\b([A-ZÁÉÍÓÚÑ]{2,8})\s*[-–]\s*(\d{4})\b/i;

/** Lee la hoja de códigos del juego (pegada del PDF, del CSV o escrita): una línea por alumno con su nombre y su código. */
export function parseCodeList(text: string): { name: string; code: string }[] {
  const out: { name: string; code: string }[] = [];
  const clean = (t: string) => t.replace(/^\s*\d+[\s.)·-]+/, '').replace(/^\s*\d+\s*$/, '').replace(/[;\t|"]+/g, ' ').replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim().replace(/^,|,$/g, '').trim();
  let prev = ''; // al copiar del PDF, el nombre y el código pueden quedar en líneas distintas
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(CODE_RE);
    if (!m) { const c = clean(line); if (c) prev = /[a-záéíóúñ]/i.test(c) ? c : ''; continue; }
    const code = `${m[1]}-${m[2]}`.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const name = clean(line.replace(m[0], ' ')) || prev;
    prev = '';
    if (name && !out.some((x) => x.code === code)) out.push({ name, code });
  }
  return out;
}

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function findByName(list: Student[], name: string): Student | undefined {
  const hit = matchStudent(name, list);
  if (hit) return hit;
  const words = fold(name).split(/[\s,]+/).filter((w) => w.length >= 3);
  if (!words.length) return undefined;
  const c = list.filter((s) => { const p = fold(`${s.firstName} ${s.lastName}`).split(/\s+/); return words.every((w) => p.some((x) => x.startsWith(w))); });
  return c.length === 1 ? c[0] : undefined;
}

/** Pone el «Usuario juego» a los alumnos de la lista (buscando primero en `groupId`, si se da). */
export function assignGameCodes(doc: Doc, list: { name: string; code: string }[], groupId?: string) {
  const all = live(doc.students);
  const inGroup = groupId ? all.filter((s) => s.groupId === groupId) : all;
  const set: string[] = [], same: string[] = [], missing: string[] = [];
  transact('Códigos del juego', (tx) => {
    for (const { name, code } of list) {
      const s = findByName(inGroup, name) ?? (groupId ? findByName(all, name) : undefined);
      if (!s) { missing.push(`${name} (${code})`); continue; }
      if (normCode(s.gameUser) === code) { same.push(s.firstName); continue; }
      tx.patch('students', s.id, { gameUser: code });
      set.push(`${s.firstName} ${s.lastName}`);
    }
  });
  return { set, same, missing };
}
