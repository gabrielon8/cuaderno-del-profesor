import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyAcciones } from './claudeActions';
import { coachNote, coachText, links, parseLift, recordOn, running, strength, sundaySummary, trainedDays, weekStreak } from './entreno';
import { fetchHealth, saveHealth } from './health';
import { saveWorkout, workoutsOn } from './midia';
import { addDays } from './planner';
import { routines, setWeight } from './rutinas';
import { __reset, getDoc } from './store';
import { addMark, goal5k } from './vida';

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
  it('el entrenador: texto sin nada del cole y órdenes que entiende la app', () => {
    saveWorkout({ date: '2027-01-18', sport: 'gym', title: 'Full body A', done: true });
    const r = applyAcciones([
      { tipo: 'rutina', nombre: 'Full body A', ejercicios: ['Prensa 3x8 RIR1', 'Remo 3x10'] },
      { tipo: 'objetivo', cinco: '27:30' }, { tipo: 'entrenador', texto: 'Semana suave.', fecha: T },
      { tipo: 'entreno', fecha: '2027-01-18', deporte: 'gym', titulo: 'Full body A' },
      { tipo: 'entreno', fecha: '2027-01-19', deporte: 'series', titulo: 'Series 4 × 1 km', detalle: 'Calentar\n4 × 1 km' },
    ], 'k');
    expect(r.problemas).toEqual([]);
    expect(routines(getDoc())[0].ex).toHaveLength(2);
    expect(goal5k(getDoc())).toBe(1650);
    expect(coachNote(getDoc())!.text).toBe('Semana suave.');
    expect(workoutsOn(getDoc(), '2027-01-18')).toMatchObject([{ done: true }]); // lo hecho sigue hecho
    saveHealth([{ date: T, sleep: 431, acts: [run(1, { hr: 151 })] }], T);
    const t = coachText(getDoc(), T, true);
    expect(t).toContain('5 km en 27:30'); expect(t).toContain('Series 4 × 1 km (Calentar; 4 × 1 km)'); expect(t).toContain('Prensa 3x8 RIR1'); expect(t).toContain('Sueño: 7 h 11');
    const bare = coachText(getDoc(), T, false);
    expect(bare).not.toContain('Sueño'); expect(bare).not.toContain('151');
  });
  it('la primera vez pide un año de entrenos y 8 semanas de lo demás', async () => {
    const urls: string[] = [];
    await fetchHealth(async ({ url }) => { urls.push(url); return { status: 200, data: '[]' }; }, 't', addDays(T, -55), T, addDays(T, -364));
    expect(urls.filter((u) => u.includes('activitylist'))).toHaveLength(5);
    expect(urls.filter((u) => u.includes('sleep-service'))).toHaveLength(2);
  });
});
