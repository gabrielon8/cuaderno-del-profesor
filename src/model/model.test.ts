import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, removeNode, setComment, setGrade } from './actions';
import { childrenOf, live, roundGrade, termValue, nodeValue } from './grading';
import { mergeDocs, validateDoc } from './merge';
import { rowsToStudents } from './importStudents';
import { __reset, getDoc, redo, undo } from './store';

function setup() {
  __reset();
  const g = createGroup('3.º A');
  addStudents(g, [{ firstName: 'Ana', lastName: 'López' }, { firstName: 'Luis', lastName: 'Pérez' }]);
  const nb = createNotebook(g, 'Matemáticas');
  const doc = getDoc();
  const term = live(doc.terms).find((t) => t.notebookId === nb && t.order === 0)!;
  const [ana, luis] = live(doc.students).sort((a, b) => a.order - b.order);
  return { g, nb, term, ana, luis };
}

describe('cálculo de notas', () => {
  beforeEach(() => __reset());

  it('media ponderada por categorías y celda en blanco no cuenta', () => {
    const { term, ana, luis } = setup();
    const tema = addNode(term.id, null, 'folder', 'Tema 1');
    const exam = addNode(term.id, tema, 'category', 'Exámenes', { weight: 60 });
    const trab = addNode(term.id, tema, 'category', 'Trabajo', { weight: 40 });
    const e1 = addNode(term.id, exam, 'column', 'Examen unidad 1');
    const t1 = addNode(term.id, trab, 'column', 'Ficha 1');
    const t2 = addNode(term.id, trab, 'column', 'Ficha 2');
    setGrade(e1, ana.id, 8);
    setGrade(t1, ana.id, 6);
    setGrade(t2, ana.id, 10);
    // Exámenes 8 * 0,6 + Trabajo 8 * 0,4 = 8
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(8);
    // Luis: solo tiene la ficha 1. Exámenes está vacío => no cuenta (no es un 0).
    setGrade(t1, luis.id, 5);
    expect(termValue(getDoc(), term.id, luis.id)).toBeCloseTo(5);
  });

  it('sin ninguna nota la media es vacía', () => {
    const { term, ana } = setup();
    addNode(term.id, null, 'column', 'Examen');
    expect(termValue(getDoc(), term.id, ana.id)).toBeNull();
  });

  it('columnas sobre otra nota máxima se pasan a 10', () => {
    const { term, ana } = setup();
    const c = addNode(term.id, null, 'column', 'Dictado', { max: 20 });
    setGrade(c, ana.id, 15);
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(7.5);
  });

  it('iconos con valor cuentan y las de texto no', () => {
    const { term, ana } = setup();
    const ic = addNode(term.id, null, 'column', 'Actitud', { type: 'icon' });
    const tx = addNode(term.id, null, 'column', 'Observación', { type: 'text' });
    setGrade(ic, ana.id, '😐');
    setGrade(tx, ana.id, 'Muy hablador');
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(5);
    setGrade(ic, ana.id, '➖');
    expect(termValue(getDoc(), term.id, ana.id)).toBeNull();
  });

  it('redondeo', () => {
    expect(roundGrade(4.5)).toBe(5);
    expect(roundGrade(4.49)).toBe(4);
    expect(roundGrade(4.4999999999)).toBe(5 - 0); // ruido de coma flotante
    expect(roundGrade(6.99, 'floor')).toBe(6);
    expect(roundGrade(null)).toBeNull();
  });

  it('plantilla de Additio: 3 trimestres, temas y categorías', () => {
    __reset();
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Inglés', 2);
    const terms = live(getDoc().terms).filter((t) => t.notebookId === nb).sort((a, b) => a.order - b.order);
    expect(terms.map((t) => t.name)).toEqual(['1.º trimestre', '2.º trimestre', '3.º trimestre']);
    const temas = childrenOf(getDoc(), terms[0].id, null);
    expect(temas.map((t) => t.name)).toEqual(['Tema 1', 'Tema 2']);
    expect(childrenOf(getDoc(), terms[0].id, temas[0].id).map((c) => c.name)).toContain('Speaking');
  });
});

describe('comentarios, deshacer y rehacer', () => {
  it('comentario sin nota se guarda y no cuenta', () => {
    const { term, ana } = setup();
    const c = addNode(term.id, null, 'column', 'Examen');
    setComment(c, ana.id, 'No vino y no se pudo evaluar');
    const g = getDoc().grades[`${c}|${ana.id}`];
    expect(g.comment).toBe('No vino y no se pudo evaluar');
    expect(g.value).toBeNull();
    expect(nodeValue(getDoc(), getDoc().nodes[c], ana.id)).toBeNull();
  });

  it('deshacer y rehacer una nota y un borrado de carpeta', () => {
    const { term, ana } = setup();
    const f = addNode(term.id, null, 'folder', 'Tema 1');
    const c = addNode(term.id, f, 'column', 'Examen');
    setGrade(c, ana.id, 7);
    setGrade(c, ana.id, 9);
    undo();
    expect(getDoc().grades[`${c}|${ana.id}`].value).toBe(7);
    redo();
    expect(getDoc().grades[`${c}|${ana.id}`].value).toBe(9);
    removeNode(f);
    expect(termValue(getDoc(), term.id, ana.id)).toBeNull();
    expect(getDoc().nodes[c]._del).toBe(true);
    undo();
    expect(getDoc().nodes[c]._del).toBeUndefined();
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(9);
  });
});

describe('sincronización', () => {
  it('fusión registro a registro: gana el más reciente y es conmutativa', () => {
    const { term, ana, luis } = setup();
    const c = addNode(term.id, null, 'column', 'Examen');
    const base = structuredClone(getDoc());
    // Dispositivo A (tablet) cambia la nota de Ana
    setGrade(c, ana.id, 6);
    const a = structuredClone(getDoc());
    // Dispositivo B (móvil), desde la base, pone nota a Luis más tarde
    const b = structuredClone(base);
    b.grades[`${c}|${luis.id}`] = { id: `${c}|${luis.id}`, columnId: c, studentId: luis.id, value: 4, _ts: Date.now() + 1000, _dev: 'movil' };
    const ab = mergeDocs(a, b);
    const ba = mergeDocs(b, a);
    expect(ab).toEqual(ba);
    expect(ab.grades[`${c}|${ana.id}`].value).toBe(6);
    expect(ab.grades[`${c}|${luis.id}`].value).toBe(4);
  });

  it('un borrado se propaga', () => {
    const { term } = setup();
    const c = addNode(term.id, null, 'column', 'Examen');
    const before = structuredClone(getDoc());
    removeNode(c);
    const merged = mergeDocs(before, getDoc());
    expect(merged.nodes[c]._del).toBe(true);
  });

  it('valida el archivo', () => {
    expect(() => validateDoc({ schema: 'otro' })).toThrow();
    expect(validateDoc(JSON.parse(JSON.stringify(getDoc())))).toBeTruthy();
  });
});

describe('importar alumnos', () => {
  it('columnas Nombre y Apellidos', () => {
    expect(rowsToStudents([['Apellidos', 'Nombre'], ['García Ruiz', 'Marta']])).toEqual([
      { firstName: 'Marta', lastName: 'García Ruiz' },
    ]);
  });
  it('una columna «Apellidos, Nombre»', () => {
    expect(rowsToStudents([['Alumno'], ['García Ruiz, Marta'], ['']])).toEqual([
      { firstName: 'Marta', lastName: 'García Ruiz' },
    ]);
  });
});
