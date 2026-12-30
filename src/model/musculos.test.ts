import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fromActivities, saveHealth } from './health';
import { saveWorkout, workoutsOn } from './midia';
import { exSetText, muscleLevel, muscleMap, musclesOf } from './musculos';
import { addDays } from './planner';
import { parseExercises, saveRoutine } from './rutinas';
import { __reset, getDoc } from './store';

const T = '2027-01-15';
describe('músculos trabajados', () => {
  beforeEach(() => __reset());
  it('sabe qué trabaja cada ejercicio', () => {
    const main = (s: string) => musclesOf(s)?.[0].join(' ');
    const ok: Record<string, string> = {
      'Peso muerto piernas rígidas': 'isquios gluteo', 'Jalón neutro': 'espalda', 'Remo en T': 'espalda', 'Press de hombros en máquina': 'hombro', 'Extensión de cuádriceps': 'cuadriceps',
      'Curl bíceps Scott en máquina': 'biceps', 'Extensión de tríceps overhead en polea alta con cuerda': 'triceps', 'Gemelo de pie en máquina': 'gemelo', 'Crunch abdominal en polea': 'abdomen',
      'Press de pecho en máquina': 'pecho', 'Press pectoral en máquina - back off set': 'pecho', Contractora: 'pecho', Prensa: 'cuadriceps', 'Curl de isquios sentado': 'isquios', 'Curl bayesian': 'biceps',
      'Elevaciones laterales en polea': 'hombro', 'Hack squat - top set': 'cuadriceps', 'Press inclinado en multipower': 'pecho', 'Remo neutro en máquina unilateral': 'espalda', 'Hip thrust': 'gluteo',
      'Face pull': 'hombro', 'Press militar': 'hombro', 'Elevación de piernas colgado': 'abdomen', 'Press francés': 'triceps', Plancha: 'abdomen', 'Sentadilla búlgara': 'cuadriceps', Dominadas: 'espalda',
    };
    for (const [k, v] of Object.entries(ok)) expect([k, main(k)]).toEqual([k, v]);
    expect(musclesOf('Algo raro')).toBeUndefined();
  });
  it('cuenta la rutina hecha y no la mezcla con lo que dice el reloj', () => {
    saveRoutine('Full body A', parseExercises('Prensa 3x8\nRemo 4x10\nCosa rara 2x5'));
    saveWorkout({ date: T, sport: 'gym', title: 'Full body A' });
    expect(muscleMap(getDoc(), T).gym).toBe(0); // aún sin hacer
    saveWorkout({ ...workoutsOn(getDoc(), T)[0], done: true });
    const parts = fromActivities([{ activityId: 1, startTimeLocal: `${T} 18:00:00`, activityType: { typeKey: 'strength_training' }, duration: 3600, summarizedExerciseSets: [{ category: 'BENCH_PRESS', sets: 3, reps: 24, maxWeight: 62500 }] }]);
    expect(exSetText(parts[0].acts![0].sets![0])).toBe('Press de banca 3×8 · 62,5 kg');
    saveHealth(parts, T);
    const m = muscleMap(getDoc(), T);
    expect([m.by.cuadriceps.sets, m.by.gluteo.sets, m.by.espalda.sets, m.by.biceps.sets, m.by.pecho.sets]).toEqual([3, 1.5, 4, 2, 0]);
    expect(m.unknown).toEqual(['Cosa rara']);
    expect(muscleLevel(m.by.pecho)).toBe(0);
  });
  it('sin rutina usa el reloj, y el cardio va aparte', () => {
    const act = (id: number, d: string, typeKey: string, sets?: any) => ({ activityId: id, startTimeLocal: `${d} 18:00:00`, activityType: { typeKey }, duration: 3000, summarizedExerciseSets: sets });
    saveHealth(fromActivities([act(1, T, 'strength_training', [{ category: 'BENCH_PRESS', sets: 6 }, { category: 'UNKNOWN', sets: 2 }]), act(2, addDays(T, -1), 'running'), act(3, addDays(T, -2), 'strength_training'), act(4, addDays(T, -12), 'strength_training', [{ category: 'ROW', sets: 3 }])]), T);
    const m = muscleMap(getDoc(), T);
    expect(m).toMatchObject({ gym: 2, noDetail: 1, unknown: [] });
    expect([muscleLevel(m.by.pecho), muscleLevel(m.by.triceps), muscleLevel(m.by.gemelo), muscleLevel(m.by.espalda)]).toEqual([3, 2, 1, 0]);
    expect(m.by.gemelo.cardio).toEqual(['Carrera']);
    expect(muscleMap(getDoc(), addDays(T, 9)).forgotten).toBe('Llevas 9 días sin gym');
  });
});
