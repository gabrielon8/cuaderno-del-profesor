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

describe('modos de cálculo y rúbricas', () => {
  it('media aritmética ignora pesos; máximo; mínimo', async () => {
    const { term, ana } = setup();
    const { updateNode } = await import('./actions');
    const f = addNode(term.id, null, 'folder', 'Tema 1');
    const a = addNode(term.id, f, 'column', 'A', { weight: 90 });
    const b = addNode(term.id, f, 'column', 'B', { weight: 10 });
    setGrade(a, ana.id, 10);
    setGrade(b, ana.id, 4);
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(9.4);
    updateNode(f, { calc: 'mean' });
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(7);
    updateNode(f, { calc: 'max' });
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(10);
    updateNode(f, { calc: 'min' });
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(4);
  });

  it('suma de puntos con tope', async () => {
    const { term, ana } = setup();
    const { updateNode } = await import('./actions');
    const f = addNode(term.id, null, 'category', 'Puntos', { calc: 'sum', max: 10 });
    const a = addNode(term.id, f, 'column', 'Pregunta 1', { max: 4 });
    const b = addNode(term.id, f, 'column', 'Pregunta 2', { max: 6 });
    setGrade(a, ana.id, 3);
    setGrade(b, ana.id, 4.5);
    expect(nodeValue(getDoc(), getDoc().nodes[f], ana.id)).toBeCloseTo(7.5);
    updateNode(a, { max: 10 });
    setGrade(a, ana.id, 8);
    expect(nodeValue(getDoc(), getDoc().nodes[f], ana.id)).toBeCloseTo(10); // tope
  });

  it('rúbrica: nota según niveles y pesos, reutilizable', async () => {
    const { term, ana, luis } = setup();
    const { newRubricTemplate, saveRubric, setRubricGrade } = await import('./actions');
    const r = newRubricTemplate('Speaking');
    r.criteria[0].weight = 3; // pronunciación pesa 3
    saveRubric(r);
    const c1 = addNode(term.id, null, 'column', 'Speaking T1', { type: 'rubric', rubricId: r.id });
    const c2 = addNode(term.id, null, 'column', 'Speaking T2', { type: 'rubric', rubricId: r.id });
    // Escala de serie 2 · 5 · 7 · 10. Ana: Excelente (10) en el criterio 1 y En proceso (5) en el 2 → (10*3 + 5*1)/4 = 8,75
    setRubricGrade(c1, ana.id, { [r.criteria[0].id]: r.levels[3].id, [r.criteria[1].id]: r.levels[1].id });
    expect(getDoc().grades[`${c1}|${ana.id}`].value).toBeCloseTo(8.75);
    setRubricGrade(c2, luis.id, { [r.criteria[1].id]: r.levels[2].id });
    expect(getDoc().grades[`${c2}|${luis.id}`].value).toBeCloseTo(7); // Satisfactorio
    setComment(c1, ana.id, 'Muy buena');
    expect(getDoc().grades[`${c1}|${ana.id}`].rubric).toBeTruthy();
  });

  it('nota final del curso y copiar estructura', async () => {
    const { nb, ana } = setup();
    const { copyTermStructure, updateTerm } = await import('./actions');
    const { courseValue, childrenOf: ch } = await import('./grading');
    const terms = live(getDoc().terms).filter((t) => t.notebookId === nb).sort((a, b) => a.order - b.order);
    const c1 = addNode(terms[0].id, null, 'column', 'Examen');
    setGrade(c1, ana.id, 6);
    copyTermStructure(terms[0].id, terms[1].id);
    const c2 = ch(getDoc(), terms[1].id, null)[0];
    expect(c2.name).toBe('Examen');
    expect(getDoc().grades[`${c2.id}|${ana.id}`]).toBeUndefined();
    setGrade(c2.id, ana.id, 9);
    expect(courseValue(getDoc(), nb, ana.id)).toBeCloseTo(7.5);
    updateTerm(terms[1].id, { weight: 2 });
    expect(courseValue(getDoc(), nb, ana.id)).toBeCloseTo(8);
  });
});

describe('rúbricas creadas con Claude', () => {
  it('petición sin datos de alumnos y respuesta pegada', async () => {
    const { buildRubricPrompt, parseRubricReply, claudeLink } = await import('./rubricAI');
    const p = buildRubricPrompt({ description: 'Speaking sobre el verbo to be', subject: 'Inglés', course: '3.º de Primaria', levels: 4 });
    expect(p).toContain('verbo to be');
    expect(p).toContain('Insuficiente, Suficiente, Bien, Excelente');
    expect(claudeLink(p)).toMatch(/^https:\/\/claude\.ai\/new\?q=/);
    const reply = `¡Claro! Aquí la tienes:

\`\`\`json
{
  "name": "Speaking: verb to be",
  "subject": "Inglés",
  "description": "Expresión oral (CE 2.1)",
  "levels": [{"label":"Insuficiente","score":1},{"label":"Suficiente","score":2},{"label":"Bien","score":3},{"label":"Excelente","score":4}],
  "criteria": [
    {"name":"Uso de am/is/are","weight":2,"descriptors":["No lo usa","Con muchos errores","Pocos errores","Siempre correcto"]},
    {"name":"Pronunciación","weight":1,"descriptors":["Cuesta entenderle","Con esfuerzo","Se entiende","Muy clara"],},
  ]
}
\`\`\`
Espero que te sirva.`;
    const r = parseRubricReply(reply);
    expect(r.name).toBe('Speaking: verb to be');
    expect(r.levels.map((l) => l.score)).toEqual([1, 2, 3, 4]);
    expect(r.criteria).toHaveLength(2);
    expect(r.criteria[0].weight).toBe(2);
    expect(r.criteria[1].descriptors[r.levels[3].id]).toBe('Muy clara');
    expect(() => parseRubricReply('Hola, no tengo rúbrica')).toThrow(/No encuentro/);
  });
});

