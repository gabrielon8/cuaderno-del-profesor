// Recordatorio de tareas pendientes a horas fijas (p. ej. 8:15, 11:45 y 14:00), de lunes a viernes
// lectivos. Se hace con eventos de Google Calendar con aviso: así el móvil avisa aunque la app esté
// cerrada, sin servidor ni Claude (vale con la versión gratis y en el APK). La app los rehace cada vez
// que cambian las tareas; los de días ya pasados se quedan como están.
import { CLASS_TODO } from './classReport';
import { live } from './grading';
import { addDays, isDayOff, weekday } from './planner';
import { getDoc, transact } from './store';
import { pendingTodos, sortTodos } from './todos';
import type { CalEvent, Doc } from './types';

export const DIGEST = 'avisos';
const PREFIX = 'ev_dg_';
const DAYS_AHEAD = 7;
const pad = (n: number) => String(n).padStart(2, '0');

/** «8:15, 11.45 14h» → ['08:15', '11:45', '14:00'] (ordenadas, sin repetir). */
export function parseTimes(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(\d{1,2})(?:[:.h](\d{2}))?/g)) {
    const h = Number(m[1]), mi = Number(m[2] ?? 0);
    if (h < 24 && mi < 60) out.add(`${pad(h)}:${pad(mi)}`);
  }
  return [...out].sort();
}

export const digestTimes = (doc: Doc): string[] => {
  const r = doc.settings?.[DIGEST];
  return r && !r._del ? r.times ?? [] : [];
};

export function setDigestTimes(times: string[]) {
  transact(times.length ? 'Avisos de tareas' : 'Quitar avisos de tareas', (tx) => tx.put('settings', { id: DIGEST, times }));
}

export const digestEventId = (date: string, time: string) => `${PREFIX}${date}_${time.replace(':', '')}`;
const plus10 = (t: string) => { const [h, m] = t.split(':').map(Number); const x = h * 60 + m + 10; return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`; };

/** Los eventos de aviso que debería haber desde hoy (solo si hay algo pendiente a esa hora). */
export function digestPlan(doc: Doc, today: string, nowHM: string): CalEvent[] {
  const times = digestTimes(doc);
  if (!times.length) return [];
  const pend = pendingTodos(doc).filter((t) => t.id !== CLASS_TODO); // «Cerrar el día» ya tiene su aviso
  const out: CalEvent[] = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const d = addDays(today, i);
    if (weekday(d) > 5 || isDayOff(doc, d)) continue;
    const list = sortTodos(pend.filter((t) => t.due && t.due <= d));
    if (!list.length) continue;
    const imp = list.filter((t) => t.important).length;
    const head = list.slice(0, 3).map((t) => `${t.important ? '⭐' : ''}${t.text}`).join(' · ');
    const title = `📋 ${list.length} pendiente${list.length > 1 ? 's' : ''}${imp ? ` (${imp} ⭐)` : ''}: ${head}${list.length > 3 ? ' …' : ''}`;
    const notes = ['Tareas del Cuaderno del profesor:', ...list.map((t) => `• ${t.important ? '⭐ ' : ''}${t.text}${t.due! < d ? ' (atrasada)' : ''}`),
      '', 'Márcalas como hechas en la app y este aviso se actualiza solo.'].join('\n');
    for (const time of times) {
      if (i === 0 && time <= nowHM) continue;
      out.push({ id: digestEventId(d, time), title, date: d, start: time, endTime: plus10(time), kind: 'otro', remind: [0], notes } as CalEvent);
    }
  }
  return out;
}

/** Pone al día los eventos de aviso. Devuelve cuántos ha cambiado. No entra en «deshacer». */
export function syncDigest(today: string, nowHM: string, doc: Doc = getDoc()): number {
  const plan = new Map(digestPlan(doc, today, nowHM).map((e) => [e.id, e]));
  const stale = live(doc.events).filter((e) => e.id.startsWith(PREFIX) && e.date >= today && !plan.has(e.id)
    && !(e.date === today && (e.start ?? '') <= nowHM));
  const put = [...plan.values()].filter((e) => { const c = doc.events[e.id]; return !c || c._del || c.title !== e.title || c.notes !== e.notes; });
  if (!stale.length && !put.length) return 0;
  transact('Avisos de tareas', (tx) => {
    for (const e of stale) tx.remove('events', e.id);
    for (const e of put) tx.put('events', e);
  }, { auto: true });
  return stale.length + put.length;
}
