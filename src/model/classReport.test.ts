import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createGroup, createNotebook } from './actions';
import { classPrintId, classReportPending, classReportText, classTodoId, saveClassNote } from './classReport';
import { createDefaultPeriods, periodsOf, saveSession, setSlot } from './planner';
import { applyPrints } from './prints';
import { __reset, getDoc } from './store';

describe('📝 Informe de clases del día', () => {
  beforeEach(() => __reset());
  it('sale cada día con clases, con aviso a las 14:00, y la tarea se cierra al rellenar todo', () => {
    const g = createGroup('3.º A');
    const mat = createNotebook(g, 'Matemáticas');
    const len = createNotebook(g, 'Lengua');
    createDefaultPeriods();
    const [p1, p2] = periodsOf(getDoc());
    // Lunes: Matemáticas y Lengua; martes: nada.
    setSlot(1, p1.id, { notebookId: mat });
    setSlot(1, p2.id, { notebookId: len });
    saveSession('2027-01-11', p1.id, { plan: 'Divisiones con resto' });
    applyPrints('2027-01-11');
    expect(getDoc().prints[classPrintId('2027-01-11')]).toMatchObject({ kind: 'clases', date: '2027-01-11' });
    expect(getDoc().todos[classTodoId('2027-01-11')]).toMatchObject({ due: '2027-01-11', time: '14:00', phone: true });
    expect(getDoc().todos[classTodoId('2027-01-18')]).toBeTruthy(); // el lunes siguiente ya tiene su aviso
    expect(getDoc().todos[classTodoId('2027-01-12')]).toBeUndefined(); // sin clases, sin informe
    expect(classReportText(getDoc(), '2027-01-11')).toContain('Contenidos que se trabajan: Divisiones con resto');
    expect(classReportPending(getDoc(), '2027-01-11')).toBe(2);
    saveClassNote('2027-01-11', p1.id, mat, { diary: 'Bien, les ha costado el resto' }, '2027-01-11');
    expect(getDoc().todos[classTodoId('2027-01-11')].done).toBeFalsy();
    saveClassNote('2027-01-11', p2.id, len, { diary: 'Lectura en voz alta' }, '2027-01-11');
    expect(getDoc().todos[classTodoId('2027-01-11')].done).toBe(true);
    expect(classReportText(getDoc(), '2027-01-11')).toContain('Cómo ha ido: Lectura en voz alta');
  });
});
