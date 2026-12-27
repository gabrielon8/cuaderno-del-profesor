import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, allPresent, createGroup, createNotebook } from './actions';
import { CLASS_TODO, saveClassNote } from './classReport';
import { carried, carryOver, closeDay, dayLists, isClosed, nextClass } from './closeDay';
import { digestPlan, setDigestTimes } from './digest';
import { localAlerts } from './phoneAlerts';
import { createDefaultPeriods, periodsOf, saveSession, sessionAt, setSlot } from './planner';
import { applyPrints } from './prints';
import { __reset, getDoc } from './store';

const MON = '2027-01-11';
describe('🏁 Cerrar el día', () => {
  let g = '', mat = '', p1 = '', p2 = '';
  beforeEach(() => {
    __reset();
    g = createGroup('3.º A'); mat = createNotebook(g, 'Matemáticas');
    addStudents(g, [{ firstName: 'Pepe', lastName: 'García López' }, { firstName: 'Ana', lastName: 'Ruiz Gil' }]);
    createDefaultPeriods(); [p1, p2] = periodsOf(getDoc()).map((p) => p.id);
    setSlot(1, p1, { notebookId: mat }); setSlot(3, p2, { notebookId: mat });
  });
  it('dice si falta pasar lista', () => {
    expect(dayLists(getDoc(), MON).map((l) => l.done)).toEqual([false]);
    allPresent(g, MON);
    expect(dayLists(getDoc(), MON)[0]).toMatchObject({ done: true, missing: 0 });
  });
  it('lo que no dio tiempo pasa a la clase siguiente sin tocar lo que había, y no se repite', () => {
    const c = { periodId: p1, notebookId: mat };
    expect(nextClass(getDoc(), MON, c)).toEqual({ date: '2027-01-13', periodId: p2 });
    saveSession('2027-01-13', p2, { title: 'Repaso', plan: 'Pág. 60' });
    carryOver(MON, c, 'ejercicio 4'); carryOver(MON, c, 'ejercicios 4 y 5');
    expect(sessionAt(getDoc(), '2027-01-13', p2)).toMatchObject({ title: 'Repaso', plan: '↪ Pendiente del 11/1: ejercicios 4 y 5\nPág. 60' });
    expect(carried(getDoc(), MON, c)).toBe('ejercicios 4 y 5');
    carryOver(MON, c, '');
    expect(sessionAt(getDoc(), '2027-01-13', p2)?.plan).toBe('Pág. 60');
  });
  it('un solo aviso a las 14:00 cada día con clase, y ninguno cuando ya está cerrado', () => {
    setDigestTimes(['14:00']); applyPrints(MON);
    expect(digestPlan(getDoc(), MON, '08:00')).toEqual([]);
    const at = () => localAlerts(getDoc(), Date.parse(`${MON}T08:00:00`), 8, 60, true).map((a) => a.open);
    expect(at()).toEqual([`cerrar:${MON}`, 'cerrar:2027-01-13', 'cerrar:2027-01-18']);
    closeDay(MON, MON);
    expect(isClosed(getDoc(), MON)).toBe(true);
    applyPrints(MON); // no la vuelve a abrir
    expect(getDoc().todos[CLASS_TODO].done).toBe(true);
    expect(at()).toEqual(['cerrar:2027-01-13', 'cerrar:2027-01-18']);
    saveClassNote('2027-01-13', p2, mat, { diary: 'Bien', homework: 'Ficha 3' }, '2027-01-13');
    expect(sessionAt(getDoc(), '2027-01-13', p2)).toMatchObject({ diary: 'Bien', homework: 'Ficha 3' });
  });
});
