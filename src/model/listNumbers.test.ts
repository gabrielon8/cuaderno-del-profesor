import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup, ensureListNumbers, renumberGroup } from './actions';
import { applyAcciones, findStudent } from './claudeActions';
import { live } from './grading';
import { __reset, getDoc, transact } from './store';

const nums = (g: string) => live(getDoc().students).filter((s) => s.groupId === g).sort((a, b) => a.order - b.order).map((s) => s.num);

describe('número de lista', () => {
  beforeEach(() => __reset());
  it('los alumnos nuevos se numeran a continuación', () => {
    const g = createGroup('3.º', '3.º Primaria');
    addStudents(g, [{ firstName: 'Ana', lastName: 'A' }, { firstName: 'Bea', lastName: 'B' }]);
    addStudents(g, [{ firstName: 'Carla', lastName: 'C' }]);
    expect(nums(g)).toEqual([1, 2, 3]);
  });
  it('a los que no tenían número se lo pone por el orden de la lista, sin tocar los que ya tienen', () => {
    const g = createGroup('4.º', '4.º Primaria');
    addStudents(g, [{ firstName: 'Ana', lastName: 'A' }, { firstName: 'Bea', lastName: 'B' }, { firstName: 'Carla', lastName: 'C' }]);
    const [a, b, c] = live(getDoc().students).filter((s) => s.groupId === g).sort((x, y) => x.order - y.order);
    transact('x', (tx) => { tx.patch('students', a.id, { num: undefined }); tx.patch('students', c.id, { num: undefined }); tx.patch('students', b.id, { num: 7 }); });
    expect(ensureListNumbers()).toBe(2);
    expect(nums(g)).toEqual([8, 7, 9]);
    expect(ensureListNumbers()).toBe(0);
    renumberGroup(g);
    expect(nums(g)).toEqual([1, 2, 3]);
  });
  it('desde el chat se puede nombrar por número', () => {
    const g = createGroup('3.º', '3.º Primaria');
    addStudents(g, [{ firstName: 'Ana', lastName: 'A' }, { firstName: 'Bea', lastName: 'Bravo' }]);
    const list = live(getDoc().students).filter((s) => s.groupId === g);
    expect(findStudent(list, '2')?.firstName).toBe('Bea');
    expect(findStudent(list, 'el 2')?.firstName).toBe('Bea');
    expect(findStudent(list, 'nº 1')?.firstName).toBe('Ana');
    expect(findStudent(list, 'Bea')?.firstName).toBe('Bea');
    const r = applyAcciones([{ tipo: 'asistencia', grupo: '3.º', fecha: '2027-01-11', faltan: ['2'] } as any], 't');
    expect(r.problemas).toEqual([]);
  });
});

describe('limpiar alumnos duplicados', () => {
  beforeEach(() => __reset());
  it('quita el duplicado con su asistencia y corrige el nombre del otro', () => {
    const g = createGroup('3.º', '3.º Primaria');
    addStudents(g, [{ firstName: 'Josetmy Camila', lastName: 'Sulbaran Calzadilla, Josetmy Camila' }, { firstName: 'Josemi', lastName: 'Sulbaran' }]);
    const [a, b] = live(getDoc().students).filter((s) => s.groupId === g).sort((x, y) => x.order - y.order);
    applyAcciones([{ tipo: 'asistencia', grupo: '3.º', fecha: '2027-01-11', faltan: ['1', '2'] } as any], 'x');
    const r = applyAcciones([{ tipo: 'limpiar', alumnos: [b.id], renombrar: [{ id: a.id, apellidos: 'Sulbaran Calzadilla' }] } as any], 'y');
    expect(r.problemas).toEqual([]);
    expect(live(getDoc().students).map((s) => s.lastName)).toEqual(['Sulbaran Calzadilla']);
    expect(live(getDoc().attendance).every((x) => x.studentId === a.id)).toBe(true);
  });
});

describe('Ordenar A-Z', () => {
  it('ordena por apellidos como Raíces y numera', async () => {
    const { __reset, getDoc } = await import('./store');
    const { live } = await import('./grading');
    const { sortGroupAlpha } = await import('./actions');
    __reset();
    const g = createGroup('3.º');
    addStudents(g, [{ firstName: 'Triana', lastName: 'Jiménez Montoya' }, { firstName: 'Sara', lastName: 'de la Rosa Panadero' }, { firstName: 'Neandra Julieth', lastName: 'Hinojosa Mideyros' }, { firstName: 'Anuar', lastName: 'Haroun' }, { firstName: 'Diego', lastName: 'Alcina Ramirez' }]);
    sortGroupAlpha(g);
    const l = live(getDoc().students).sort((a, b) => a.order - b.order);
    expect(l.map((s) => `${s.num}. ${s.lastName}`)).toEqual(['1. Alcina Ramirez', '2. de la Rosa Panadero', '3. Haroun', '4. Hinojosa Mideyros', '5. Jiménez Montoya']);
  });
});
