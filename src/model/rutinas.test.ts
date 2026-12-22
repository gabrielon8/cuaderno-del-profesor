import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exercisesText, lastWeight, parseExercises, routineFor, saveRoutine, setWeight } from './rutinas';
import { __reset, getDoc } from './store';

describe('rutinas', () => {
  beforeEach(() => __reset());
  it('lee las líneas, distingue A de A2 y recuerda el último peso', () => {
    const ex = parseExercises('Jalón neutro 2x6-8 RIR1\nCurl bayesian 3x8-10');
    expect(ex).toEqual([{ n: 'Jalón neutro', series: 2, reps: '6-8', rir: 1 }, { n: 'Curl bayesian', series: 3, reps: '8-10' }]);
    expect(parseExercises(exercisesText(ex))).toEqual(ex);
    saveRoutine('Full body A', ex);
    saveRoutine('Full body A2', ex.slice(0, 1));
    expect(routineFor(getDoc(), { sport: 'gym', title: 'Full body A2' })?.name).toBe('Full body A2');
    expect(routineFor(getDoc(), { sport: 'gym', title: 'Full body A' })?.name).toBe('Full body A');
    expect(routineFor(getDoc(), { sport: 'gym', title: 'Full body B' })).toBeUndefined();
    setWeight('2026-12-15', 'Jalón neutro', '50 kg x 8');
    expect(lastWeight(getDoc(), 'Jalón neutro', '2026-12-22')?.text).toBe('50 kg x 8');
    expect(lastWeight(getDoc(), 'Jalón neutro', '2026-12-15')).toBeUndefined();
  });
});