describe('importar rúbricas de Excel', () => {
  it('cabecera con puntos, peso en % y título', async () => {
    const { rowsToRubric } = await import('./rubricImport');
    const r = rowsToRubric([
      ['Expresión escrita', null, null],
      [],
      ['Criterio', 'Peso', 'Insuficiente (1)', 'Suficiente (2)', 'Bien (3)', 'Excelente (4)'],
      ['Ortografía', '40 %', 'Muchas faltas', 'Bastantes', 'Pocas', 'Ninguna'],
      ['Presentación', 20, 'Sucio', 'Regular', 'Limpio', 'Muy cuidado'],
      ['', '', '', '', '', ''],
    ], 'Hoja1');
    expect(r.name).toBe('Expresión escrita');
    expect(r.levels.map((l) => `${l.label}:${l.score}`)).toEqual(['Insuficiente:1', 'Suficiente:2', 'Bien:3', 'Excelente:4']);
    expect(r.criteria.map((c) => c.weight)).toEqual([40, 20]);
    expect(r.criteria[0].descriptors[r.levels[3].id]).toBe('Ninguna');
  });

  it('niveles de mayor a menor sin puntos, y fila «Puntos»', async () => {
    const { rowsToRubric } = await import('./rubricImport');
    const a = rowsToRubric([
      ['Aspectos', 'Excelente', 'Bien', 'Mejorable'],
      ['Lectura', 'Fluida', 'Con pausas', 'Silabea'],
    ], 'Lectura');
    expect(a.name).toBe('Lectura');
    expect(a.levels.map((l) => l.label)).toEqual(['Mejorable', 'Bien', 'Excelente']);
    expect(a.criteria[0].descriptors[a.levels[0].id]).toBe('Silabea');
    const b = rowsToRubric([
      ['Criterio', 'A', 'B', 'C'],
      ['Puntos', 0, 5, 10],
      ['Orden', 'x', 'y', 'z'],
    ], 'Cuaderno');
    expect(b.levels.map((l) => l.score)).toEqual([0, 5, 10]);
    expect(b.criteria).toHaveLength(1);
  });

  it('avisa si no hay tabla', async () => {
    const { rowsToRubric } = await import('./rubricImport');
    expect(() => rowsToRubric([['Solo un título']], 'X')).toThrow(/no encuentro la tabla/);
  });
});

describe('columnas sobre puntos y NP', () => {
  it('interpreta lo que se escribe', async () => {
    const { parseGradeInput } = await import('./grading');
    expect(parseGradeInput('4', 8)).toEqual({ value: 4 });
    expect(parseGradeInput('4,5', 8)).toEqual({ value: 4.5 });
    expect(parseGradeInput('4/8', 8)).toEqual({ value: 4 });
    expect(parseGradeInput('4/8', 10)).toEqual({ value: 5 });
    expect(parseGradeInput('3/4', 8)).toEqual({ value: 6 });
    expect(parseGradeInput('50%', 8)).toEqual({ value: 4 });
    expect(parseGradeInput('np', 8)).toEqual({ value: 'NP' });
    expect(parseGradeInput('', 8)).toEqual({ value: null });
    expect('error' in parseGradeInput('9', 8)).toBe(true);
    expect('error' in parseGradeInput('5/4', 8)).toBe(true);
    expect('error' in parseGradeInput('abc', 8)).toBe(true);
  });

  it('4 de 8 es un 5; NP cuenta 0 y vacío no cuenta', () => {
    const { term, ana, luis } = setup();
    const ex = addNode(term.id, null, 'column', 'Examen 8 preguntas', { max: 8 });
    const f = addNode(term.id, null, 'column', 'Ficha');
    setGrade(ex, ana.id, 4);
    setGrade(f, ana.id, 7);
    expect(termValue(getDoc(), term.id, ana.id)).toBeCloseTo(6); // (5 + 7) / 2
    setGrade(ex, luis.id, 'NP');
    setGrade(f, luis.id, 8);
    expect(termValue(getDoc(), term.id, luis.id)).toBeCloseTo(4); // (0 + 8) / 2
    setGrade(ex, luis.id, null);
    expect(termValue(getDoc(), term.id, luis.id)).toBeCloseTo(8); // vacío no cuenta
  });
});
