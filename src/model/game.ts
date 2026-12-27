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
    if (c?.url) c.url = String(c.url).replace(/^(https:\/\/calm-wind-ff4a)\.[^.]+(?=\.workers\.dev)/, '$1.profe20'); // dirección antigua, que no existe
    return c?.url && c?.key ? c : null;
  } catch { return null; }
}
/** Dirección del panel del profe del juego: la conectada en este dispositivo o, si no hay, la de siempre. Nunca lleva la clave. */
export const gamePanelUrl = (base = gameConn()?.url ?? DEFAULT_GAME_URL) =>
  `${base.trim().replace(/\/+$/, '').replace(/\/(profe|index)\.html$/, '')}/profe.html`;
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

/** Códigos cambiados en el panel del juego: busca la ficha por el código antiguo y pone el nuevo. */
export function changeGameCodes(doc: Doc, list: { de: string; a: string }[]) {
  const norm = (x?: string) => String(x ?? '').trim().toUpperCase();
  const students = live(doc.students);
  let already = 0; const unknown: string[] = []; const set: [string, string][] = [];
  for (const c of list) {
    const to = norm(c.a); const hit = students.filter((s) => norm(s.gameUser) === norm(c.de));
    if (norm(c.de) && to && hit.length) hit.forEach((s) => set.push([s.id, to]));
    else if (to && students.some((s) => norm(s.gameUser) === to)) already++;
    else unknown.push(norm(c.de));
  }
  if (set.length) transact('Códigos del juego cambiados', (tx) => set.forEach(([id, code]) => tx.patch('students', id, { gameUser: code })));
  return { changed: set.length, already, unknown };
}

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
const wordsOf = (t: string) => fold(t).split(/[\s,.-]+/).filter((w) => w.length >= 2);
/** Cuántas palabras del nombre de la lista coinciden con las del alumno (una empieza por la otra). */
function overlap(name: string, s: Student) {
  const p = wordsOf(`${s.firstName} ${s.lastName}`);
  return wordsOf(name).filter((w) => w.length >= 3 && p.some((x) => x.length >= 3 && (x.startsWith(w) || w.startsWith(x)))).length;
}
function findByName(list: Student[], name: string): Student | undefined {
  const hit = matchStudent(name, list);
  if (hit) return hit;
  const scored = list.map((s) => ({ s, n: overlap(name, s) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n);
  if (!scored.length || (scored[1] && scored[1].n === scored[0].n)) return undefined;
  return scored[0].s;
}

/** «Apellidos, Nombre» → partes; sin coma, la primera palabra es el nombre. */
export function splitListName(name: string): { firstName: string; lastName: string } {
  const t = name.replace(/\s+/g, ' ').trim();
  const i = t.indexOf(',');
  if (i >= 0) return { lastName: t.slice(0, i).trim(), firstName: t.slice(i + 1).trim() };
  const [f, ...r] = t.split(' ');
  return { firstName: f, lastName: r.join(' ') };
}

/**
 * Pone el «Usuario juego» a los alumnos de la lista (buscando primero en `groupId`, si se da).
 * Con `rename`, además les deja el nombre y los apellidos exactamente como en la lista.
 * Primero busca por el código (si ya lo tenían puesto) y luego por el nombre.
 */
export function assignGameCodes(doc: Doc, list: { name: string; code: string }[], groupId?: string, rename = false) {
  const all = live(doc.students);
  const inGroup = groupId ? all.filter((s) => s.groupId === groupId) : all;
  const set: string[] = [], same: string[] = [], missing: string[] = [], renamed: string[] = [];
  const used = new Set<string>();
  transact(rename ? 'Nombres y códigos del juego' : 'Códigos del juego', (tx) => {
    for (const { name, code } of list) {
      const free = (l: Student[]) => l.filter((x) => !used.has(x.id));
      const s = free(inGroup).find((x) => normCode(x.gameUser) === code)
        ?? findByName(free(inGroup), name) ?? (groupId ? findByName(free(all), name) : undefined);
      if (!s) { missing.push(`${name} (${code})`); continue; }
      used.add(s.id);
      const patch: Partial<Student> = {};
      if (normCode(s.gameUser) !== code) patch.gameUser = code;
      if (rename) {
        const n = splitListName(name);
        if (n.firstName && (n.firstName !== s.firstName || n.lastName !== s.lastName)) {
          patch.firstName = n.firstName; patch.lastName = n.lastName;
          renamed.push(`${s.lastName}, ${s.firstName} → ${n.lastName}, ${n.firstName}`);
        }
      }
      if (!Object.keys(patch).length) { same.push(s.firstName); continue; }
      tx.patch('students', s.id, patch);
      if (patch.gameUser) set.push(`${patch.firstName ?? s.firstName} ${patch.lastName ?? s.lastName}`);
    }
  });
  return { set, same, missing, renamed };
}
