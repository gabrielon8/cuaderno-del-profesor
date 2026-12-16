import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addStudents, createGroup, setAttendance } from './actions';
import { __reset, getDoc } from './store';
import {
  absentOn, cleanSeating, fillSeats, makeTeams, pickRandom, placeStudent, saveSeating, seatingOf, studentsIn, toggleGap, unseated,
} from './seating';

function seq(...v: number[]) { let i = 0; return () => v[i++ % v.length]; }

describe('plano de clase y azar', () => {
  beforeEach(() => __reset());
  const setup = () => {
    const g = createGroup('3.º A');
    addStudents(g, ['Ana', 'Bea', 'Carlos', 'Dani', 'Eva'].map((f) => ({ firstName: f, lastName: 'X' })));
    return g;
  };

  it('coloca, intercambia, huecos y limpia', () => {
    const g = setup();
    const [a, b, c] = studentsIn(getDoc(), g);
    let s = { ...seatingOf(getDoc(), g), rows: 2, cols: 3 };
    s = toggleGap(s, '0,1');
    s = fillSeats(getDoc(), g, s, 'list');
    expect(s.seats).toMatchObject({ '0,0': a.id, '0,2': b.id, '1,0': c.id });
    expect(s.seats['0,1']).toBeUndefined();
    s = placeStudent(s, a.id, '1,0'); // intercambio con Carlos
    expect(s.seats['1,0']).toBe(a.id);
    expect(s.seats['0,0']).toBe(c.id);
    saveSeating(g, s);
    expect(getDoc().groups[g].seating?.seats['1,0']).toBe(a.id);
    expect(unseated(getDoc(), g, s)).toHaveLength(0);
    const small = cleanSeating(getDoc(), g, { ...s, rows: 1 });
    expect(Object.keys(small.seats)).toEqual(['0,2', '0,0']);
    expect(unseated(getDoc(), g, small).map((x) => x.firstName).sort()).toEqual(['Ana', 'Dani', 'Eva']);
  });

  it('azar sin repetir y sin ausentes', () => {
    const g = setup();
    const list = studentsIn(getDoc(), g);
    setAttendance(g, '2026-12-16', list[4].id, 'F');
    const skip = absentOn(getDoc(), g, '2026-12-16');
    expect(skip).toEqual([list[4].id]);
    let done: string[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const r = pickRandom(list, done, skip);
      expect(r.newRound).toBe(false);
      seen.add(r.student!.id); done = r.done;
    }
    expect(seen.size).toBe(4);
    expect(seen.has(list[4].id)).toBe(false);
    expect(pickRandom(list, done, skip).newRound).toBe(true);
  });

  it('equipos equilibrados', () => {
    const t = makeTeams([1, 2, 3, 4, 5, 6, 7], 3, seq(0.1, 0.5, 0.9));
    expect(t.map((x) => x.length).sort()).toEqual([3, 4]);
    expect(t.flat().sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
