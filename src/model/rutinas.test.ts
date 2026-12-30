import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { similar } from './ejercicios';
import { exercisesOn, exercisesText, lastWeight, parseExercises, progress, routineFor, routines, saveRoutine, setSet, setsOn, setWeight, swapExercise } from './rutinas';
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

describe('cambiar ejercicios y progreso', () => {
  beforeEach(() => __reset());
  it('cambia solo un día o para siempre y saca los kilos', () => {
    saveRoutine('Full body A', parseExercises('Hack squat - top set 1x5-7 RIR2\nJalón neutro 3x8-10'));
    const r = routines(getDoc())[0];
    expect(similar('Hack squat - top set')).toContain('Prensa - top set');
    expect(similar('Curl de isquios sentado')).toContain('Curl femoral tumbado');
    expect(similar('Curl bayesian')).toContain('Curl martillo');
    expect(similar('Press inclinado en multipower')).toContain('Press inclinado con mancuernas');
    swapExercise(r, 'Jalón neutro', 'Dominadas', '2026-12-22', false);
    expect(exercisesOn(getDoc(), r, '2026-12-22')[1].n).toBe('Dominadas');
    expect(exercisesOn(getDoc(), r, '2026-12-23')[1].n).toBe('Jalón neutro');
    swapExercise(r, 'Jalón neutro', 'Dominadas', '2026-12-22', true);
    expect(routines(getDoc())[0].ex[1].n).toBe('Dominadas');
    setWeight('2026-12-15', 'Dominadas', '47,5 x 8'); setWeight('2026-12-22', 'Dominadas', '50 x 7');
    expect(progress(getDoc(), 'Dominadas').map((p) => p.kg)).toEqual([47.5, 50]);
  });
});

describe('series', () => {
  beforeEach(() => __reset());
  it('guarda cada serie en su hueco y el progreso usa la más pesada', () => {
    setSet('2026-12-22', 'Prensa', 0, '100 x 8'); setSet('2026-12-22', 'Prensa', 2, '110 x 6');
    expect(setsOn(getDoc(), '2026-12-22', 'Prensa')).toEqual(['100 x 8', '', '110 x 6']);
    expect(progress(getDoc(), 'Prensa')[0].kg).toBe(110);
    setSet('2026-12-22', 'Prensa', 2, '');
    expect(setsOn(getDoc(), '2026-12-22', 'Prensa')).toEqual(['100 x 8']);
  });
});
