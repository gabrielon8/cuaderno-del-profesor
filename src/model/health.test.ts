import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { fetchHealth, garminToken, healthDays, reading, saveHealth, weekOf, windows, type Http } from './health';
import { saveWorkout, workoutsOn } from './midia';
import { addDays } from './planner';
import { __reset, getDoc } from './store';

const T = '2027-01-15'; // viernes
const act = (id: number, date: string, typeKey: string, extra = {}) => ({ activityId: id, activityName: 'x', startTimeLocal: `${date} 18:05:00`, activityType: { typeKey }, duration: 1860, distance: 4210, averageHR: 150, ...extra });
const urls: string[] = [];
const server = (acts: any[]): Http => async ({ url, headers }) => {
  urls.push(url);
  if (headers.Authorization !== 'Bearer tok') return { status: 401, data: '' };
  if (url.includes('dailysummaries')) return { status: 200, data: JSON.stringify({ data: [{ calendarDate: T, movement: { steps: { value: 5000, goal: 9000 } }, heartRate: { restingValue: 52 }, bodyBattery: { latestValue: 60, maxValue: 88 }, stress: { avgLevel: -1 }, intensityMinutes: { moderate: 10, vigorous: 5 } }] }) };
  if (url.includes('dailySleep')) return { status: 200, data: JSON.stringify([{ calendarDate: T, sleepTimeSeconds: 27000, deepSleepSeconds: 3600, sleepScores: { overall: { value: 82 } }, sleepStartTimestampLocal: '2027-01-14T23:10:00.0', sleepEndTimestampLocal: 1800000000000, sleepNeed: { actual: 480 } }]) };
  if (url.includes('/hrv/')) return { status: 500, data: '' };
  return { status: 200, data: JSON.stringify(acts) };
};

describe('Mi día › Yo (Garmin)', () => {
  beforeEach(() => { __reset(); urls.length = 0; });
  it('cambia la clave por un permiso y explica si no vale', async () => {
    const jwt = `a.${btoa(JSON.stringify({ exp: 1900000000 }))}.b`;
    expect(await garminToken(async () => ({ status: 200, data: jwt }), ' k ')).toEqual({ token: jwt, until: 1900000000000 });
    await expect(garminToken(async () => ({ status: 401, data: '' }), 'k')).rejects.toMatchObject({ badKey: true });
    await expect(garminToken(async () => ({ status: 403, data: '<html>' }), 'k')).rejects.toMatchObject({ badKey: false });
  });
  it('parte los días, lee cada cosa y sigue si falla una', async () => {
    expect(windows('2027-01-01', '2027-02-05')).toEqual([['2027-01-01', '2027-01-28'], ['2027-01-29', '2027-02-05']]);
    const r = await fetchHealth(server([act(1, T, 'running')]), 'tok', addDays(T, -3), T);
    expect(r.failed).toEqual(['la VFC']);
    saveHealth(r.parts, T);
    const d = healthDays(getDoc())[0];
    expect(d).toMatchObject({ steps: 5000, stepGoal: 9000, rhr: 52, bb: 60, bbHigh: 88, intense: 20, sleep: 450, deep: 60, score: 82, bed: '23:10', need: 480 });
    expect(d.stress).toBeUndefined();
    expect(d.acts![0]).toMatchObject({ km: 4.21, min: 31, start: '18:05' });
    expect(saveHealth(r.parts, T).days).toBe(0); // si no cambia nada, no escribe
  });
  it('marca el entreno que tocaba, rellena el abierto y no repite', async () => {
    saveWorkout({ date: T, sport: 'series', title: '5 × 1 km' });
    saveWorkout({ date: addDays(T, -1), sport: 'abierto' });
    saveWorkout({ date: addDays(T, -2), sport: 'gym', done: true });
    const acts = [act(1, T, 'running'), act(2, addDays(T, -1), 'hiking'), act(3, addDays(T, -2), 'strength_training'), act(4, addDays(T, -3), 'walking'), act(5, addDays(T, -4), 'cycling'), act(6, addDays(T, -20), 'cycling')];
    const { parts } = await fetchHealth(server(acts), 'tok', addDays(T, -20), T);
    expect(saveHealth(parts, T).trained).toBe(3);
    const on = (n: number) => workoutsOn(getDoc(), addDays(T, -n)).map((w) => [w.sport, w.title, !!w.done]);
    expect(on(0)).toEqual([['series', '5 × 1 km', true]]);
    expect(on(1)).toEqual([['otro', 'Senderismo 4,2 km · 31 min', true]]);
    expect(on(2)).toHaveLength(1);
    expect(on(3)).toEqual([]);
    expect(on(4)).toEqual([['bici', '4,2 km · 31 min', true]]);
    expect(on(20)).toEqual([]);
    const w = workoutsOn(getDoc(), T)[0]; saveWorkout({ ...w, done: false }); // si lo desmarca, se respeta
    expect(saveHealth(parts, T).trained).toBe(0);
    expect(weekOf(getDoc(), '2027-01-11')).toMatchObject({ count: 4, run: 4.21 });
  });
  it('dice cómo está con reglas sencillas', () => {
    const parts = Array.from({ length: 10 }, (_, i) => ({ date: addDays(T, i - 10), rhr: 52 }));
    saveHealth([...parts, { date: T, rhr: 58, sleep: 300, hrv: 45, hrvLow: 40, hrvHigh: 55 }], T);
    expect(reading(getDoc(), T)).toMatchObject({ level: 'suave' });
    saveHealth([{ date: T, rhr: 52, sleep: 470 }], T);
    expect(reading(getDoc(), T).level).toBe('bien');
    expect(reading(getDoc(), addDays(T, 1)).level).toBe('sin');
    saveHealth([{ date: T, acts: [{ id: '9', type: 'running', start: '18:00', min: 64, km: 8 }] }], T);
    expect(reading(getDoc(), T)).toMatchObject({ title: '¡Entreno hecho!', text: 'Carrera 8 km · 1 h 04. Buen trabajo.' });
  });
});
