// Planificador semanal y cuaderno de clase (diario de sesiones).
import { live } from './grading';
import { getDoc, transact, uid } from './store';
import type { Doc, Period, Session } from './types';

export const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

// ---------- Fechas (AAAA-MM-DD, sin husos horarios) ----------

const toDate = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
const fromDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => { const x = toDate(d); x.setUTCDate(x.getUTCDate() + n); return fromDate(x); };
/** 1 = lunes … 7 = domingo */
export const weekday = (d: string) => ((toDate(d).getUTCDay() + 6) % 7) + 1;
export const weekStart = (d: string) => addDays(d, 1 - weekday(d));
export const shortDate = (d: string) => toDate(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const longDate = (d: string) =>
  toDate(d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Curso escolar que contiene la fecha: del 1 de septiembre al 30 de junio. */
/** Fechas aproximadas de los trimestres del curso (se pueden cambiar al descargar). */
export function termRanges(d: string): { name: string; from: string; to: string }[] {
  const { start } = schoolYear(d);
  const y = Number(start.slice(0, 4));
  const own = (getDoc().settings?.perfil as any)?.profile?.terms as { from: string; to: string }[] | undefined;
  if (own?.length === 3 && own.every((t) => t.from && t.to) && schoolYear(own[0].from).start === start)
    return own.map((t, i) => ({ name: `${i + 1}.º trimestre`, from: t.from, to: t.to }));
  return [
    { name: '1.º trimestre', from: `${y}-09-01`, to: `${y}-12-22` },
    { name: '2.º trimestre', from: `${y + 1}-01-07`, to: `${y + 1}-03-31` },
    { name: '3.º trimestre', from: `${y + 1}-04-01`, to: `${y + 1}-06-30` },
  ];
}

export function schoolYear(d: string): { start: string; end: string } {
  const [y, m] = d.split('-').map(Number);
  const y0 = m >= 9 ? y : y - 1;
  return { start: `${y0}-09-01`, end: `${y0 + 1}-06-30` };
}

// ---------- Lectura ----------

export const periodsOf = (doc: Doc): Period[] => live(doc.periods).sort((a, b) => a.order - b.order);
export const slotId = (day: number, periodId: string) => `${day}|${periodId}`;
export const sessionId = (date: string, periodId: string) => `${date}|${periodId}`;
export const manualPeriod = (notebookId: string) => `nb:${notebookId}`;

const alive = <T extends { _del?: true }>(r: T | undefined) => (r && !r._del ? r : undefined);
export const slotAt = (doc: Doc, day: number, periodId: string) => alive(doc.slots[slotId(day, periodId)]);
export const sessionAt = (doc: Doc, date: string, periodId: string) => alive(doc.sessions[sessionId(date, periodId)]);
/** El periodo de vacaciones o festivo en el que cae una fecha, si cae en alguno. */
export const holidayOn = (doc: Doc, date: string) =>
  Object.values(doc.holidays ?? {}).find((h) => !h._del && h.from <= date && date <= h.to);
export const isDayOff = (doc: Doc, date: string) => !!alive(doc.days[date]) || !!holidayOn(doc, date);
/** Por qué no es lectivo: el nombre del periodo o la nota del día («No lectivo» si no hay ninguna). */
export const dayOffNote = (doc: Doc, date: string): string =>
  holidayOn(doc, date)?.name || alive(doc.days[date])?.note || '';

export function saveHoliday(h: { id?: string; name: string; from: string; to?: string }): string {
  const id = h.id ?? uid('hol_');
  const to = h.to && h.to >= h.from ? h.to : h.from;
  transact(h.id ? `Editar «${h.name}»` : `Añadir «${h.name}»`, (tx) => tx.put('holidays', { id, name: h.name.trim() || 'No lectivo', from: h.from, to }));
  return id;
}
export function removeHoliday(id: string) {
  transact('Borrar periodo no lectivo', (tx) => tx.remove('holidays', id));
}

/** Cuaderno que se da en esa fecha y franja: el de la sesión si lo tiene, si no el del horario. */
export function notebookAt(doc: Doc, date: string, periodId: string): string | undefined {
  const s = sessionAt(doc, date, periodId);
  if (s?.notebookId) return s.notebookId;
  const wd = weekday(date);
  return wd <= 5 && !isDayOff(doc, date) ? slotAt(doc, wd, periodId)?.notebookId : undefined;
}

export interface Occurrence { date: string; periodId: string }

/** Sesiones de un cuaderno según el horario, entre dos fechas (incluidas), sin días no lectivos. */
export function occurrences(doc: Doc, notebookId: string, from: string, to: string): Occurrence[] {
  const periods = periodsOf(doc).filter((p) => !p.label);
  const out: Occurrence[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) > 5 || isDayOff(doc, d)) continue;
    for (const p of periods) if (notebookAt(doc, d, p.id) === notebookId) out.push({ date: d, periodId: p.id });
  }
  return out;
}

