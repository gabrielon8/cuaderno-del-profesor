import { live } from './grading';
import { addDays, isDayOff, weekday } from './planner';
import { syncPhoneEvent } from './todos';
import { getDoc, transact, uid } from './store';
import type { Doc, Sanction, Todo } from './types';

/** Castigos rápidos (editables al escribir). */
export const SANCTION_PRESETS = ['Sin recreo', 'Medio recreo', 'Recreo en el aula', 'Sin actividad', 'Copiar las normas', 'Hablar con la familia'];

export const sanctionTodoId = (id: string) => `td_cs_${id}`;
export const sanctionAnnotationId = (seriesId: string, studentId: string) => `a_cs_${seriesId}_${studentId}`;

export const isDone = (doc: Doc, s: Sanction) => !!doc.todos?.[sanctionTodoId(s.id)]?.done && !doc.todos[sanctionTodoId(s.id)]._del;

const dmy = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

/**
 * Pone un castigo a uno o varios alumnos en uno o varios días. Crea, por alumno y día, el castigo y su tarea
 * importante (con aviso a las 9:00 si `phone`), y una anotación 👎 en la ficha con el motivo.
 */
export function addSanction(opts: { studentIds: string[]; dates: string[]; what: string; reason?: string; phone?: boolean; seriesId?: string; notebookId?: string }): string[] {
  const doc = getDoc();
  const seriesId = opts.seriesId ?? uid('sr');
  const dates = [...new Set(opts.dates)].sort();
  const what = opts.what.trim() || 'Castigo';
  const ids: string[] = [];
  if (!opts.studentIds.length || !dates.length) return ids;
  transact(`Castigo: ${what}`, (tx) => {
    let order = Math.max(0, ...live(doc.todos).map((t) => t.order + 1));
    for (const sid of opts.studentIds) {
      const st = doc.students[sid]; if (!st) continue;
      dates.forEach((date, i) => {
        const id = `${seriesId}_${sid}_${i}`;
        if (tx.get('sanctions', id)) return;
        ids.push(id);
        tx.put('sanctions', { id, studentId: sid, groupId: st.groupId, date, what, seriesId, ...(opts.reason?.trim() ? { reason: opts.reason.trim() } : {}), ...(opts.notebookId ? { notebookId: opts.notebookId } : {}) } as Sanction);
        const t = { id: sanctionTodoId(id), text: `⛔ ${st.firstName} ${st.lastName.split(' ')[0]}: ${what}${dates.length > 1 ? ` (${i + 1}/${dates.length})` : ''}`,
          due: date, important: true, groupId: st.groupId, order: order++, ...(opts.phone ? { phone: true, time: '09:00' } : {}) } as Todo;
        tx.put('todos', t);
        syncPhoneEvent(tx, t);
      });
      tx.put('annotations', { id: sanctionAnnotationId(seriesId, sid), studentId: sid, date: dates[0], kind: 'negativo',
        text: `Castigo: ${what}${opts.reason?.trim() ? ` · ${opts.reason.trim()}` : ''} (${dates.map(dmy).join(', ')})`, ...(opts.notebookId ? { notebookId: opts.notebookId } : {}) } as any);
    }
  });
  return ids;
}

export function setSanctionDone(id: string, done: boolean, today: string) {
  const tid = sanctionTodoId(id);
  transact(done ? 'Castigo cumplido' : 'Castigo sin cumplir', (tx) => {
    const t = tx.get('todos', tid) as Todo | undefined;
    if (!t) return;
    const next = { ...t, ...(done ? { done: true, doneOn: today } : {}) } as Todo;
    if (!done) { delete next.done; delete next.doneOn; }
    tx.put('todos', next);
    syncPhoneEvent(tx, next);
  });
}

/** Quita el castigo de un día (y su tarea); si era el último de la serie para ese alumno, también la anotación. */
export function removeSanction(id: string) {
  const doc = getDoc();
  const s = doc.sanctions[id]; if (!s) return;
  transact('Quitar castigo', (tx) => {
    tx.remove('sanctions', id);
    const t = tx.get('todos', sanctionTodoId(id)) as Todo | undefined;
    if (t) { tx.remove('todos', t.id); syncPhoneEvent(tx, { ...t, done: true }); }
    const rest = live(getDoc().sanctions).filter((x) => x.seriesId === s.seriesId && x.studentId === s.studentId);
    if (!rest.length) tx.remove('annotations', sanctionAnnotationId(s.seriesId, s.studentId));
  });
}

/** Castigos de un día (de un grupo o de todos). */
export const sanctionsOn = (doc: Doc, date: string, groupId?: string) =>
  live(doc.sanctions ?? {}).filter((s) => s.date === date && (!groupId || s.groupId === groupId))
    .sort((a, b) => (doc.students[a.studentId]?.order ?? 0) - (doc.students[b.studentId]?.order ?? 0));

/** Castigos de días pasados que no se han marcado como cumplidos. */
export const sanctionsPending = (doc: Doc, today: string, groupId?: string) =>
  live(doc.sanctions ?? {}).filter((s) => s.date < today && !isDone(doc, s) && (!groupId || s.groupId === groupId)).sort((a, b) => a.date.localeCompare(b.date));

/** Siguientes días lectivos desde `from` (incluido): salta fines de semana, vacaciones y festivos. */
export function nextSchoolDays(from: string, n: number, doc: Doc = getDoc()): string[] {
  const out: string[] = [];
  let d = from;
  for (let guard = 0; out.length < n && guard < 400; guard++) {
    if (weekday(d) <= 5 && !isDayOff(doc, d)) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}
