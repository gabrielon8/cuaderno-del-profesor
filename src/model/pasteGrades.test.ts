import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade } from './actions';
import { gradeId, live } from './grading';
import { applyPasted, matchStudent, parsePasted } from './pasteGrades';
import { __reset, getDoc } from './store';

describe('pegar una columna', () => {
  beforeEach(() => __reset());
  const setup = () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Lucía', lastName: 'Alonso Gil' }, { firstName: 'Hugo', lastName: 'Benítez Mora' }, { firstName: 'Martina', lastName: 'Castro León' }]);
    const nb = createNotebook(g, 'Matemáticas');
    const t = live(getDoc().terms).find((x) => x.notebookId === nb && x.order === 0)!;
    const col = addNode(t.id, null, 'column', 'Examen');
    return { col, list: live(getDoc().students).sort((a, b) => a.order - b.order) };
  };

  it('por orden, con aciertos y NP', () => {
    const { list } = setup();
    const r = parsePasted('7,5\n6/8\nNP\n', list, { max: 10, type: 'number' });
    expect(r.map((x) => x.value)).toEqual([7.5, 7.5, 'NP']);
    expect(parsePasted('1\n2\n3\n4', list, { max: 10, type: 'number' })[3].error).toMatch(/Sobra/);
  });

  it('por nombre (tabulador, «;» o nota al final), sin tildes y con cabecera', () => {
    const { list } = setup();
    const r = parsePasted('Alumno\tNota\nCastro León, Martina\t9\nhugo benitez;4,5\nLucia Alonso 8\nPepe Pérez\t5', list, { max: 10, type: 'number' });
    expect(r[0].value).toBeUndefined();
    expect(r.slice(1, 4).map((x) => [x.studentId, x.value])).toEqual([[list[2].id, 9], [list[1].id, 4.5], [list[0].id, 8]]);
    expect(r[4].error).toMatch(/No encuentro/);
    expect(matchStudent('Martina', list)?.id).toBe(list[2].id);
  });

  it('aplica sin pisar lo que ya hay salvo que se pida', () => {
    const { col, list } = setup();
    setGrade(col, list[0].id, 3);
    const rows = parsePasted('7\n8\n9', list, { max: 10, type: 'number' });
    expect(applyPasted(col, rows, false)).toBe(2);
    expect(getDoc().grades[gradeId(col, list[0].id)].value).toBe(3);
    expect(applyPasted(col, rows, true)).toBe(3);
    expect(getDoc().grades[gradeId(col, list[0].id)].value).toBe(7);
  });
});
