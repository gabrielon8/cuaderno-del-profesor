import { beforeEach, describe, expect, it } from 'vitest';
import { createGroup, createNotebook } from './actions';
import { fromGoogle, saveEvent } from './calendar';
import { applyAcciones } from './claudeActions';
import { createDefaultPeriods, periodsOf, saveSession, setSlot } from './planner';
import { attendanceMonths, docStatus, docStudentName, meetings, progressOf } from './practicas';
import { __reset, getDoc, transact } from './store';
import { widgetData } from './widget';

describe('📁 Documentación', () => {
  beforeEach(() => __reset());
  const o = { from: '2027-01-07', to: '2027-03-31' };
  const setup = () => {
    const g = createGroup('3.º A'); const mat = createNotebook(g, 'Matemáticas');
    createDefaultPeriods();
    const p = periodsOf(getDoc())[0];
    setSlot(1, p.id, { notebookId: mat });
    transact('alumno', (tx) => { tx.put('students', { id: 's1', groupId: g, firstName: 'Lucía', lastName: 'Pérez de la Gala', order: 0 } as any); });
    return { g, mat, p };
  };
  it('cuenta solo las clases hasta hoy y dice qué falta', () => {
    const { p } = setup();
    saveSession('2027-01-11', p.id, { title: 'Tabla del 6', plan: 'Juego', homework: 'Ficha 3', diary: 'Muy bien' });
    const st = docStatus(getDoc(), o, '2027-01-19');
    expect(st.programacion).toEqual({ done: 1, total: 2, missing: ['2027-01-18'] });
    expect(st.diario.missing).toEqual(['2027-01-18']);
    expect(st.asistencia).toMatchObject({ done: 0, total: 2 });
    expect(widgetData(getDoc(), '2027-01-11').days[0].classes[0]).toMatchObject({ title: 'Tabla del 6', plan: 'Juego', homework: 'Ficha 3' });
  });
  it('asistencia por meses, con totales', () => {
    const { g } = setup();
    transact('lista', (tx) => { for (const [d, s] of [['2027-01-11', 'F'], ['2027-01-12', 'P'], ['2027-02-01', 'FJ']])
      tx.put('attendance', { id: `s1|${d}`, groupId: g, studentId: 's1', date: d, status: s } as any); });
    const m = attendanceMonths(getDoc(), g, o);
    expect(m.map((x) => x.month)).toEqual(['2027-01', '2027-02']);
    expect(m[0].rows[0]).toMatchObject({ marks: ['X', ''], F: 1, FJ: 0 });
  });
  it('reuniones: los acuerdos se guardan, el chat los completa y Google no los borra', () => {
    const id = saveEvent({ title: 'Claustro', date: '2027-01-14', kind: 'reunion' });
    saveEvent({ title: 'Cosa mía', date: '2027-01-14', kind: 'reunion', personal: true });
    applyAcciones([{ tipo: 'reunion', titulo: 'claustro', fecha: '2027-01-14', acuerdos: 'Se aprueba el plan lector.' }] as any, 'x1');
    const ms = meetings(getDoc(), o.from, o.to);
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ id, acuerdos: 'Se aprueba el plan lector.' });
    expect(fromGoogle({ id: 'g', summary: 'Claustro', start: { date: '2027-01-14' } } as any, ms[0])?.acuerdos).toBe('Se aprueba el plan lector.');
  });
  it('iniciales y grados de progreso', () => {
    expect(docStudentName({ firstName: 'Lucía', lastName: 'Pérez de la Gala' } as any, true)).toBe('L. P. G.');
    expect([7, 6.9, 4.9].map(progressOf)).toEqual(['Conseguido', 'En proceso', 'Iniciado']);
  });
});
