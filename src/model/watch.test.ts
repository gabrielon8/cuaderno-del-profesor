import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup, setAttendance } from './actions';
import { studentAlerts } from './alerts';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { __reset, getDoc } from './store';
import { removeTodo } from './todos';
import { applyWatchRules, watchHits } from './watch';

function setup() {
  const g = createGroup('3.º B', '3.º Primaria');
  addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }, { firstName: 'Rosa', lastName: 'Vega' }]);
  const [pepe, rosa] = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  // Se pasa lista 6 días de diciembre
  for (const d of ['01', '02', '03', '06', '07', '08']) { setAttendance(g, `2027-12-${d}`, rosa.id, 'P'); }
  return { g, pepe, rosa };
}
const todos = () => live(getDoc().todos);

describe('reglas de vigilancia', () => {
  beforeEach(() => __reset());
  it('absentismo: 5 injustificadas en el mes → aviso y una sola tarea', () => {
    const { g, pepe } = setup();
    applyAcciones([{ tipo: 'vigilancia', nombre: 'Absentismo', que: 'faltas injustificadas', cuantas: 5, periodo: 'mes', tarea: 'Llamar a la familia' }], 'k1');
    for (const d of ['01', '02', '03', '06']) setAttendance(g, `2027-12-${d}`, pepe.id, 'F');
    setAttendance(g, '2027-12-07', pepe.id, 'FJ');
    expect(watchHits(getDoc(), '2027-12-08')).toHaveLength(0); // la justificada no cuenta
    setAttendance(g, '2027-12-08', pepe.id, 'F');
    expect(applyWatchRules('2027-12-08')).toBe(1);
    expect(applyWatchRules('2027-12-08')).toBe(0); // no repite
    expect(todos()[0]).toMatchObject({ important: true, due: '2027-12-08', text: 'Llamar a la familia · Pepe Martín (Absentismo: 5 faltas injustificadas en diciembre)' });
    expect(studentAlerts(getDoc(), getDoc().students[pepe.id], '2027-12-08')[0]).toMatchObject({ kind: 'regla' });
    // Si borra la tarea, no vuelve a salir este mes
    removeTodo(todos()[0].id);
    expect(applyWatchRules('2027-12-09')).toBe(0);
  });
  it('solo un alumno: 3 injustificadas seguidas (los días en que se pasó lista)', () => {
    const { g, pepe, rosa } = setup();
    applyAcciones([{ tipo: 'vigilancia', nombre: 'Seguimiento', grupo: '3.º B', alumno: 'Pepe', que: 'injustificadas', cuantas: 3, periodo: 'seguidas', tarea: 'Llamar a los padres' }], 'k2');
    setAttendance(g, '2027-12-03', pepe.id, 'F'); setAttendance(g, '2027-12-06', pepe.id, 'F');
    setAttendance(g, '2027-12-07', pepe.id, 'P'); setAttendance(g, '2027-12-08', pepe.id, 'F');
    expect(watchHits(getDoc(), '2027-12-08')).toHaveLength(0); // el martes vino
    setAttendance(g, '2027-12-07', pepe.id, 'F');
    const h = watchHits(getDoc(), '2027-12-08');
    expect(h.map((x) => x.text)).toEqual(['4 faltas injustificadas seguidas (desde el 3/12)']);
    for (const d of ['06', '07', '08']) setAttendance(g, `2027-12-${d}`, rosa.id, 'F');
    expect(watchHits(getDoc(), '2027-12-08')).toHaveLength(1); // Rosa no está en la regla
  });
  it('quitar una regla desde el chat', () => {
    setup();
    applyAcciones([{ tipo: 'vigilancia', nombre: 'Retrasos', grupo: '3.º B', que: 'retrasos', cuantas: 3, periodo: 30 }], 'k3');
    expect(live(getDoc().watchRules)[0]).toMatchObject({ period: 'dias', days: 30, what: 'retrasos' });
    applyAcciones([{ tipo: 'vigilancia', nombre: 'Retrasos', grupo: '3.º B', que: 'retrasos', cuantas: 3, periodo: 30, quitar: true }], 'k4');
    expect(live(getDoc().watchRules)).toHaveLength(0);
  });
});
