import { eventStartMs, isTaskEvent } from './calendar';
import { CLASS_TODO, classReportPending, dayClasses } from './classReport';
import { live } from './grading';
import { addDays } from './planner';
import { printSettings } from './prints';
import { todoEventId } from './todos';
import { getDoc, transact } from './store';
import type { Doc } from './types';

/**
 * Por dónde llegan los avisos al móvil: por Google Calendar (como siempre) o por la propia app nativa.
 * Con «app», los eventos se siguen guardando en Google Calendar, pero sin aviso, para que no suene dos veces.
 * Va en el cuaderno, así vale para todos los dispositivos (también el ordenador, que sube los eventos).
 */
export const PHONE_ALERTS = 'avisos-movil';
export type AlertsVia = 'calendar' | 'app';

export function alertsVia(doc: Doc = getDoc()): AlertsVia {
  const r = doc.settings?.[PHONE_ALERTS] as any;
  return r && !r._del && r.via === 'app' ? 'app' : 'calendar';
}

export function setAlertsVia(via: AlertsVia) {
  transact(via === 'app' ? 'Avisos desde la app del móvil' : 'Avisos por Google Calendar', (tx) => tx.put('settings', { id: PHONE_ALERTS, via } as any));
}

export interface LocalAlert { id: number; at: number; title: string; body: string; open: string }

/** Número estable para cada aviso (Android los identifica con un entero). */
function hashId(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000 + 1;
}

/** Los avisos de los próximos días: los de todos los eventos con aviso (tareas, resúmenes, tutorías, reuniones…). */
export function localAlerts(doc: Doc, now: number, days = 8, max = 60, tasksOnly = false): LocalAlert[] {
  const out: LocalAlert[] = [];
  const until = now + days * 864e5;
  for (const e of live(doc.events)) {
    if (e.id === todoEventId(CLASS_TODO)) continue; // sale abajo, para todos los días
    if (!e.remind?.length || (tasksOnly && !isTaskEvent(e.id))) continue;
    const start = eventStartMs(e);
    for (const m of e.remind) {
      const at = start - m * 60e3;
      if (at <= now || at > until) continue;
      const when = e.start ? (m === 0 ? `Ahora, ${e.start}` : `A las ${e.start}${m >= 1440 ? ` del ${e.date.slice(8)}/${e.date.slice(5, 7)}` : ''}`) : `Día ${e.date.slice(8)}/${e.date.slice(5, 7)}`;
      const isTask = isTaskEvent(e.id);
      const firstNote = (e.notes ?? '').split('\n').find((l) => l.trim() && !/^Tarea del Cuaderno|^Tareas del Cuaderno|^Márcala/.test(l)) ?? '';
      const title = e.title;
      out.push({
        // Si cambia el texto, cambia el número: así el aviso viejo se quita y se pone el nuevo.
        id: hashId(`${e.id}|${e.date}|${e.start ?? ''}|${m}|${title}|${e.notes ?? ''}`), at,
        title,
        body: isTask ? (e.id.startsWith('ev_dg_') ? (e.notes ?? '').split('\n').slice(1, 5).join('\n') : 'Toca para ver tus tareas') : `${when}${e.place ? ` · ${e.place}` : ''}${firstNote ? `\n${firstNote}` : ''}`,
        open: isTask ? 'tareas' : e.notebookId ? `nb:${e.notebookId}` : `evento:${e.id}`,
      });
    }
  }
  const at10 = (date: string, h: string) => Date.parse(`${date}T${h}:00`);
  const today = new Date(now - new Date(now).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  // «Cerrar el día»: un aviso cada día con clases, aunque no se abra la app entre uno y otro.
  const pr = printSettings(doc), td = doc.todos[CLASS_TODO];
  if (pr.clases !== false) for (let i = 0; i <= days; i++) {
    const d = addDays(today, i), at = at10(d, pr.clasesAt || '14:00');
    if (at <= now || at > until || !dayClasses(doc, d).length || (td && !td._del && td.done && td.due === d) || !classReportPending(doc, d)) continue;
    out.push({ id: hashId(`cerrar|${at}`), at, title: '🏁 Cerrar el día', body: 'Lista, qué se hizo en cada clase y deberes. Dos minutos.', open: `cerrar:${d}` });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}

