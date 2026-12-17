import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addNode, addStudents, createGroup, createNotebook, setGrade, updateNode, updateNotebook } from './actions';
import { live, nodeValue, roundLabel, roundTo, shownValue, termValue } from './grading';
import { __reset, getDoc } from './store';

describe('redondeo por columna o carpeta', () => {
  beforeEach(() => __reset());
  it('pasos y sentidos', () => {
    expect(roundTo(6.3, { step: 0.5, mode: 'up' })).toBe(6.5);
    expect(roundTo(6.5, { step: 0.5, mode: 'up' })).toBe(6.5);
    expect(roundTo(6.74, { step: 0.5, mode: 'nearest' })).toBe(6.5);
    expect(roundTo(6.75, { step: 0.5, mode: 'nearest' })).toBe(7);
    expect(roundTo(6.9, { step: 1, mode: 'down' })).toBe(6);
    expect(roundTo(4.45, { step: 0.1, mode: 'nearest' })).toBe(4.5);
    expect(roundTo(null, { step: 1, mode: 'up' })).toBeNull();
    expect(Object.is(roundTo(0, { step: 0.5, mode: 'up' }), 0)).toBe(true);
    expect(roundLabel({ step: 0.5, mode: 'up' })).toBe('↑0,5');
  });
  it('solo se ve, o también cuenta en la media', () => {
    const g = createGroup('3.º A');
    addStudents(g, [{ firstName: 'Ana', lastName: 'López' }]);
    const nb = createNotebook(g, 'Matemáticas');
    const s = live(getDoc().students)[0];
    const t = live(getDoc().terms).find((x) => x.notebookId === nb && x.order === 0)!;
    const cat = addNode(t.id, null, 'category', 'Exámenes');
    const otra = addNode(t.id, null, 'category', 'Trabajo');
    setGrade(addNode(t.id, cat, 'column', 'E1'), s.id, 6.2);
    setGrade(addNode(t.id, otra, 'column', 'T1'), s.id, 8);
    updateNode(cat, { round: { step: 0.5, mode: 'up' } });
    const catNode = getDoc().nodes[cat];
    expect(shownValue(getDoc(), catNode, s.id)).toBe(6.5);
    expect(nodeValue(getDoc(), catNode, s.id)).toBe(6.2);
    expect(termValue(getDoc(), t.id, s.id)).toBeCloseTo(7.1);
    updateNode(cat, { round: { step: 0.5, mode: 'up', useInCalc: true } });
    expect(termValue(getDoc(), t.id, s.id)).toBeCloseTo(7.25);
    updateNotebook(nb, { color: '#fde2e2', gradeColors: false });
    expect(getDoc().notebooks[nb]).toMatchObject({ color: '#fde2e2', gradeColors: false });
  });
});