export interface DiaryEntry { date: string; periodId: string; time: string; session?: Session }

/**
 * Sesiones de un cuaderno para el cuaderno de clase: las del horario desde el
 * inicio de curso hasta `to`, más las que se añadieron a mano. De la más reciente a la más antigua.
 */
export function diaryEntries(doc: Doc, notebookId: string, to: string): DiaryEntry[] {
  const { start } = schoolYear(to);
  const periods = new Map(periodsOf(doc).map((p) => [p.id, p]));
  const map = new Map<string, DiaryEntry>();
  for (const o of occurrences(doc, notebookId, start, to)) {
    const p = periods.get(o.periodId)!;
    map.set(sessionId(o.date, o.periodId), { ...o, time: `${p.start}–${p.end}` });
  }
  for (const s of live(doc.sessions)) {
    if (s.notebookId !== notebookId) continue;
    const p = periods.get(s.periodId);
    map.set(s.id, { date: s.date, periodId: s.periodId, time: p ? `${p.start}–${p.end}` : '', session: s });
  }
  for (const e of map.values()) e.session ??= sessionAt(doc, e.date, e.periodId);
  const order = (e: DiaryEntry) => `${e.date} ${periods.get(e.periodId)?.start ?? '99'}`;
  return [...map.values()].sort((a, b) => order(b).localeCompare(order(a)));
}

// ---------- Horario ----------

const DEFAULT_PERIODS: [string, string, string?][] = [
  ['09:00', '09:45'], ['09:45', '10:30'], ['10:30', '11:15'], ['11:15', '11:45', 'Recreo'],
  ['11:45', '12:30'], ['12:30', '13:15'], ['13:15', '14:00'],
];

let pc = 0;
const pid = () => `p_${Date.now().toString(36)}${(pc++).toString(36)}`;

/** Horario típico de Primaria (9:00–14:00 con recreo). */
export function createDefaultPeriods() {
  transact('Crear horario', (tx) => {
    DEFAULT_PERIODS.forEach(([start, end, label], i) => tx.put('periods', { id: pid(), start, end, label, order: i }));
  });
}

