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
    expect(suggestedPercent([50, 50])).toBe(10);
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
