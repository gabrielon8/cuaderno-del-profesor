import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { removeEvent, saveEvent } from './calendar';
import { applyAcciones } from './claudeActions';
import { eventTutoriaId, familyHistory, familyOverview } from './familyLog';
import { live } from './grading';
import { __reset, getDoc } from './store';

function setup() {
  const g = createGroup('3.º C', '3.º Primaria');
  addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }, { firstName: 'Rosa', lastName: 'Vega' }]);
  const [pepe, rosa] = live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order);
  return { g, pepe, rosa };
}

describe('historial con familias', () => {
  beforeEach(() => __reset());
  it('un evento de tutoría con alumno se apunta solo en su historial y sigue al evento', () => {
    const { pepe } = setup();
    const id = saveEvent({ title: 'Tutoría con la familia de Pepe', date: '2027-10-05', start: '16:30', kind: 'tutoria', studentId: pepe.id, remind: [] });
    let h = familyHistory(getDoc(), pepe.id, '2027-10-01');
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ date: '2027-10-05', time: '16:30', status: 'programada', eventId: id });
    // Pasa la fecha sin acta → «sin acta».
    expect(familyHistory(getDoc(), pepe.id, '2027-10-06')[0].status).toBe('sin acta');
    // Se cambia la fecha del evento: la tutoría la sigue.
    saveEvent({ id, title: 'Tutoría con la familia de Pepe', date: '2027-10-07', kind: 'tutoria', studentId: pepe.id, remind: [] });
    expect(getDoc().tutorias[eventTutoriaId(id)].date).toBe('2027-10-07');
    // Borrar el evento sin acta la quita.
    removeEvent(id);
    expect(familyHistory(getDoc(), pepe.id)).toHaveLength(0);
  });
  it('el acta que llega desde el chat se añade a la tutoría de ese día (no crea otra)', () => {
    const { pepe } = setup();
    const id = saveEvent({ title: 'Tutoría Pepe', date: '2027-10-05', kind: 'tutoria', studentId: pepe.id, remind: [] });
    const r = applyAcciones([{ tipo: 'tutoria', grupo: '3.º C', alumno: 'Pepe', fecha: '2027-10-05', con: 'Madre', resumen: 'Le cuesta la lectura; leerán 15 min en casa.' }], 'acta1');
    expect(r.problemas).toEqual([]);
    expect(live(getDoc().tutorias)).toHaveLength(1);
    const t = getDoc().tutorias[eventTutoriaId(id)];
    expect(t).toMatchObject({ with: 'Madre', summary: 'Le cuesta la lectura; leerán 15 min en casa.' });
    expect(familyHistory(getDoc(), pepe.id, '2027-10-06')[0].status).toBe('hecha');
    // Si luego se borra el evento, la tutoría con acta se queda.
    removeEvent(id);
    expect(live(getDoc().tutorias)).toHaveLength(1);
  });
  it('resumen de la clase: sin contacto, sin acta y próximas', () => {
    const { g, pepe } = setup();
    saveEvent({ title: 'Tutoría', date: '2027-10-05', kind: 'tutoria', studentId: pepe.id, remind: [] });
    applyAcciones([{ tipo: 'tutoria', grupo: '3.º C', alumno: 'Rosa', fecha: '2027-10-02', via: 'Llamada', motivo: 'Fiebre', resumen: 'La recogen a las 12.' }], 'll');
    const rows = familyOverview(getDoc(), g, '2027-10-10');
    expect(rows.map((r) => [r.s.firstName, r.inTerm, r.noActa.length])).toEqual([['Pepe', 1, 1], ['Rosa', 1, 0]]);
  });
  it('la familia no acudió: queda marcada, no cuenta como contacto y sale en el informe', () => {
    const { g, pepe } = setup();
    saveEvent({ title: 'Tutoría Pepe', date: '2027-10-05', kind: 'tutoria', studentId: pepe.id, remind: [] });
    const r = applyAcciones([{ tipo: 'tutoria', grupo: '3.º C', alumno: 'Pepe', fecha: '2027-10-05', con: 'Madre', noAcudio: true }], 'ns');
    expect(r.problemas).toEqual([]);
    const h = familyHistory(getDoc(), pepe.id, '2027-10-06');
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ noShow: true, status: 'hecha', summary: 'Madre no acudió a la tutoría.' });
    expect(familyOverview(getDoc(), g, '2027-10-10').find((x) => x.s.id === pepe.id)!.inTerm).toBe(0);
  });
});
