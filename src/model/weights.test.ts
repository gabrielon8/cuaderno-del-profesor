import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade, setWeights, suggestedPercent } from './actions';
import { childrenOf, live, termValue } from './grading';
import { __reset, getDoc } from './store';

describe('porcentajes', () => {
  beforeEach(() => __reset());

  it('propone lo que falta hasta 100', () => {
    expect(suggestedPercent([])).toBe(100);
    expect(suggestedPercent([60])).toBe(40);
    expect(suggestedPercent([50, 50])).toBe(33);
    expect(suggestedPercent([1, 1])).toBe(1);
  });

  it('la nota final cuenta solo las carpetas marcadas, con su %', () => {
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Matemáticas', 0);
    const t = live(getDoc().terms).find((x) => x.notebookId === nb)!;
    for (const n of childrenOf(getDoc(), t.id, null)) setWeights({ [n.id]: 0 });
    const a = addNode(t.id, null, 'folder', 'Tema A', { weight: 1 });
    const b = addNode(t.id, null, 'folder', 'Tema B', { weight: 1 });
    const ca = addNode(t.id, a, 'column', 'Examen A', { weight: 1, max: 10 });
    const cb = addNode(t.id, b, 'column', 'Examen B', { weight: 1, max: 10 });
    addStudents(g, [{ firstName: 'Ana', lastName: 'Ruiz' }]);
    const s = live(getDoc().students)[0].id;
    setGrade(ca, s, 10); setGrade(cb, s, 5);
    expect(termValue(getDoc(), t.id, s)).toBe(7.5);
    setWeights({ [a]: 80, [b]: 20 });
    expect(termValue(getDoc(), t.id, s)).toBe(9);
    setWeights({ [a]: 0, [b]: 100 });
    expect(termValue(getDoc(), t.id, s)).toBe(5);
  });
});

describe('añadir tema y colores', () => {
  beforeEach(() => __reset());

  it('«+ Tema» copia la estructura del último tema y reparte la nota final', async () => {
    const { addNextTopic } = await import('./templates');
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Matemáticas', 2);
    const t = live(getDoc().terms).find((x) => x.notebookId === nb)!;
    const top0 = childrenOf(getDoc(), t.id, null);
    setWeights({ [top0[0].id]: 50, [top0[1].id]: 50 });
    const r = addNextTopic(t.id, 'Matemáticas')!;
    expect(r.name).toBe('Tema 3');
    const top = childrenOf(getDoc(), t.id, null);
    expect(top.map((n) => n.weight).reduce((a, b) => a + b, 0)).toBe(100);
    expect(top.map((n) => n.weight).sort()).toEqual([33, 33, 34]);
    expect(childrenOf(getDoc(), t.id, r.id).map((n) => n.name)).toEqual(childrenOf(getDoc(), t.id, top0[1].id).map((n) => n.name));
  });

  it('tramos de color', async () => {
    const { bandFor, normalizeBands, BAND_PRESETS } = await import('./colors');
    const tres = BAND_PRESETS[2].bands;
    expect(bandFor(tres, 4.99)?.label).toBe('Suspenso');
    expect(bandFor(tres, 5)?.label).toBe('De 5 a 8');
    expect(bandFor(tres, 7.99)?.label).toBe('De 5 a 8');
    expect(bandFor(tres, 8)?.label).toBe('De 8 a 10');
    expect(bandFor(tres, null)).toBeUndefined();
    expect(normalizeBands([{ from: 5, bg: 'a' }, { from: 2, bg: 'b' }, { from: 5, bg: 'c' }]).map((b) => b.from)).toEqual([0, 5]);
  });
});

describe('añadir con % dentro de una carpeta', () => {
  beforeEach(() => __reset());
  it('si pasa de 100, los demás se ajustan en proporción', async () => {
    const { fitSiblingsTo100 } = await import('./actions');
    const g = createGroup('3.º A');
    const nb = createNotebook(g, 'Inglés', 0);
    const t = live(getDoc().terms).find((x) => x.notebookId === nb)!;
    const cat = addNode(t.id, null, 'category', 'Nueva categoría', { weight: 100 });
    const a = addNode(t.id, cat, 'folder', 'A', { weight: suggestedPercent([]) });
    expect(getDoc().nodes[a].weight).toBe(100);
    expect(suggestedPercent([100])).toBe(50);
    const b = addNode(t.id, cat, 'folder', 'B', { weight: 50 });
    expect(fitSiblingsTo100(b)).toBe('A 50 %, B 50 %');
    const c = addNode(t.id, cat, 'column', 'C', { weight: 20 });
    fitSiblingsTo100(c);
    expect(childrenOf(getDoc(), t.id, cat).map((n) => n.weight)).toEqual([40, 40, 20]);
  });
});
