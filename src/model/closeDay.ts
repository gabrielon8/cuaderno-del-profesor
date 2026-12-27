import { CLASS_TODO, classReportPending, dayClasses, type ClassEntry } from './classReport';
import { live } from './grading';
import { addDays, occurrences, periodsOf, sessionAt, sessionId } from './planner';
import { getDoc, transact } from './store';
import { syncPhoneEvent } from './todos';
import type { Doc, Group, Session } from './types';

/** «🏁 Cerrar el día»: lista, qué se hizo en cada clase, deberes y lo que se deja para la clase siguiente. */

/** Grupos con clase ese día y si se ha pasado lista. Solo aquellos en los que el maestro la pasa alguna vez (o el primero, si aún no lo ha hecho). */
export function dayLists(doc: Doc, date: string): { group: Group; done: boolean; missing: number }[] {
  const att = live(doc.attendance);
  const used = new Set(att.map((a) => a.groupId));
  const first = live(doc.groups)[0]?.id;
  const ids = [...new Set(dayClasses(doc, date).map((c) => doc.notebooks[c.notebookId].groupId))];
  return ids.filter((id) => (used.size ? used.has(id) : id === first) && doc.groups[id] && live(doc.students).some((s) => s.groupId === id)).map((id) => {
    const day = att.filter((a) => a.groupId === id && a.date === date);
    return { group: doc.groups[id], done: day.length > 0, missing: day.filter((a) => a.status === 'F' || a.status === 'FJ').length };
  });
}

/** Lo que queda por hacer para cerrar un día. */
export const dayPending = (doc: Doc, date: string) => ({ lists: dayLists(doc, date).filter((l) => !l.done).length, diary: classReportPending(doc, date) });

/** El día con clases anterior o siguiente (hasta tres semanas y media, por las vacaciones). */
export function nearClassDay(doc: Doc, date: string, step: 1 | -1): string | null {
  for (let i = 1, d = addDays(date, step); i <= 25; i++, d = addDays(d, step)) if (dayClasses(doc, d).length) return d;
  return null;
}

/** La próxima clase de esa asignatura: más tarde el mismo día o en los días siguientes. */
export function nextClass(doc: Doc, date: string, c: Pick<ClassEntry, 'periodId' | 'notebookId'>) {
  const order = periodsOf(doc).map((p) => p.id);
  return occurrences(doc, c.notebookId, date, addDays(date, 40))
    .find((o) => o.date > date || order.indexOf(o.periodId) > order.indexOf(c.periodId)) ?? null;
}

const mark = (date: string) => `↪ Pendiente del ${Number(date.slice(8))}/${Number(date.slice(5, 7))}: `;
/** Lo que ya se dejó para la clase siguiente desde este día. */
export function carried(doc: Doc, date: string, c: Pick<ClassEntry, 'periodId' | 'notebookId'>): string {
  const n = nextClass(doc, date, c);
  const line = n && sessionAt(doc, n.date, n.periodId)?.plan?.split('\n').find((l) => l.startsWith(mark(date)));
  return line ? line.slice(mark(date).length) : '';
}
/** Apunta lo que no dio tiempo al principio de la clase siguiente (con texto vacío, lo quita). No toca lo demás de esa clase. */
export function carryOver(date: string, c: Pick<ClassEntry, 'periodId' | 'notebookId'>, text: string): boolean {
  const n = nextClass(getDoc(), date, c);
  if (!n) return false;
  const cur = sessionAt(getDoc(), n.date, n.periodId);
  const rest = (cur?.plan ?? '').split('\n').filter((l) => !l.startsWith(mark(date))).join('\n').trim();
  const t = text.replace(/\s*\n\s*/g, ' · ').trim();
  const plan = [t && mark(date) + t, rest].filter(Boolean).join('\n') || undefined;
  if (plan === (cur?.plan || undefined)) return true;
  transact('Dejar para la próxima clase', (tx) => {
    const id = sessionId(n.date, n.periodId);
    if (cur) tx.patch('sessions', id, { plan });
    else tx.put('sessions', { id, date: n.date, periodId: n.periodId, notebookId: c.notebookId, plan } as Session);
  });
  return true;
}

/** Da el día por cerrado: quita la tarea y el aviso de ese día, aunque falte algo por escribir. */
export function closeDay(date: string, today: string) {
  const td = getDoc().todos[CLASS_TODO];
  if (!td || td._del || td.done || td.due !== date) return;
  transact('Cerrar el día', (tx) => { tx.patch('todos', td.id, { done: true, doneOn: today }); syncPhoneEvent(tx, { ...td, done: true }); }, { auto: true });
}
export const isClosed = (doc: Doc, date: string) => { const t = doc.todos[CLASS_TODO]; return !!t && !t._del && !!t.done && t.due === date; };

/** Abre la pantalla desde cualquier sitio de la app. */
export const openCloseDay = (date?: string) => window.dispatchEvent(new CustomEvent('cuaderno:cerrar-dia', { detail: date }));
