import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup } from './actions';
import { applyAcciones, findStudent, isAccionesFile } from './claudeActions';
import { live } from './grading';
import { __reset, getDoc } from './store';

describe('órdenes de Claude', () => {
  beforeEach(() => __reset());
  const setup = () => {
    const g = createGroup('3.º A');
    addStudents(g, [
      { firstName: 'Nerea', lastName: 'López' }, { firstName: 'Javier', lastName: 'Sanz' },
      { firstName: 'José', lastName: 'Pérez' }, { firstName: 'Lucía', lastName: 'Gil' },
    ]);
    return g;
  };

  it('«hoy no han venido Nerea, Javi y José»: el resto presentes', () => {
    const g = setup();
    const r = applyAcciones([{ tipo: 'asistencia', grupo: '3A', fecha: '2027-09-15', faltan: ['Nerea', 'Javi', 'José Pérez'] }], 'f1');
    expect(r.problemas).toEqual([]);
    const at = live(getDoc().attendance).filter((a) => a.groupId === g && a.date === '2027-09-15');
    const by = Object.fromEntries(at.map((a) => [getDoc().students[a.studentId].firstName, a.status]));
    expect(by).toEqual({ Nerea: 'F', Javier: 'F', José: 'F', Lucía: 'P' });
    expect(r.hecho[0]).toMatch(/faltan Nerea, Javier, José/);
  });

  it('no se inventa a quien no encuentra, y no duplica si se aplica dos veces', () => {
    setup();
    const acc = [
      { tipo: 'asistencia' as const, grupo: '3.º A', fecha: '2027-09-16', faltan: ['Pepe'] },
      { tipo: 'evento' as const, titulo: 'Tutoría con la familia', fecha: '2027-09-20', inicio: '16:00', clase: 'tutoria' as const, grupo: '3A', alumno: 'Lucía' },
      { tipo: 'tarea' as const, texto: 'Fotocopias mañana' },
      { tipo: 'anotacion' as const, grupo: '3A', alumno: 'Javi', clase: 'positivo' as const, texto: 'Ayuda a un compañero' },
      { tipo: 'asistencia' as const, grupo: '5.º B', fecha: 'hoy', faltan: [] },
    ];
    const r = applyAcciones(acc, 'f2');
    expect(r.problemas).toEqual(['Asistencia 3.º A: no sé quién es «Pepe».', 'No encuentro el grupo «5.º B».']);
    applyAcciones(acc, 'f2');
    expect(live(getDoc().events)).toHaveLength(1);
    expect(live(getDoc().todos)).toHaveLength(1);
    expect(live(getDoc().annotations)).toHaveLength(1);
    expect(live(getDoc().events)[0].studentId).toBeTruthy();
  });

  it('reconoce el archivo y busca por el principio del nombre solo si no hay dudas', () => {
    expect(isAccionesFile({ 'cuaderno-acciones': 1, acciones: [] })).toBe(true);
    expect(isAccionesFile({ groups: {} })).toBe(false);
    const g = setup();
    const list = live(getDoc().students).filter((s) => s.groupId === g);
    expect(findStudent(list, 'Javi')?.firstName).toBe('Javier');
    expect(findStudent(list, 'Jo')).toBeUndefined();
  });
});

describe('alumno y tutoría por órdenes', () => {
  beforeEach(() => __reset());
  it('crea el alumno con sus datos y luego los completa sin duplicar', async () => {
    const { parseAccionesText } = await import('./claudeActions');
    createGroup('3.º A (ejemplo)');
    const txt = '```json\n' + JSON.stringify({ 'cuaderno-acciones': 1, acciones: [{
      tipo: 'alumno', grupo: '3A', nombre: 'Ana', apellidos: 'Prueba Inventada', nacimiento: '01/02/2018', nia: '123',
      direccion: 'Calle Falsa 1', telefono: '600000000', observaciones: 'esto es una prueba',
      contactos: [{ nombre: 'Eva Inventada', parentesco: 'Madre', telefono: '600000001', tutorLegal: true, recoge: true },
        { nombre: 'Tío Ficticio', parentesco: 'Tío', telefono: '600000002', recoge: true }],
      otrosProfesores: [{ texto: 'Le cuesta empezar las tareas', curso: '2.º' }],
    }] }) + '\n```';
    const acc = parseAccionesText(txt);
    const r = applyAcciones(acc, 'x1');
    expect(r.problemas).toEqual([]);
    const ana = () => live(getDoc().students).find((s) => s.firstName === 'Ana')!;
    expect(ana()).toMatchObject({ birthDate: '2018-02-01', nia: '123', address: 'Calle Falsa 1', notes: 'esto es una prueba' });
    expect(ana().contacts).toHaveLength(2);
    expect(ana().contacts![0]).toMatchObject({ guardian: true, canPickUp: true });
    applyAcciones(acc, 'x1');
    applyAcciones([{ tipo: 'alumno', grupo: '3A', nombre: 'Ana', apellidos: 'Prueba Inventada', salud: 'Asma' }], 'x2');
    expect(live(getDoc().students)).toHaveLength(1);
    expect(ana()).toMatchObject({ health: 'Asma', nia: '123' });
    applyAcciones([{ tipo: 'tutoria', grupo: '3A', alumno: 'Ana', fecha: '2027-10-01', con: 'Madre', resumen: 'Bien adaptada' }], 'x3');
    expect(live(getDoc().tutorias)[0]).toMatchObject({ studentId: ana().id, with: 'Madre' });
    expect(() => parseAccionesText('hola')).toThrow(/No encuentro/);
  });
});
