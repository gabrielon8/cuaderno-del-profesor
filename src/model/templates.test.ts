import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade, updateNode } from './actions';
import { childrenOf, live } from './grading';
import { __reset, getDoc } from './store';
import {
  applyTemplate, builtinTopic, countNodes, fixWeights, nextTopicNumber, saveTemplate, scaleTo100, templateFromFolder,
  templateFromTerm, templatesFor, termHasGrades, weightIssues,
} from './templates';

const termsOf = (nb: string) => live(getDoc().terms).filter((t) => t.notebookId === nb).sort((a, b) => a.order - b.order);
const names = (termId: string, parent: string | null = null) => childrenOf(getDoc(), termId, parent).map((n) => n.name);

describe('plantillas y pesos', () => {
  beforeEach(() => __reset());

  it('cuaderno nuevo con pesos que suman 100 y sin avisos', () => {
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Matemáticas', 2);
    const [t1] = termsOf(nb);
    expect(names(t1.id)).toEqual(['Tema 1', 'Tema 2']);
    const tema1 = childrenOf(getDoc(), t1.id, null)[0];
    expect(childrenOf(getDoc(), t1.id, tema1.id).map((n) => [n.name, n.weight])).toEqual([['Trabajo', 10], ['Exámenes', 50], ['Cálculo mental', 10], ['Participación', 30]]);
    expect(weightIssues(getDoc(), t1.id)).toEqual([]);
  });

  it('copia limpia: sin notas y sin carpetas vacías; se aplica numerada', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }]);
    const nb = createNotebook(g, 'Lengua', 1);
    const [t1, t2] = termsOf(nb);
    const tema = childrenOf(getDoc(), t1.id, null)[0];
    const [, exams] = childrenOf(getDoc(), t1.id, tema.id);
    const col = addNode(t1.id, exams.id, 'column', 'Examen unidad 1');
    updateNode(col, { max: 8 });
    addNode(t1.id, tema.id, 'folder', 'Basura');
    setGrade(col, live(getDoc().students)[0].id, 6);

    const full = templateFromFolder(getDoc(), tema.id);
    expect(countNodes(full)).toEqual({ folders: 2, categories: 4, columns: 1 });
    const clean = templateFromFolder(getDoc(), tema.id, { clean: true });
    expect(countNodes(clean)).toEqual({ folders: 1, categories: 1, columns: 1 });
    const struct = templateFromFolder(getDoc(), tema.id, { columns: false });
    expect(countNodes(struct)).toEqual({ folders: 2, categories: 4, columns: 0 });

    const id = saveTemplate({ name: 'Tema de Lengua', scope: 'topic', subject: 'Lengua', nodes: templateFromFolder(getDoc(), tema.id, { clean: true }) });
    expect(templatesFor(getDoc(), 'Lengua')[0].id).toBe(id);
    expect(nextTopicNumber(getDoc(), t1.id)).toBe(2);
    applyTemplate(getDoc().templates[id], t1.id, { count: 2 });
    expect(names(t1.id)).toEqual(['Tema 1', 'Tema 2', 'Tema 3']);
    const tema3 = childrenOf(getDoc(), t1.id, null)[2];
    const ex3 = childrenOf(getDoc(), t1.id, tema3.id)[0];
    const c3 = childrenOf(getDoc(), t1.id, ex3.id)[0];
    expect([ex3.name, c3.name, c3.max]).toEqual(['Exámenes', 'Examen unidad 1', 8]);
    expect(live(getDoc().grades).filter((x) => x.columnId === c3.id)).toHaveLength(0);

    // Pestaña entera, sustituyendo lo que hay en el 2.º trimestre.
    expect(termHasGrades(getDoc(), t1.id)).toBe(1);
    applyTemplate({ name: 'T1', scope: 'term', nodes: templateFromTerm(getDoc(), t1.id, { clean: true }) }, t2.id, { replace: true });
    expect(names(t2.id)).toEqual(['Tema 1', 'Tema 2', 'Tema 3']);
    expect(builtinTopic('Sociales').nodes[0].children!.map((c) => c.weight)).toEqual([70, 30]);
  });

  it('avisa y arregla los pesos que suman 90', () => {
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Inglés', 1);
    const [t1] = termsOf(nb);
    const tema = childrenOf(getDoc(), t1.id, null)[0];
    const part = childrenOf(getDoc(), t1.id, tema.id)[3];
    updateNode(part.id, { weight: 20 });
    const issues = weightIssues(getDoc(), t1.id);
    expect(issues.map((i) => [i.label, i.sum])).toEqual([['Tema 1', 90]]);
    fixWeights(issues[0]);
    expect(childrenOf(getDoc(), t1.id, tema.id).map((n) => n.weight).reduce((a, b) => a + b)).toBe(100);
    expect(weightIssues(getDoc(), t1.id)).toEqual([]);
    expect(scaleTo100([10, 50, 10, 20])).toEqual([11, 56, 11, 22]);
    expect(scaleTo100([1, 1, 1])).toEqual([34, 33, 33]);
  });
});
