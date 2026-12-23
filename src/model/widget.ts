import { itemsBetween } from './mescal';
import { routineFor } from './rutinas';
import { birthdays, dayRings, fixedExpenses, weekSummary } from './vida';
import { datosDue } from './datos';
import { euros, monthExpenses, total } from './midia';
import { alertsOverview } from './alerts';
import { eventsOn, kindInfo, personalEvents } from './calendar';
import { dayClasses } from './classReport';
import { live } from './grading';
import { addDays } from './planner';
import { focusOf, personalTodos, shopList, sportInfo, workoutText } from './midia';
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
  const studs = g ? live(doc.students).filter((s) => s.groupId === g.id) : [];
  const att = g ? live(doc.attendance).filter((x) => x.groupId === g.id && x.date === today && studs.some((s) => s.id === x.studentId)) : [];
  const later = sortTodos(pend.filter((t) => !urgent.includes(t)));
  const prints = live(doc.prints ?? {}).filter((x) => !x.printed && (!x.eventId || x.date >= today)).sort((a, b) => a.date.localeCompare(b.date));
  const al = alertsOverview(doc, today);
  return {
    listDone: att.length,
    listTotal: studs.length,
    listAbsent: att.filter((x) => x.status === 'F' || x.status === 'FJ').length,
    allTasks: [...urgent, ...later].slice(0, 10).map((t) => ({ id: t.id, text: t.text, star: !!t.important, late: !!t.due && t.due < today, due: t.due })),
    prints: prints.slice(0, 3).map((x) => x.title),
    printCount: prints.length,
    alerts: al.slice(0, 3).map((x) => `${x.student.firstName} ${x.student.lastName?.[0] ?? ''}.: ${x.alerts[0]?.text ?? ''}`),
    alertCount: al.length,
    vigilar: al.slice(0, 20).map((x) => ({ name: `${x.student.firstName} ${x.student.lastName ?? ''}`.trim(), group: doc.groups[x.groupId]?.name ?? '',
      groupId: x.groupId, texts: x.alerts.map((a) => a.text), ...(x.tutoria ? { tutoria: x.tutoria } : {}) })),
    agenda: agendaDays(doc, today),
    mio: mine(doc, today),
    made: today,
    days: out,
    tasks: urgent.slice(0, 5).map((t) => ({ id: t.id, text: t.text, star: !!t.important, late: !!t.due && t.due < today })),
    pending: pend.length,
    listGroupId: g?.id,
    listGroupName: g?.name,
  };
}

function rings(doc: Doc, today: string): WidgetData['mio']['rings'] {
  const r = dayRings(doc, today);
  const ring = (label: string, x: { done: number; total: number }, color: string) =>
    ({ label, value: x.total ? `${x.done}/${x.total}` : '–', part: x.total ? Math.min(1, x.done / x.total) : 0, color });
  const b = r.budget.total ? r.budget.done / r.budget.total : 0;
  const spent = Math.round(total(monthExpenses(doc, today.slice(0, 7))));
  return [
    ring('Las 3', r.focus, '#F2A541'),
    ring('Entrenos', r.trains, '#2F6F5E'),
    { ...ring('Objetivos', r.habits, '#5E60B8'), part: r.habits.part },
    r.budget.total
      ? { label: 'Topes', value: `${Math.round(b * 100)}%`, part: Math.min(1, b), color: b > 1 ? '#C62828' : b > 0.8 ? '#E69500' : '#1F4E79' }
      : { label: 'Gasto mes', value: `${spent}€`, part: 0, color: '#1F4E79' },
  ];
}

function moneyLine(doc: Doc, today: string): string {
  const month = monthExpenses(doc, today.slice(0, 7));
  const week = weekSummary(doc, today).spent;
  const fixed = fixedExpenses(doc, today).find((f) => f.next >= today);
  return `${euros(total(month))} este mes · ${euros(week)} esta semana${fixed ? ` · ${Number(fixed.next.slice(8))}/${Number(fixed.next.slice(5, 7))} ${euros(fixed.amount)}` : ''}`;
}

function mine(doc: Doc, today: string): WidgetData['mio'] {
  const until = addDays(today, 14);
  return {
    focus: focusOf(doc, today).map((t) => ({ id: t.id, text: t.text, done: !!t.done })),
    tasks: personalTodos(doc).filter((t) => t.focus !== today).slice(0, 10).map((t) => ({ id: t.id, text: t.text, star: !!t.important, due: t.due })),
    workouts: live(doc.workouts).filter((w) => w.date >= today && w.date <= until).sort((a, b) => a.date.localeCompare(b.date))
      .map((w) => {
        const n = routineFor(doc, w)?.ex.length;
        return { date: w.date, text: `${sportInfo(w.sport).icon} ${Object.values(workoutText(w)).filter(Boolean).join(' · ')}${n ? ` · ${n} ejercicios` : ''}`, done: !!w.done };
      }),
    agenda: [
      ...personalEvents(doc, today, until).map((e) => ({ id: e.id, date: e.date < today ? today : e.date, time: e.start ?? '', title: e.title })),
      ...birthdays(doc, today).filter((b) => b.date <= until).map((b) => ({ id: b.id, date: b.date, time: '', title: `🎂 ${b.name}` })),
      ...datosDue(doc, today, 14).map((x) => ({ id: x.id, date: x.next! < today ? today : x.next!, time: '', title: `🔖 ${x.title}` })),
    ].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).slice(0, 12),
    shop: shopList(doc).filter((x) => !x.done).map((x) => x.text),
    rings: rings(doc, today),
    money: moneyLine(doc, today),
    cal: Object.entries(itemsBetween(doc, `${today.slice(0, 7)}-01`, addDays(today, 70)))
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([date, list]) => list.map((i) => ({ date, kind: i.kind, time: i.time, title: i.kind === 'cumple' ? `🎂 ${i.title}` : i.title }))),
  };
}

/** Próximos días con algo en el calendario. Un evento de varios días sale el día que empieza (o hoy, si ya había empezado). */
export function agendaDays(doc: Doc, today: string, days = 30, maxDays = 12): WidgetData['agenda'] {
  const out: WidgetData['agenda'] = [];
  for (let i = 0; i < days && out.length < maxDays; i++) {
    const date = addDays(today, i);
    const evs = eventsOn(doc, date)
      .filter((e) => !e.id.startsWith('ev_dg_') && !e.id.startsWith('ev_t_') && (e.date === date || i === 0))
      .map((e) => ({ id: e.id, time: e.start ?? '', title: e.title, color: kindInfo(e.kind).color, ...(e.end && e.end > date ? { until: e.end } : {}) }));
    if (evs.length) out.push({ date, events: evs });
  }
  return out;
}
