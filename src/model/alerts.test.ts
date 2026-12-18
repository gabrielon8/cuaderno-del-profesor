import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setAttendance, setGrade } from './actions';
import { alertsOverview, markAlertsSeen, setAlertRules, studentAlerts } from './alerts';
import { addItem, createChecklist, setMark } from './checklists';
import { live } from './grading';
import { addAnnotation } from './student';
import { __reset, getDoc } from './store';

function setup() {
  const g = createGroup('3.º B', '3.º Primaria');
  addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }, { firstName: 'Rosa', lastName: 'Vega' }]);
  const [pepe, rosa] = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  return { g, pepe, rosa };
}
const st = (id: string) => getDoc().students[id];

describe('alumnos a vigilar', () => {
  beforeEach(() => __reset());
  it('faltas y negativos por encima del umbral', () => {
    const { g, pepe, rosa } = setup();
    for (const d of ['2027-10-04', '2027-10-05', '2027-10-07']) setAttendance(g, d, pepe.id, 'F');
    setAttendance(g, '2027-10-06', rosa.id, 'F');
    for (const d of ['2027-10-01', '2027-10-05', '2027-10-07']) addAnnotation({ studentId: pepe.id, date: d, kind: 'negativo', text: 'Habla' });
    const a = studentAlerts(getDoc(), st(pepe.id), '2027-10-08');
    expect(a.map((x) => x.kind)).toEqual(['faltas', 'negativos']);
    expect(a[0].text).toBe('3 faltas en 30 días');
    expect(studentAlerts(getDoc(), st(rosa.id), '2027-10-08')).toEqual([]);
    // Dos avisos sin contacto con la familia → sugerencia de tutoría
    expect(alertsOverview(getDoc(), '2027-10-08')[0].tutoria).toMatch(/tutoría/);
  });
  it('«Visto» lo oculta hasta que hay algo nuevo', () => {
    const { g, pepe } = setup();
    for (const d of ['2027-10-04', '2027-10-05', '2027-10-07']) setAttendance(g, d, pepe.id, 'F');
    const [a] = studentAlerts(getDoc(), st(pepe.id), '2027-10-08');
    markAlertsSeen(pepe.id, [a.key]);
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')).toEqual([]);
    setAttendance(g, '2027-10-08', pepe.id, 'F');
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')[0].text).toBe('4 faltas en 30 días');
  });
  it('umbrales por grupo', () => {
    const { g, pepe } = setup();
    setAttendance(g, '2027-10-04', pepe.id, 'R');
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')).toEqual([]);
    setAlertRules(g, { retrasos: 1 });
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')[0]).toMatchObject({ kind: 'retrasos' });
  });
  it('notas seguidas por debajo de 5 (sobre su máximo; NP cuenta)', () => {
    const { g, pepe, rosa } = setup();
    const nb = createNotebook(g, 'Matemáticas');
    const t = live(getDoc().terms).filter((x) => x.notebookId === nb).sort((a, b) => a.order - b.order)[0];
    const c1 = addNode(t.id, null, 'column', 'Examen 1', { max: 8 });
    const c2 = addNode(t.id, null, 'column', 'Examen 2');
    setGrade(c1, pepe.id, 3); setGrade(c2, pepe.id, 'NP');
    setGrade(c1, rosa.id, 3); setGrade(c2, rosa.id, 6);
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')[0]).toMatchObject({ kind: 'notas', text: 'Matemáticas: 2 notas seguidas por debajo de 5' });
    expect(studentAlerts(getDoc(), st(rosa.id), '2027-10-08')).toEqual([]);
  });
  it('autorización que falta antes de la excursión', () => {
    const { g, pepe, rosa } = setup();
    const l = createChecklist(g, 'Autorizaciones');
    const it = addItem(l, 'Museo', '2027-10-12', ['Entregada', 'Devuelta']);
    for (const s of [pepe, rosa]) setMark(l, `${it}~0`, s.id, 'si');
    setMark(l, `${it}~1`, rosa.id, 'si');
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-08')[0]).toMatchObject({ kind: 'entregas', text: 'Autorizaciones · Museo: sin devuelta' });
    expect(studentAlerts(getDoc(), st(rosa.id), '2027-10-08')).toEqual([]);
    expect(studentAlerts(getDoc(), st(pepe.id), '2027-10-01')).toEqual([]); // aún faltan más de 7 días
  });
});
