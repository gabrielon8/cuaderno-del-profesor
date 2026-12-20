import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { removeEvent, saveEvent } from './calendar';
import { live } from './grading';
import { patchReport } from './informe';
import { applyPrints, printId, printTodoId } from './prints';
import { __reset, getDoc, transact } from './store';

describe('🖨 Imprimir', () => {
  beforeEach(() => __reset());
  it('tutoría del lunes: aviso la víspera a las 20:00 y documento 2 días antes; sigue al evento y se quita si se borra', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Baddy', lastName: 'Vega' }]);
    const s = live(getDoc().students)[0];
    const id = saveEvent({ title: 'Tutoría Baddy', date: '2027-01-11', start: '14:00', endTime: '14:30', kind: 'tutoria', studentId: s.id, remind: [] });
    // Una semana antes: solo la tarea con aviso, aún sin documento.
    applyPrints('2027-01-04');
    expect(getDoc().prints[printId(id)]).toBeUndefined();
    expect(getDoc().todos[printTodoId(id)]).toMatchObject({ due: '2027-01-10', time: '20:00', phone: true, important: true });
    // El sábado (2 días antes): documento preparado.
    expect(applyPrints('2027-01-09')).toBe(1);
    expect(getDoc().prints[printId(id)]).toMatchObject({ kind: 'tutoria', studentId: s.id, date: '2027-01-11', time: '14:00', title: 'Tutoría con la familia de Baddy Vega' });
    expect(applyPrints('2027-01-09')).toBe(0);
    // Se cambia de día: el documento y la tarea le siguen.
    saveEvent({ ...getDoc().events[id], id, date: '2027-01-10' });
    applyPrints('2027-01-09');
    expect(getDoc().prints[printId(id)].date).toBe('2027-01-10');
    expect(getDoc().todos[printTodoId(id)].due).toBe('2027-01-09');
    removeEvent(id);
    applyPrints('2027-01-09');
    expect(live(getDoc().prints)).toHaveLength(0);
    expect(live(getDoc().todos).filter((t) => t.id === printTodoId(id))).toHaveLength(0);
  });

  it('junta del grupo: prepara los informes vacíos sin tocar los que ya tienen texto; lo quitado no vuelve', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'Uno' }, { firstName: 'Luis', lastName: 'Dos' }]);
    const [ana] = live(getDoc().students).sort((a, b) => a.order - b.order);
    patchReport(g, 'T2', ana.id, { report: 'Escrito a mano' });
    const id = saveEvent({ title: 'Junta de evaluación', date: '2027-03-24', kind: 'reunion', groupId: g, remind: [] });
    applyPrints('2027-03-22');
    const it = getDoc().prints[printId(id)];
    expect(it).toMatchObject({ kind: 'junta', groupId: g, period: 'T2' });
    expect(live(getDoc().juntas).filter((j) => j.id.includes('|T2|'))).toHaveLength(2);
    expect(getDoc().juntas[`group|${g}|T2|${ana.id}`].report).toBe('Escrito a mano');
    transact('quitar', (tx) => tx.remove('prints', it.id));
    applyPrints('2027-03-22');
    expect(live(getDoc().prints)).toHaveLength(0);
  });
});
