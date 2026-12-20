import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade } from './actions';
import { live } from './grading';
import {
  addMeasure, clusterItems, compose, DEFAULT_TPLS, factsOf, fill, noteOf, patchReport, periodRange, reviewMeasure, saveTemplates,
  suggestProfiles, templatesOf,
} from './informe';
import { setGroupObs } from './junta';
import { __reset, getDoc, transact } from './store';

describe('informe por alumno', () => {
  beforeEach(() => __reset());

  function setup() {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }, { firstName: 'Luis', lastName: 'Pérez' }]);
    const mat = createNotebook(g, 'Matemáticas');
    const len = createNotebook(g, 'Lengua');
    const [ana, luis] = live(getDoc().students).sort((a, b) => a.order - b.order);
    const term = (nb: string, i: number) => live(getDoc().terms).find((t) => t.notebookId === nb && t.order === i)!.id;
    const m1 = addNode(term(mat, 0), null, 'column', 'Examen 1');
    const m2 = addNode(term(mat, 1), null, 'column', 'Examen 2');
    const l1 = addNode(term(len, 0), null, 'column', 'Dictado');
    const l2 = addNode(term(len, 1), null, 'column', 'Dictado 2');
    setGrade(m1, ana.id, 9); setGrade(m2, ana.id, 9); setGrade(l1, ana.id, 8); setGrade(l2, ana.id, 7);
    setGrade(m1, luis.id, 6); setGrade(m2, luis.id, 3); setGrade(l1, luis.id, 6); setGrade(l2, luis.id, 5.2);
    transact('anot', (tx) => {
      tx.put('annotations', { id: 'a1', studentId: luis.id, date: '2027-01-20', kind: 'mejora', notebookId: mat, text: 'Examen 2: divisiones con resto' } as any);
      tx.put('annotations', { id: 'a2', studentId: luis.id, date: '2027-02-15', kind: 'mejora', notebookId: mat, text: 'Control: se lía con las divisiones, la presentación' } as any);
      tx.put('annotations', { id: 'a3', studentId: luis.id, date: '2027-02-16', kind: 'fuerte', notebookId: len, text: 'Dictado 2: lectura en voz alta' } as any);
      for (const [i, d] of ['2027-01-11', '2027-01-12', '2027-02-03'].entries()) tx.put('attendance', { id: `x${i}`, groupId: g, studentId: luis.id, date: d, status: 'F' } as any);
    });
    return { g, mat, len, ana, luis };
  }

  it('agrupa los fallos que se repiten', () => {
    const c = clusterItems([
      { text: 'divisiones con resto', source: 'a', kind: 'mejora', subject: 'Mat' },
      { text: 'se lía con las divisiones', source: 'b', kind: 'mejora', subject: 'Mat' },
      { text: 'la presentación', source: 'b', kind: 'mejora', subject: 'Mat' },
      { text: 'b y d', source: 'c', kind: 'mejora', subject: 'Len' },
    ]);
    expect(c[0].times).toBe(2);
    expect(c[0].all).toHaveLength(2);
    expect(c.filter((x) => x.times === 1)).toHaveLength(1); // «b y d» no tiene palabras con contenido
  });

  it('fechas de cada trimestre', () => {
    expect(periodRange('T2', '2027-02-10')).toEqual({ from: '2027-01-01', to: '2027-03-31' });
    expect(periodRange('T1', '2026-10-01').from).toBe('2026-09-01');
  });

  it('datos, perfiles sugeridos y texto', () => {
    const { g, ana, luis } = setup();
    const f = factsOf(getDoc(), g, 'T2', luis.id, '2027-03-20');
    expect(f.fails).toEqual(['Matemáticas']);
    expect(f.down).toEqual(['Matemáticas']);
    expect(f.difficulties[0].text).toMatch(/divisiones/);
    expect(f.F).toBe(3);
    expect(suggestProfiles(f)).toEqual(['suspende', 'absentismo']);
    expect(suggestProfiles(factsOf(getDoc(), g, 'T2', ana.id, '2027-03-20'))).toEqual(['bien']);

    const { junta, family } = compose(getDoc(), f, ['suspende', 'absentismo'], [{ id: 'm', text: 'refuerzo de divisiones', who: 'Tutor' }]);
    expect(junta).toContain('No supera Matemáticas.');
    expect(junta).toContain('refuerzo de divisiones (Tutor)');
    expect(junta).toContain('3 faltas sin justificar');
    expect(junta).not.toContain('{');
    expect(family).toContain('Luis');
    expect(family).not.toMatch(/\d+,\d/); // sin notas
  });

  it('fill quita las líneas con marcadores vacíos', () => {
    expect(fill('A {x}.\nB {y}.\nC', { x: '1', y: '' })).toBe('A 1.\nC');
  });

  it('guarda informe y medidas; borrar la observación de la hoja no borra el informe', () => {
    const { g, luis } = setup();
    patchReport(g, 'T1', luis.id, { profiles: ['suspende'], report: 'Texto' });
    addMeasure(g, 'T1', luis.id, { text: 'Refuerzo', who: 'PT' }, getDoc());
    setGroupObs(g, 'T1', luis.id, 'Obs');
    setGroupObs(g, 'T1', luis.id, '');
    const n = noteOf(getDoc(), g, 'T1', luis.id)!;
    expect(n.report).toBe('Texto');
    expect(n.measures![0].who).toBe('PT');
    reviewMeasure(getDoc(), g, 'T1', luis.id, n.measures![0].id, 'si');
    const f = factsOf(getDoc(), g, 'T2', luis.id, '2027-03-20');
    expect(f.prevMeasures[0].result).toBe('si');
    expect(compose(getDoc(), f, ['suspende']).junta).toContain('Refuerzo → ha funcionado');
  });

  it('plantillas editables', () => {
    const t = templatesOf(getDoc());
    expect(t).toHaveLength(DEFAULT_TPLS.length);
    saveTemplates([...t.map((x) => (x.id === 'bien' ? { ...x, family: 'Muy bien, {nombre}.' } : x)), { id: 'mia', icon: '📘', name: 'Lectura', when: '', junta: 'Lee {libre}', family: '' }]);
    const t2 = templatesOf(getDoc());
    expect(t2.find((x) => x.id === 'bien')!.family).toBe('Muy bien, {nombre}.');
    expect(t2.at(-1)!.id).toBe('mia');
    expect(getDoc().settings.informes.reportTpls).toHaveLength(2);
  });
});
