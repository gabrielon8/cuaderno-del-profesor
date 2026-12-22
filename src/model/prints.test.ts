import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { removeEvent, saveEvent } from './calendar';
import { live } from './grading';
import { patchReport } from './informe';
import { addUploadedDoc, applyPrints, printId, printTodoId } from './prints';
import { localFileIds } from './files';
import { __reset, getDoc, transact } from './store';

describe('🖨 Imprimir', () => {
  beforeEach(() => __reset());
  it('tutoría del lunes: aviso la víspera a las 20:00 y documento 2 días antes; sigue al evento y se quita si se borra', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Bruno', lastName: 'Vidal' }]);
    const s = live(getDoc().students)[0];
    const id = saveEvent({ title: 'Tutoría Bruno', date: '2027-01-11', start: '14:00', endTime: '14:30', kind: 'tutoria', studentId: s.id, remind: [] });
    // Una semana antes: solo la tarea con aviso, aún sin documento.
    applyPrints('2027-01-04');
    expect(getDoc().prints[printId(id)]).toBeUndefined();
    expect(getDoc().todos[printTodoId(id)]).toMatchObject({ due: '2027-01-10', time: '20:00', phone: true, important: true });
    // El sábado (2 días antes): documento preparado.
    expect(applyPrints('2027-01-09')).toBe(1);
    expect(getDoc().prints[printId(id)]).toMatchObject({ kind: 'tutoria', studentId: s.id, date: '2027-01-11', time: '14:00', title: 'Tutoría con la familia de Bruno Vidal' });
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

describe('documentos que se piden', () => {
  beforeEach(() => __reset());
  it('absentismo y lo que pasó un día, también desde el chat', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }]);
    const s = live(getDoc().students)[0];
    transact('lista', (tx) => {
      tx.put('attendance', { id: `${g}|2027-01-11|${s.id}`, groupId: g, studentId: s.id, date: '2027-01-11', status: 'F' } as any);
      tx.put('attendance', { id: `${g}|2027-01-12|${s.id}`, groupId: g, studentId: s.id, date: '2027-01-12', status: 'FJ', comment: 'médico' } as any);
      tx.put('annotations', { id: 'a1', studentId: s.id, date: '2027-01-12', kind: 'negativo', text: 'Empuja a un compañero en la fila' } as any);
    });
    const r = applyAcciones([
      { tipo: 'documento', clase: 'absentismo', alumno: 'Pepe', desde: '2027-01-11', hasta: '2027-01-15' },
      { tipo: 'documento', clase: 'dia', alumno: 'Pepe', fecha: '2027-01-12' },
    ] as any, 'doc1');
    expect(r.problemas).toEqual([]);
    const [abs, dia] = live(getDoc().prints).sort((a, b) => a.kind.localeCompare(b.kind));
    expect(abs.text).toMatch(/Días lectivos en el periodo: 5/);
    expect(abs.text).toMatch(/Faltas sin justificar: 1 — 11\/01/);
    expect(abs.text).toMatch(/Faltas justificadas: 1 — 12\/01 \(médico\)/);
    expect(abs.text).toMatch(/Porcentaje de ausencia: 40 %/);
    expect(dia.text).toMatch(/Asistencia: Falta justificada \(médico\)/);
    expect(dia.text).toMatch(/Negativo: Empuja a un compañero/);
    expect(applyAcciones([{ tipo: 'documento', clase: 'dia', alumno: 'Pepe', fecha: '2027-01-12' }] as any, 'doc1').hecho).toEqual([]);
  });
  it('documento libre y plantilla propia: lo guardado vale para otro alumno', async () => {
    const { applyAcciones } = await import('./claudeActions');
    const { addStudentDoc, saveAsTemplate } = await import('./prints');
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Pepe', lastName: 'Martín' }, { firstName: 'Rosa', lastName: 'Vidal' }]);
    const [pepe, rosa] = live(getDoc().students).sort((a, b) => a.order - b.order);
    transact('x', (tx) => tx.put('annotations', { id: 'a2', studentId: rosa.id, date: '2027-02-01', kind: 'positivo', text: 'Ayuda en el comedor' } as any));
    const id = addStudentDoc('libre', pepe.id, '2027-01-08', '2027-03-26', '2027-03-26', undefined, { title: 'Informe para Servicios Sociales' });
    const it = getDoc().prints[id];
    expect(it.text).toMatch(/^INFORME PARA SERVICIOS SOCIALES/);
    expect(it.text).toMatch(/Alumno\/a: Pepe Martín/);
    saveAsTemplate(it, 'Informe de {grupo}\nAlumno: Pepe Martín, del 08/01/2027 al 26/03/2027.\nFaltas: {faltas}\nLo positivo:\n{positivas}', 'Servicios Sociales');
    const r = applyAcciones([{ tipo: 'documento', clase: 'libre', plantilla: 'servicios sociales', alumno: 'Rosa', desde: '2027-01-08', hasta: '2027-02-28' }] as any, 'tp');
    expect(r.problemas).toEqual([]);
    const doc2 = live(getDoc().prints).find((x) => x.studentId === rosa.id)!;
    expect(doc2.text).toBe('Informe de 3.º A\nAlumno: Rosa Vidal, del 08/01/2027 al 28/02/2027.\nFaltas: 0\nLo positivo:\n• 01/02 · 👍 Positivo: Ayuda en el comedor');
    expect(doc2.title).toMatch(/^Servicios Sociales · Rosa Vidal/);
  });

  it('📎 documento subido: queda en Imprimir con su archivo guardado aparte', async () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Bruno', lastName: 'Vidal' }]);
    const s = live(getDoc().students)[0];
    const f = Object.assign(new Blob(['%PDF-1.4 prueba'], { type: 'application/pdf' }), { name: 'Autorización excursión.pdf' });
    const id = await addUploadedDoc(f, '2026-12-21', { date: '2027-01-12', studentId: s.id });
    const it = getDoc().prints[id];
    expect(it).toMatchObject({ kind: 'archivo', title: 'Autorización excursión', fileName: 'Autorización excursión.pdf', date: '2027-01-12', studentId: s.id, groupId: g });
    expect(it.fileId).toMatch(/^f_.+\.pdf$/);
    expect(await localFileIds()).toContain(it.fileId);
    // Preparar lo del calendario no lo toca.
    applyPrints('2027-01-10');
    expect(getDoc().prints[id]).toBeTruthy();
  });
});

describe('Avisos de pendientes', () => {
  beforeEach(() => __reset());
  it('no los toma por juntas y quita lo que salió de ellos', () => {
    transact('t', (tx) => {
      tx.put('events', { id: 'ev_dg_2026-12-22_0830', date: '2026-12-22', start: '08:30', kind: 'otro', title: '📋 11 pendientes: Raíces: publicar notas de la 1.ª evaluación' } as any);
      tx.put('todos', { id: 'td_pr_ev_dg_2026-12-21_1400', text: '🖨 Revisar e imprimir: 📋', done: true, order: 0 } as any);
      tx.put('prints', { id: 'pr_ev_dg_2026-12-21_1400', kind: 'junta', eventId: 'ev_dg_2026-12-21_1400', date: '2026-12-21', title: 'x', created: '2026-12-21' } as any);
    });
    expect(applyPrints('2026-12-21')).toBe(0);
    const d = getDoc();
    expect(live(d.todos).some((t) => t.id.startsWith('td_pr_ev_dg'))).toBe(false);
    expect(live(d.prints ?? {}).some((p) => p.eventId?.startsWith('ev_dg_'))).toBe(false);
  });
});
