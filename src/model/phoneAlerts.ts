import { eventStartMs, isTaskEvent } from './calendar';
import { live } from './grading';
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
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}