export function addPeriod() {
  const ps = periodsOf(getDoc());
  const last = ps.at(-1);
  const start = last?.end ?? '09:00';
  const [h, m] = start.split(':').map(Number);
  const t = h * 60 + m + 45;
  const end = `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  transact('Añadir franja', (tx) => tx.put('periods', { id: pid(), start, end, order: (last?.order ?? -1) + 1 }));
}

export function updatePeriod(id: string, partial: Partial<Pick<Period, 'start' | 'end' | 'label'>>) {
  transact('Editar franja', (tx) => tx.patch('periods', id, partial));
}

export function removePeriod(id: string) {
  const doc = getDoc();
  transact('Borrar franja', (tx) => {
    for (const s of live(doc.slots)) if (s.periodId === id) tx.remove('slots', s.id);
    tx.remove('periods', id);
  });
}

/** Qué se da en una casilla del horario (vacío = nada). */
export function setSlot(day: number, periodId: string, value: { notebookId?: string; text?: string } | null) {
  const id = slotId(day, periodId);
  transact('Cambiar horario', (tx) => {
    if (!value || (!value.notebookId && !value.text?.trim())) tx.remove('slots', id);
    else tx.put('slots', { id, day, periodId, notebookId: value.notebookId, text: value.notebookId ? undefined : value.text?.trim() });
  });
}

// ---------- Sesiones ----------

type SessionData = Partial<Pick<Session, 'title' | 'plan' | 'diary' | 'homework' | 'links' | 'done' | 'notebookId'>>;

const clean = (v: SessionData): SessionData =>
  Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (typeof x === 'string' && !x.trim()) || (Array.isArray(x) && !x.length) ? undefined : x])) as SessionData;

export function saveSession(date: string, periodId: string, data: SessionData, label = 'Editar sesión') {
  const doc = getDoc();
  const id = sessionId(date, periodId);
  const cur = sessionAt(doc, date, periodId);
  transact(label, (tx) => {
    if (cur) tx.patch('sessions', id, clean(data));
    else tx.put('sessions', { id, date, periodId, notebookId: notebookAt(doc, date, periodId), ...clean(data) });
  });
}

/** Añade al cuaderno de clase una sesión fuera del horario. */
export function addManualSession(notebookId: string, date: string) {
  const periodId = manualPeriod(notebookId);
  if (sessionAt(getDoc(), date, periodId)) return;
  transact('Añadir sesión', (tx) => tx.put('sessions', { id: sessionId(date, periodId), date, periodId, notebookId }));
}

export function toggleDayOff(date: string, note?: string) {
  transact(isDayOff(getDoc(), date) ? 'Día lectivo' : 'Día no lectivo', (tx) => {
    if (tx.get('days', date)) tx.remove('days', date);
    else tx.put('days', { id: date, note: note?.trim() || undefined });
  });
}

/**
 * Mueve la planificación (lo que toca y los deberes) de un cuaderno desde una
 * sesión en adelante: dir = 1 la retrasa una sesión (la de hoy queda libre),
 * dir = -1 la adelanta (lo de la sesión siguiente pasa a esta y lo de esta se pierde).
 * El diario (lo que se hizo) no se mueve. Devuelve cuántas sesiones cambian.
 */
export function shiftPlans(notebookId: string, date: string, periodId: string, dir: 1 | -1): number {
  const doc = getDoc();
  const order = new Map(periodsOf(doc).map((p) => [p.id, p.order]));
  const occ = occurrences(doc, notebookId, date, addDays(schoolYear(date).end, 366))
    .filter((o) => o.date > date || (order.get(o.periodId) ?? 0) >= (order.get(periodId) ?? 0));
  if (!occ.length) return 0;
  const cur = occ.map((o) => { const s = sessionAt(doc, o.date, o.periodId); return { title: s?.title, plan: s?.plan, homework: s?.homework, links: s?.links }; });
  const last = cur.reduce((i, c, k) => (c.title || c.plan || c.homework || c.links?.length ? k : i), -1);
  if (last < 0) return 0;
  const n = Math.min(occ.length, last + 2);
  const next = dir === 1
    ? [{ title: undefined, plan: undefined, homework: undefined, links: undefined }, ...cur.slice(0, n - 1)]
    : [...cur.slice(1, n), { title: undefined, plan: undefined, homework: undefined, links: undefined }];
  let changed = 0;
  transact(dir === 1 ? 'Retrasar planificación' : 'Adelantar planificación', (tx) => {
    for (let k = 0; k < n; k++) {
      const a = cur[k], b = next[k];
      if (a.title === b.title && a.plan === b.plan && a.homework === b.homework && a.links === b.links) continue;
      changed++;
      const id = sessionId(occ[k].date, occ[k].periodId);
      if (tx.get('sessions', id)) tx.patch('sessions', id, { title: b.title, plan: b.plan, homework: b.homework, links: b.links });
      else tx.put('sessions', { id, date: occ[k].date, periodId: occ[k].periodId, notebookId, title: b.title, plan: b.plan, homework: b.homework, links: b.links });
    }
  });
  return changed;
}

/** Arregla una dirección pegada («www.…» → «https://www.…»); null si no parece un enlace. */
export function normalizeUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t || /\s/.test(t)) return null;
  const u = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const x = new URL(u);
    if (!['http:', 'https:'].includes(x.protocol) || !x.hostname.includes('.')) return null;
    return x.href;
  } catch { return null; }
}

/** Título corto para un enlace sin título: «YouTube», «Drive», o el dominio. */
export function linkLabel(l: { url: string; title?: string }): string {
  if (l.title?.trim()) return l.title.trim();
  try {
    const h = new URL(l.url).hostname.replace(/^www\./, '');
    if (/youtube\.com|youtu\.be/.test(h)) return 'Vídeo de YouTube';
    if (/docs\.google\.com|drive\.google\.com/.test(h)) return 'Archivo de Google Drive';
    if (/genial\.ly/.test(h)) return 'Genially';
    if (/canva\.com/.test(h)) return 'Canva';
    if (/wordwall\.net/.test(h)) return 'Wordwall';
    if (/liveworksheets\.com/.test(h)) return 'Liveworksheets';
    return h;
  } catch { return l.url; }
}

/**
 * Sustituye el horario semanal entero (franjas + casillas). Lo usa la orden «horario» del chat.
 * ids fijos a partir de `key`, para que dos dispositivos que apliquen la misma orden no dupliquen nada.
 */
export function replaceTimetable(key: string, periods: { start: string; end: string; label?: string }[],
  slots: { day: number; start: string; notebookId?: string; text?: string }[]) {
  const doc = getDoc();
  transact('Horario semanal', (tx) => {
    for (const s of live(doc.slots)) tx.remove('slots', s.id);
    // Las franjas que siguen (misma hora de inicio) conservan su id: de él cuelgan las sesiones planificadas.
    const old = new Map(live(doc.periods).map((p) => [p.start, p.id]));
    const keep = new Set(periods.map((p) => old.get(p.start)));
    for (const p of live(doc.periods)) if (!keep.has(p.id)) tx.remove('periods', p.id);
    const ids: Record<string, string> = {};
    periods.sort((a, b) => a.start.localeCompare(b.start)).forEach((p, i) => {
      const id = old.get(p.start) ?? `p_c_${key}_${i}`; ids[p.start] = id;
      tx.put('periods', { id, start: p.start, end: p.end, ...(p.label ? { label: p.label } : {}), order: i });
    });
    for (const s of slots) {
      const periodId = ids[s.start]; if (!periodId) continue;
      tx.put('slots', { id: slotId(s.day, periodId), day: s.day, periodId, ...(s.notebookId ? { notebookId: s.notebookId } : { text: s.text }) });
    }
  });
}
