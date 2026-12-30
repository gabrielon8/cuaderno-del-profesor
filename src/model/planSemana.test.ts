import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveHealth } from './health';
import { saveWorkout, workoutsOn } from './midia';
import { localAlerts } from './phoneAlerts';
import { acceptPlan, DEFAULT_PREFS, nextWeight, planTarget, proposeWeek, savePlanPrefs } from './planSemana';
import { addDays, weekday } from './planner';
import { parseExercises, saveRoutine, setWeight } from './rutinas';
import { __reset, getDoc, undo } from './store';
import { addMark } from './vida';

const SUN = '2027-01-17', NEXT = '2027-01-18';
const plan = (p = {}) => proposeWeek(getDoc(), NEXT, SUN, { ...DEFAULT_PREFS, ...p });

describe('Proponer mi semana', () => {
  beforeEach(() => { __reset(); for (const n of ['Full body A', 'Full body A2', 'Full body B']) saveRoutine(n, parseExercises('Prensa 2x6-8 RIR1')); });
  it('reparte gym y carrera por los días que puede, sin dos de gym seguidos y con la larga en fin de semana', () => {
    const p = plan();
    expect(p.items).toHaveLength(5);
    expect(p.items.every((x) => DEFAULT_PREFS.days.includes(weekday(x.date)))).toBe(true);
    const gym = p.items.filter((x) => x.sport === 'gym');
    expect(new Set(gym.map((x) => x.title)).size).toBe(3);
    gym.slice(1).forEach((x, i) => expect(x.date > addDays(gym[i].date, 1)).toBe(true));
    expect(weekday(p.items.find((x) => x.sport === 'larga')!.date)).toBeGreaterThan(5);
  });
  it('empieza por la rutina que lleva más sin salir, respeta lo puesto y dice lo que no cabe', () => {
    saveWorkout({ date: '2027-01-11', sport: 'gym', title: 'Full body A', done: true });
    saveWorkout({ date: '2027-01-13', sport: 'gym', title: 'Full body A2', done: true });
    saveWorkout({ date: NEXT, sport: 'descanso' }); saveWorkout({ date: '2027-01-19', sport: 'series', title: 'mías' });
    const p = plan();
    expect(p.items.some((x) => x.date <= '2027-01-19')).toBe(false);
    expect(p.items.find((x) => x.sport === 'gym')!.title).toBe('Full body B');
    expect(p.items.some((x) => x.sport === 'series')).toBe(false);
    expect(p.notes.join()).toContain('faltan 1');
    acceptPlan(p.items); expect(plan().items).toEqual([]);
    undo(); expect(workoutsOn(getDoc(), p.items[0].date)).toEqual([]);
  });
  it('las series suben un escalón si se hicieron y el ritmo sale de su marca, no del objetivo', () => {
    addMark('2027-01-02', 1800); // 6:00/km
    expect(plan().items.find((x) => x.sport === 'series')).toMatchObject({ title: '6 × 400 m', detail: expect.stringContaining('5:35 min/km') });
    saveWorkout({ id: 's', date: '2027-01-12', sport: 'series', title: '6x400' });
    expect(plan().items.find((x) => x.sport === 'series')!.title).toBe('6 × 400 m');
    saveWorkout({ id: 's', date: '2027-01-12', sport: 'series', title: '6x400', done: true });
    expect(plan().items.find((x) => x.sport === 'series')!.title).toBe('5 × 600 m');
  });
  it('sube el peso solo si salieron todas las series con las repeticiones de arriba', () => {
    const e = parseExercises('Prensa 2x6-8 RIR1')[0];
    expect(nextWeight(getDoc(), e, SUN)).toBeNull();
    setWeight('2027-01-11', 'Prensa', '80x8 · 80x8'); expect(nextWeight(getDoc(), e, SUN)).toEqual({ kg: 82.5, up: true });
    expect(plan().ups).toEqual(['Prensa: 82,5 kg']);
    setWeight('2027-01-11', 'Prensa', '80x8 · 80x7'); expect(nextWeight(getDoc(), e, SUN)).toEqual({ kg: 80, up: false });
    setWeight('2027-01-11', 'Prensa', '80x8'); expect(nextWeight(getDoc(), e, SUN)!.up).toBe(false);
  });
  it('afloja tras tres semanas apretando o si se recupera mal', () => {
    expect(plan().soft).toBeNull();
    for (const m of ['2026-12-28', '2027-01-04', '2027-01-11']) for (const i of [0, 2, 4]) saveWorkout({ date: addDays(m, i), sport: 'gym', done: true });
    expect(plan().soft).toContain('tres semanas'); expect(plan().items.filter((x) => x.sport === 'gym')).toHaveLength(2);
    __reset(); saveHealth(Array.from({ length: 7 }, (_, i) => ({ date: addDays(SUN, -i), sleep: 330, hrv: 35, hrvLow: 42 })), SUN);
    expect(plan().soft).toContain('dormido poco');
  });
  it('avisa el domingo a la hora elegida, solo si falta por preparar', () => {
    const at = (d: string) => localAlerts(getDoc(), Date.parse(`${d}T10:00:00`)).filter((a) => a.open === 'semana').map((a) => new Date(a.at).toTimeString().slice(0, 5));
    expect(at('2027-01-15')).toEqual(['19:00']);
    savePlanPrefs({ ...DEFAULT_PREFS, at: '20:30' }); expect(at('2027-01-15')).toEqual(['20:30']);
    acceptPlan(plan().items); expect(at('2027-01-15')).toEqual([]);
    savePlanPrefs({ ...DEFAULT_PREFS, notify: false }); expect(at('2027-01-22')).toEqual([]);
    expect(planTarget('2027-01-11', SUN)).toBe(NEXT); expect(planTarget('2027-01-11', '2027-01-13')).toBe('2027-01-11'); expect(planTarget('2027-01-25', SUN)).toBe('2027-01-25');
  });
});
