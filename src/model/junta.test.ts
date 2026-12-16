import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setComment, setGrade } from './actions';
import { live } from './grading';
import {
  blockMeans, calOf, draftValoracion, groupSheet, juntaRow, periodsOf, setGroupObs, setJuntaGrade, setJuntaObs, statsOf,
} from './junta';
import { __reset, getDoc, transact } from './store';

describe('junta de evaluación', () => {
  beforeEach(() => __reset());

  function setup() {
    const g = createGroup('3.º A');
    addStudents(g, [
      { firstName: 'Ana', lastName: 'López' }, { firstName: 'Luis', lastName: 'Pérez' },
      { firstName: 'Eva', lastName: 'Gil' }, { firstName: 'Teo', lastName: 'Sanz' },
    ]);
    const mat = createNotebook(g, 'Matemáticas');
    const len = createNotebook(g, 'Lengua');
    const d = getDoc();
    const [ana, luis, eva, teo] = live(d.students).sort((a, b) => a.order - b.order);
    const t1 = (nb: string) => live(getDoc().terms).find((t) => t.notebookId === nb && t.order === 0)!;
    const tema = addNode(t1(mat).id, null, 'folder', 'Tema 1');
    const ex = addNode(t1(mat).id, tema, 'category', 'Exámenes');
    const tr = addNode(t1(mat).id, tema, 'category', 'Trabajo');
    const e1 = addNode(t1(mat).id, ex, 'column', 'Examen');
    const w1 = addNode(t1(mat).id, tr, 'column', 'Ficha');
    const l1 = addNode(t1(len).id, null, 'column', 'Dictado');
    // Ana 9 · Luis 4,5→5 · Eva 3 (compensatoria) · Teo 7 con override 6
    for (const [s, a, b] of [[ana, 9, 9], [luis, 4, 5], [eva, 2, 4], [teo, 7, 7]] as const) { setGrade(e1, s.id, a); setGrade(w1, s.id, b); }
    for (const [s, v] of [[ana, 8], [luis, 3], [eva, 6], [teo, 5]] as const) setGrade(l1, s.id, v);
    setComment(e1, luis.id, 'No acabó el examen');
    transact('comp', (tx) => tx.patch('students', eva.id, { compensatoria: [mat] }));
    return { g, mat, len, ana, luis, eva, teo };
  }

  it('calificaciones', () => {
    expect([0, 4, 5, 6, 7, 8, 9, 10].map(calOf)).toEqual(['IN', 'IN', 'SU', 'BI', 'NT', 'NT', 'SB', 'SB']);
    expect(statsOf([4, 5, null, 9]).pass).toBe(2);
  });

  it('nota de junta: redondeo, compensatoria con un 4 y nota a mano', () => {
    const { mat, ana, luis, eva, teo } = setup();
    const doc = getDoc();
    const p = periodsOf(doc, doc.notebooks[mat].id)[0];
    expect(p.key).toBe('T1');
    const row = (s: typeof ana) => juntaRow(getDoc(), getDoc().notebooks[mat], p, getDoc().students[s.id]);
    expect(row(ana).junta).toBe(9);
    expect(row(luis).decimal).toBeCloseTo(4.5);
    expect(row(luis).junta).toBe(5);
    expect(row(luis).comments).toEqual(['Examen: No acabó el examen']);
    expect(row(eva).rounded).toBe(3);
    expect(row(eva).junta).toBe(4);
    expect(row(eva).comp).toBe(true);
    setJuntaGrade(mat, 'T1', teo.id, 6);
    expect(row(teo).junta).toBe(6);
    expect(row(teo).override).toBe(true);
    setJuntaObs(mat, 'T1', teo.id, 'Mejora');
    setJuntaGrade(mat, 'T1', teo.id, null);
    expect(row(teo).junta).toBe(7);
    expect(row(teo).obs).toBe('Mejora');
  });

  it('medias por bloque y borrador de valoración', () => {
    const { mat } = setup();
    const doc = getDoc();
    const p = periodsOf(doc, mat)[0];
    const blocks = blockMeans(doc, doc.notebooks[mat], p);
    expect(blocks.map((b) => b.label)).toEqual(['Tema 1', 'Tema 1 › Exámenes', 'Tema 1 › Trabajo']);
    expect(blocks[1].mean).toBeCloseTo(5.5);
    const txt = draftValoracion(doc, doc.notebooks[mat], p);
    expect(txt).toContain('aprueban 3 de 4');
    expect(txt).toContain('Punto fuerte: Tema 1 › Trabajo');
    expect(txt).toContain('Compensatoria (1');
  });

  it('hoja de notas del grupo', () => {
    const { g, ana, luis } = setup();
    setGroupObs(g, 'T1', luis.id, 'Hablar con la familia');
    const sh = groupSheet(getDoc(), g, 'T1');
    expect(sh.nbs.map((n) => n.subject)).toEqual(['Matemáticas', 'Lengua']);
    const r = (id: string) => sh.rows.find((x) => x.s.id === id)!;
    expect(r(ana.id).mean).toBeCloseTo(8.5);
    expect(r(luis.id).fails).toBe(1);
    expect(r(luis.id).obs).toBe('Hablar con la familia');
    expect(sh.bySubject[1].pass).toBe(3);
    expect(sh.byFails).toEqual([2, 2, 0, 0]);
  });
});
