import { live } from './grading';
import { addDays, isDayOff, notebookAt, periodsOf, sessionAt, sessionId, weekday } from './planner';
import { getDoc, transact } from './store';
import { syncPhoneEvent } from './todos';
import type { Doc, PrintItem, Session, Todo } from './types';

/**
 * Informe diario de clases: por cada clase del día, lo que se trabaja (contenidos de la planificación, `plan`)
 * y cómo ha ido (`diary`, lo rellena el maestro). Sale solo en «🖨 Imprimir» cada día lectivo con clases,
 * con la tarea «Rellenar el informe de clases» y aviso en el móvil a la hora elegida (14:00 por defecto).
 */

export interface ClassEntry { periodId: string; time: string; notebookId: string; label: string; session?: Session }

const nbLabel = (doc: Doc, id: string) => {
  const nb = doc.notebooks[id];
  return nb ? `${nb.subject} · ${doc.groups[nb.groupId]?.name ?? ''}` : 'Clase';
};

/** Clases de un día: las del horario (o cambiadas en la planificación) y las añadidas a mano, por hora. */
export function dayClasses(doc: Doc, date: string): ClassEntry[] {
  if (weekday(date) > 5 || isDayOff(doc, date)) return [];
  const out: ClassEntry[] = [];
  for (const p of periodsOf(doc)) {
    if (p.label) continue;
    const nb = notebookAt(doc, date, p.id);
    if (nb && doc.notebooks[nb] && !doc.notebooks[nb]._del) out.push({ periodId: p.id, time: `${p.start}–${p.end}`, notebookId: nb, label: nbLabel(doc, nb), session: sessionAt(doc, date, p.id) });
  }
  for (const s of live(doc.sessions)) {
    if (s.date !== date || !s.periodId.startsWith('nb:') || !s.notebookId) continue;
    out.push({ periodId: s.periodId, time: '', notebookId: s.notebookId, label: nbLabel(doc, s.notebookId), session: s });
  }
  return out;
}

const dmyLong = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Texto del informe (para el PDF). */
export function classReportText(doc: Doc, date: string): string {
  const lines = [`Informe de clases · ${dmyLong(date)}`, ''];
  for (const c of dayClasses(doc, date)) {
    lines.push(`${c.time ? c.time + ' · ' : ''}${c.label}${c.session?.title ? ` · ${c.session.title}` : ''}`);
    lines.push(`Contenidos que se trabajan: ${c.session?.plan?.trim() || '…'}`);
    lines.push(`Cómo ha ido: ${c.session?.diary?.trim() || '…'}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

export const classPrintId = (date: string) => `pr_cl_${date}`;
/** Una sola tarea «Rellenar el informe de clases» que va pasando de un día al siguiente (no una por día). */
export const CLASS_TODO = 'td_cl';
/** Ids de las tareas de antes (una por día): se quitan las que quedan sin hacer. */
export const classTodoId = (date: string) => `td_cl_${date}`;
export const CLASS_TEXT = '🏁 Cerrar el día: lista, diario y deberes';
/** ¿Falta poner «cómo ha ido» en alguna clase? */
export const classReportPending = (doc: Doc, date: string) => dayClasses(doc, date).filter((c) => !c.session?.diary?.trim()).length;

/**
 * Prepara el informe de hoy y deja UNA tarea con aviso: la de hoy mientras falte algo por rellenar;
 * cuando hoy está hecho (o no hay clase), la del siguiente día con clases.
 */
export function applyClassReports(today: string, opts: { at: string }, doc: Doc = getDoc()): void {
  const prints: PrintItem[] = [], todos: Todo[] = [], gone: string[] = [];
  if (dayClasses(doc, today).length && !doc.prints?.[classPrintId(today)]) {
    prints.push({ id: classPrintId(today), kind: 'clases', date: today, time: opts.at, title: 'Informe de clases del día', created: today } as PrintItem);
  }
  let target: string | undefined;
  for (let i = 0, d = today; i < 30 && !target; i++, d = addDays(d, 1)) {
    if (!dayClasses(doc, d).length) continue;
    if (d > today || classReportPending(doc, d)) target = d;
  }
  const td = doc.todos[CLASS_TODO];
  const live = td && !td._del ? td : undefined;
  if (target && !(live?.due === target && (live.done || (live.time === opts.at && live.text === CLASS_TEXT)))) {
    const { _ts, _dev, _del, done, doneOn, ...rest } = (live ?? {}) as any;
    todos.push({ ...rest, id: CLASS_TODO, text: CLASS_TEXT, due: target, time: opts.at, phone: true, order: rest.order ?? 0 } as Todo);
  }
  for (const t of Object.values(doc.todos)) if (t.id.startsWith('td_cl_') && !t._del && !t.done) gone.push(t.id);
  if (!prints.length && !todos.length && !gone.length) return;
  transact('Informe de clases', (tx) => {
    for (const p of prints) tx.put('prints', p);
    for (const id of gone) { const t = tx.get('todos', id) as Todo | undefined; tx.remove('todos', id); if (t) syncPhoneEvent(tx, { ...t, phone: false }); }
    for (const t of todos) { tx.put('todos', t); syncPhoneEvent(tx, t); }
  }, { auto: true });
}

/** Guarda lo trabajado o cómo ha ido una clase (en la planificación) y, si ya está todo, da la tarea por hecha. */
export function saveClassNote(date: string, periodId: string, notebookId: string, data: { plan?: string; diary?: string; homework?: string }, today: string) {
  const doc = getDoc();
  const id = sessionId(date, periodId);
  const cur = sessionAt(doc, date, periodId);
  const clean = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v?.trim() ? v : undefined]));
  transact('Informe de clases', (tx) => {
    if (cur) tx.patch('sessions', id, clean);
    else tx.put('sessions', { id, date, periodId, notebookId, ...clean } as Session);
  });
  const td = getDoc().todos[CLASS_TODO];
  if (td && !td._del && !td.done && td.due === date && !classReportPending(getDoc(), date)) {
    transact('Tarea hecha', (tx) => { tx.patch('todos', td.id, { done: true, doneOn: today }); syncPhoneEvent(tx, { ...td, done: true }); }, { auto: true });
  }
}
