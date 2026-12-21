import { dayClasses } from './classReport';
import { live } from './grading';
import { addDays } from './planner';
import { pendingTodos, sortTodos } from './todos';
import type { Doc } from './types';

/**
 * Datos del widget «Hoy» del escritorio (app nativa de Android). La app los manda cada vez que cambia
 * algo; el widget elige solo el día de hoy entre los que lleva, así sigue bien aunque no abras la app un día.
 */
export interface WidgetClass { start: string; end: string; label: string; color?: string; notebookId: string; title?: string }
export interface WidgetDay { date: string; classes: WidgetClass[] }
export interface WidgetData {
  made: string;
  days: WidgetDay[];
  /** Tareas para hoy o atrasadas, y las importantes (⭐). */
  tasks: { text: string; star: boolean; late: boolean }[];
  pending: number;
  /** Grupo para el botón «Pasar lista» (el primero: el de tutoría). */
  listGroupId?: string;
  listGroupName?: string;
}

export function widgetData(doc: Doc, today: string, days = 21): WidgetData {
  const out: WidgetDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const classes = dayClasses(doc, date).map((c) => {
      const [start = '', end = ''] = c.time.split('–');
      return { start, end, label: c.label, color: doc.notebooks[c.notebookId]?.color, notebookId: c.notebookId, title: c.session?.title || undefined };
    });
    if (classes.length) out.push({ date, classes });
  }
  const pend = pendingTodos(doc);
  const urgent = sortTodos(pend.filter((t) => t.important || (t.due && t.due <= today)));
  const g = [...live(doc.groups)].sort((a, b) => a.order - b.order)[0];
  return {
    made: today,
    days: out,
    tasks: urgent.slice(0, 5).map((t) => ({ text: t.text, star: !!t.important, late: !!t.due && t.due < today })),
    pending: pend.length,
    listGroupId: g?.id,
    listGroupName: g?.name,
  };
}
