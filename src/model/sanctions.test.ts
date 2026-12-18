import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones } from './claudeActions';
import { live } from './grading';
import { addSanction, isDone, nextSchoolDays, removeSanction, sanctionTodoId, sanctionsOn, sanctionsPending, setSanctionDone } from './sanctions';
import { __reset, getDoc } from './store';

function setup() {
  const g = createGroup('3.º B', '3.º Primaria');
  addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín Gil' }, { firstName: 'Rosa', lastName: 'Vega' }]);
  const [pepe, rosa] = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  return { g, pepe, rosa };
}

describe('castigos', () => {
  beforeEach(() => __reset());
  it('salta el fin de semana al contar días', () => {
    expect(nextSchoolDays('2027-10-08', 2)).toEqual(['2027-10-08', '2027-10-11']); // viernes → lunes
  });
  it('cada día es una tarea importante; cumplido = tarea hecha; queda en la ficha', () => {
    const { pepe } = setup();
    const [id1, id2] = addSanction({ studentIds: [pepe.id], dates: ['2027-10-07', '2027-10-08'], what: 'Sin recreo', reason: 'Pelea', phone: true });
    const t = getDoc().todos[sanctionTodoId(id1)];
    expect(t).toMatchObject({ due: '2027-10-07', important: true, text: '⛔ Pepe Martín: Sin recreo (1/2)' });
    expect(live(getDoc().events)).toHaveLength(2); // avisos en el móvil
    expect(live(getDoc().annotations)[0]).toMatchObject({ kind: 'negativo' });
    setSanctionDone(id1, true, '2027-10-07');
    expect(isDone(getDoc(), getDoc().sanctions[id1])).toBe(true);
    expect(sanctionsPending(getDoc(), '2027-10-09').map((s) => s.id)).toEqual([id2]);
    removeSanction(id1); removeSanction(id2);
    expect(live(getDoc().todos)).toHaveLength(0);
    expect(live(getDoc().annotations)).toHaveLength(0);
    expect(live(getDoc().events)).toHaveLength(0);
  });
  it('desde el chat: castigar y luego «ya ha cumplido»', () => {
    setup();
    const r = applyAcciones([{ tipo: 'castigo', grupo: '3.º B', alumnos: ['Pepe', 'Rosa'], que: 'Sin recreo', motivo: 'Insultos', fecha: '2027-10-07' }], 'c1');
    expect(r.problemas).toEqual([]);
    expect(sanctionsOn(getDoc(), '2027-10-07')).toHaveLength(2);
    applyAcciones([{ tipo: 'castigo', grupo: '3.º B', alumnos: ['Pepe', 'Rosa'], que: 'Sin recreo', fecha: '2027-10-07' }], 'c1'); // repetida
    expect(sanctionsOn(getDoc(), '2027-10-07')).toHaveLength(2);
    applyAcciones([{ tipo: 'castigo', grupo: '3.º B', alumnos: ['Pepe'], fecha: '2027-10-07', cumplido: true }], 'c2');
    expect(sanctionsOn(getDoc(), '2027-10-07').filter((s) => isDone(getDoc(), s)).map((s) => getDoc().students[s.studentId].firstName)).toEqual(['Pepe']);
  });
});

describe('castigos y vacaciones', () => {
  it('salta los días de vacaciones', async () => {
    const { saveHoliday } = await import('./planner');
    saveHoliday({ name: 'Navidad', from: '2027-12-23', to: '2028-01-07' });
    expect(nextSchoolDays('2027-12-22', 2)).toEqual(['2027-12-22', '2028-01-10']);
  });
});
