import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { links, parseLift, recordOn, running, strength, sundaySummary, trainedDays, weekStreak } from './entreno';
import { fetchHealth, saveHealth } from './health';
import { saveWorkout } from './midia';
import { addDays } from './planner';
import { setWeight } from './rutinas';
import { __reset, getDoc } from './store';
import { addMark } from './vida';

const T = '2027-01-15'; // viernes
const run = (id: number, extra = {}) => ({ id: String(id), type: 'running', start: '18:00', min: 35, km: 5.2, ...extra });

describe('Mi día › Yo: entrenar', () => {
  beforeEach(() => __reset());
  it('récords de fuerza: más kilos o, con los mismos, más repeticiones; la primera vez no es récord', () => {
    expect(parseLift('72,5 kg x 8')).toEqual({ kg: 72.5, reps: 8 });
    expect(parseLift('nada')).toBeNull();
    setWeight('2027-01-04', 'Prensa', '100x8 · 100x7');
    expect(recordOn(getDoc(), '2027-01-04', 'Prensa')).toBeNull();
    setWeight('2027-01-08', 'Prensa', '100x8');
    expect(recordOn(getDoc(), '2027-01-08', 'Prensa')).toBeNull(); // igualar no cuenta
    setWeight('2027-01-11', 'Prensa', '90x12 · 100x9');
    expect(recordOn(getDoc(), '2027-01-11', 'Prensa')).toEqual({ kg: 100, reps: 9 });
    expect(strength(getDoc())[0]).toMatchObject({ name: 'Prensa', record: '2027-01-11', best: { kg: 100, reps: 9 } });
  });
  it('récords corriendo: junta las marcas apuntadas y lo que mide el reloj', () => {
    addMark('2027-01-02', 1800);
    saveHealth([{ date: '2027-01-09', acts: [run(1, { k5: 1750, k1: 320 })] }, { date: '2027-01-10', acts: [run(2, { km: 8.1, k1: 330 })] }], T);
    expect(running(getDoc())).toMatchObject({ best5: { secs: 1750 }, best1: { secs: 320 }, longest: { km: 8.1 }, k5: [{ secs: 1800 }, { secs: 1750 }] });
  });
  it('racha de semanas con dos días: la semana en curso no la rompe', () => {
    for (const d of ['2026-12-28', '2026-12-30', '2027-01-04', '2027-01-06', '2027-01-13']) saveWorkout({ date: d, sport: 'gym', done: true });
    saveWorkout({ date: '2027-01-14', sport: 'descanso', done: true });
    expect(trainedDays(getDoc()).size).toBe(5);
    expect(weekStreak(getDoc(), T)).toEqual({ now: 2, best: 2 });
    saveWorkout({ date: '2027-01-14', sport: 'carrera', done: true });
    expect(weekStreak(getDoc(), T).now).toBe(3);
    expect(weekStreak(getDoc(), '2027-01-26').now).toBe(0);
  });
  it('qué te sienta bien: solo si hay días de sobra y la diferencia es clara', () => {
    const days = (n: number, plus: number) => Array.from({ length: n }, (_, i) => ({ date: addDays(T, -i), sleep: 400 + (i % 5) * 6 + (i % 2 ? plus : 0), acts: i % 2 ? [] : [run(i)] }));
    saveHealth(days(10, 40), T); // entrena los días pares: duerme más la noche siguiente (impares)
    expect(links(getDoc(), T).found).toEqual([]);
    saveHealth(days(40, 40), T);
    const l = links(getDoc(), T).found.find((x) => x.id === 'entreno-sueno')!;
    expect(l).toMatchObject({ good: true });
    __reset(); saveHealth(days(40, 0), T);
    expect(links(getDoc(), T).found).toEqual([]);
  });
  it('resumen: sale el domingo y el lunes, con el plan de la semana que viene', () => {
    setWeight('2027-01-04', 'Prensa', '100x8'); setWeight('2027-01-13', 'Prensa', '105x8');
    saveWorkout({ date: '2027-01-13', sport: 'gym', done: true }); saveWorkout({ date: '2027-01-19', sport: 'series' });
    expect(sundaySummary(getDoc(), T)).toBeNull();
    const s = sundaySummary(getDoc(), '2027-01-17')!;
    expect(s).toMatchObject({ from: '2027-01-11', done: 1, planned: true });
    expect(s.best).toContain('🏆 Récord en Prensa: 105 kg × 8');
    expect(sundaySummary(getDoc(), '2027-01-18')!.from).toBe('2027-01-11');
  });
  it('la primera vez pide un año de entrenos y 8 semanas de lo demás', async () => {
    const urls: string[] = [];
    await fetchHealth(async ({ url }) => { urls.push(url); return { status: 200, data: '[]' }; }, 't', addDays(T, -55), T, addDays(T, -364));
    expect(urls.filter((u) => u.includes('activitylist'))).toHaveLength(5);
    expect(urls.filter((u) => u.includes('sleep-service'))).toHaveLength(2);
  });
});
