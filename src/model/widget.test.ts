import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { createGroup, createNotebook } from './actions';
import { createDefaultPeriods, periodsOf, saveSession, setSlot } from './planner';
import { __reset, getDoc, transact } from './store';
import { widgetData } from './widget';
import { saveEvent } from './calendar';

beforeEach(() => __reset());
it('widget «Hoy»: clases de los próximos días lectivos, tareas urgentes y grupo de pasar lista', () => {
  const g = createGroup('3.º A');
  const mat = createNotebook(g, 'Matemáticas');
  createDefaultPeriods();
  const [p1] = periodsOf(getDoc());
  setSlot(1, p1.id, { notebookId: mat }); // los lunes
  saveSession('2027-01-11', p1.id, { title: 'Divisiones' });
  transact('t', (tx) => {
    tx.put('todos', { id: 'a', text: 'Atrasada', due: '2027-01-08', order: 1 } as any);
    tx.put('todos', { id: 'b', text: 'Importante', important: true, order: 2 } as any);
    tx.put('todos', { id: 'c', text: 'Más adelante', due: '2027-02-01', order: 3 } as any);
  });
  saveEvent({ title: 'Claustro', date: '2027-01-12', start: '14:00', kind: 'reunion' });
  saveEvent({ title: 'Semana cultural', date: '2027-01-05', end: '2027-01-15', kind: 'otro' });
  const w = widgetData(getDoc(), '2027-01-09'); // sábado
  expect(w.agenda.map((d) => [d.date, d.events.map((e) => e.title + (e.until ? ' hasta ' + e.until : ''))])).toEqual([
    ['2027-01-09', ['Semana cultural hasta 2027-01-15']], ['2027-01-12', ['Claustro']]]);
  expect(w.days[0]).toMatchObject({ date: '2027-01-11', classes: [{ label: 'Matemáticas · 3.º A', title: 'Divisiones', notebookId: mat }] });
  expect(w.days[0].classes[0].start).toMatch(/^\d\d:\d\d$/);
  expect(w.tasks.map((t) => t.text)).toEqual(['Importante', 'Atrasada']);
  expect(w.tasks[1].late).toBe(true);
  expect(w.pending).toBe(3);
  expect(w.listGroupId).toBe(g);
  expect(w.allTasks.map((t) => t.text)).toEqual(['Importante', 'Atrasada', 'Más adelante']);
  expect(w).toMatchObject({ printCount: 0, alertCount: 0, vigilar: [], listDone: 0, listTotal: 0 });
});
