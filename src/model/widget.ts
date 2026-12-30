// Lo que se manda a los widgets del móvil (misma forma que el Cuaderno; aquí solo va lo de «Mi día»).
import { personalEvents } from './calendar';
import { datosDue } from './datos';
import { live } from './grading';
import { personalTodos, shopList, sportInfo, workoutText } from './midia';
import { itemsBetween } from './mescal';
import { addDays } from './planner';
import { routineFor } from './rutinas';
import type { Doc } from './types';
import { birthdays, dayRings } from './vida';

export interface WidgetClass { start: string; end: string; label: string; color?: string; notebookId: string; title?: string; /** Widget «Planificador». */ plan?: string; homework?: string }
export interface WidgetDay { date: string; classes: WidgetClass[] }
export interface WidgetData {
  made: string;
  days: WidgetDay[];
  /** Tareas para hoy o atrasadas, y las importantes (⭐). */
  tasks: { id: string; text: string; star: boolean; late: boolean }[];
  pending: number;
  /** Grupo para el botón «Pasar lista» (el primero: el de tutoría). */
  listGroupId?: string;
  listGroupName?: string;
  /** Asistencia de hoy de ese grupo: cuántos tienen marca y cuántas faltas. */
  listDone?: number;
  listTotal?: number;
  listAbsent?: number;
  /** Widget «Tareas»: las pendientes, primero las urgentes. */
  allTasks: { id: string; text: string; star: boolean; late: boolean; due?: string }[];
  /** Widget «Imprimir y avisos». */
  prints: string[];
  printCount: number;
  alerts: string[];
  alertCount: number;
  /** Widget «A vigilar»: alumnos con avisos (de todos los grupos), con su grupo y todos sus avisos. */
  vigilar: { name: string; group: string; groupId: string; texts: string[]; tutoria?: string }[];
  /** Widget «Mi día» (lo personal). */
  mio: {
    focus: { id: string; text: string; done: boolean }[];
    tasks: { id: string; text: string; star: boolean; due?: string }[];
    workouts: { date: string; text: string; done: boolean }[];
    agenda: { id: string; date: string; time: string; title: string }[];
    shop: string[];
    /** Los círculos que se llenan: texto del centro y parte llena (0–1). */
    rings: { label: string; value: string; part: number; color: string }[];
    money: string;
    /** El widget del mes: lo de este mes y los dos meses siguientes. */
    cal: { date: string; kind: string; time: string; title: string }[];
  };
  /** Widget «Agenda»: los eventos del calendario del cuaderno de los próximos días (sin los avisos de tareas). */
  agenda: { date: string; events: { id: string; time: string; title: string; color: string; until?: string }[] }[];
}

export function widgetData(doc: Doc, today: string): WidgetData {
  return { made: today, days: [], tasks: [], pending: 0, allTasks: [], prints: [], printCount: 0, alerts: [], alertCount: 0, vigilar: [], agenda: [], mio: mine(doc, today) };
}

function rings(doc: Doc, today: string): WidgetData['mio']['rings'] {
  const r = dayRings(doc, today);
  const ring = (label: string, x: { done: number; total: number }, color: string) =>
    ({ label, value: x.total ? `${x.done}/${x.total}` : '–', part: x.total ? Math.min(1, x.done / x.total) : 0, color });
  // Sin entrenos (lo pidió el maestro): solo los objetivos, si hay alguno.
  return r.habits.total ? [{ ...ring('Objetivos', r.habits, '#5E60B8'), part: r.habits.part }] : [];
}

function mine(doc: Doc, today: string): WidgetData['mio'] {
  const until = addDays(today, 14), far = addDays(today, 60);
  return {
    focus: [],
    tasks: personalTodos(doc).slice(0, 10).map((t) => ({ id: t.id, text: t.text, star: !!t.important, due: t.due })),
    workouts: live(doc.workouts).filter((w) => w.date >= today && w.date <= until).sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => {
        const n = routineFor(doc, w)?.ex.length;
        return { date: w.date, text: `${sportInfo(w.sport).icon} ${Object.values(workoutText(w)).filter(Boolean).join(' · ')}${n ? ` · ${n} ejercicios` : ''}`, done: !!w.done };
      }),
    agenda: [
      ...personalEvents(doc, today, far).map((e) => ({ id: e.id, date: e.date < today ? today : e.date, time: e.start ?? '', title: e.title })),
      ...birthdays(doc, today).filter((b) => b.date <= until).map((b) => ({ id: b.id, date: b.date, time: '', title: `🎂 ${b.name}` })),
      ...datosDue(doc, today, 14).map((x) => ({ id: x.id, date: x.next! < today ? today : x.next!, time: '', title: `🔖 ${x.title}` })),
    ].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).slice(0, 12),
    shop: shopList(doc).filter((x) => !x.done).map((x) => x.text),
    rings: rings(doc, today),
    money: '',
    cal: Object.entries(itemsBetween(doc, `${today.slice(0, 7)}-01`, addDays(today, 70)))
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, list]) => list.map((i) => ({ date, kind: i.kind, time: i.time, title: i.kind === 'cumple' ? `🎂 ${i.title}` : i.title }))),
  };
}

