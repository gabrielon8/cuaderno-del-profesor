import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { eventsOn, personalEvents } from './calendar';
import { applyAcciones } from './claudeActions';
import { capture, copyWeek, delayWorkouts, monthExpenses, moveWorkout, personalTodos, saveWorkout, startRoutine, shopList, sportOf, total, workoutsOn } from './midia';
import { __reset, getDoc } from './store';
import { saveRoutine } from './rutinas';
import { pendingTodos } from './todos';

const HOY = '2026-12-22'; // martes

describe('Mi día: apuntar lo que sea', () => {
  beforeEach(() => __reset());
  it('separa compra, citas, tareas y entrenos, sin mezclarlo con el cole', () => {
    capture('añade patatas y leche a la lista de la compra', HOY);
    capture('dentista el jueves a las 17:00', HOY);
    capture('recuérdame llamar al taller mañana', HOY);
    capture('entreno el jueves series 6 x 800', HOY);
    expect(shopList(getDoc()).map((x) => x.text)).toEqual(['Patatas', 'Leche']);
    expect(personalEvents(getDoc(), '2026-12-24', '2026-12-24').map((e) => e.title)).toEqual(['Dentista']);
    expect(eventsOn(getDoc(), '2026-12-24')).toEqual([]);
    expect(personalTodos(getDoc()).map((t) => [t.text, t.due])).toEqual([['Llamar al taller', '2026-12-23']]);
    expect(pendingTodos(getDoc())).toEqual([]);
    expect(workoutsOn(getDoc(), '2026-12-24').map((w) => [w.sport, w.title])).toEqual([['series', '6 x 800']]);
    expect(copyWeek('2026-12-28')).toBe(1);
    expect(workoutsOn(getDoc(), '2026-12-31')[0].sport).toBe('series');
  });
});

describe('Mi día: gastos', () => {
  beforeEach(() => __reset());
  it('apunta gastos dictados y suma el mes', () => {
    for (const f of ['gasto 12,50 en café', 'he gastado 40 euros en gasolina', 'me he gastado 3€ en pan']) expect(capture(f, HOY)?.kind).toBe('gasto');
    const m = monthExpenses(getDoc(), '2026-12');
    expect(total(m)).toBe(55.5);
    expect(m.map((x) => x.text).sort()).toEqual(['Café', 'Gasolina', 'Pan']);
  });
});

describe('Mi día: mover entrenos y rellenar con Garmin', () => {
  beforeEach(() => __reset());
  const on = (d: string) => workoutsOn(getDoc(), d).map((w) => w.sport);
  it('reconoce boxeo, comba, bici y abierto', () => {
    expect(['Boxeo', 'comba 15 min', 'bici', 'abierto', 'Ciclismo', 'combate'].map(sportOf)).toEqual(['boxeo', 'comba', 'bici', 'abierto', 'bici', 'otro']);
  });
  it('mueve, cambia por lo del otro día y no toca lo hecho', () => {
    const gym = saveWorkout({ date: '2026-12-24', sport: 'gym' });
    saveWorkout({ date: '2026-12-25', sport: 'series' });
    saveWorkout({ date: '2026-12-25', sport: 'bici', done: true });
    moveWorkout(gym, '2026-12-25', true);
    expect(on('2026-12-24')).toEqual(['series']);
    expect(on('2026-12-25').sort()).toEqual(['bici', 'gym']);
  });
  it('retrasa un día lo que queda de la semana', () => {
    const a = saveWorkout({ date: '2026-12-24', sport: 'gym' });
    saveWorkout({ date: '2026-12-27', sport: 'larga' });
    saveWorkout({ date: '2026-12-28', sport: 'comba' });
    expect(delayWorkouts(a)).toBe(2);
    expect(on('2026-12-25')).toEqual(['gym']);
    expect(on('2026-12-28').sort()).toEqual(['comba', 'larga']);
  });
  it('Claude rellena el abierto con lo hecho y mueve días sin duplicar', () => {
    saveWorkout({ date: '2026-12-23', sport: 'abierto' });
    const hecho = { tipo: 'entreno', fecha: '2026-12-23', deporte: 'bici', titulo: '20 km', hecho: true } as const;
    applyAcciones([hecho], 'x'); applyAcciones([hecho], 'x');
    expect(workoutsOn(getDoc(), '2026-12-23').map((w) => [w.sport, w.title, w.done])).toEqual([['bici', '20 km', true]]);
    saveWorkout({ date: '2026-12-24', sport: 'gym' });
    const mover = { tipo: 'entreno', fecha: '2026-12-24', deporte: 'gym', mover: '2026-12-26' } as const;
    applyAcciones([mover], 'y');
    expect(applyAcciones([mover], 'y').problemas).toEqual([]);
    expect(on('2026-12-26')).toEqual(['gym']);
  });
});

describe('empezar una rutina ahora', () => {
  it('trae la pendiente de la semana o la crea, sin duplicar', () => {
    __reset();
    saveRoutine('Full body B', [{ n: 'Prensa', series: 2, reps: '8' }]);
    saveWorkout({ date: '2027-01-14', sport: 'gym', title: 'Full body B' });
    startRoutine('Full body B', '2027-01-13');
    startRoutine('Full body B', '2027-01-13');
    expect(workoutsOn(getDoc(), '2027-01-13')).toHaveLength(1);
    expect(workoutsOn(getDoc(), '2027-01-14')).toHaveLength(0);
    startRoutine('Full body B', '2027-01-20');
    expect(workoutsOn(getDoc(), '2027-01-20')).toHaveLength(1);
  });
});

describe('citas de «Mi día» en el widget', () => {
  it('entiende «día 13» como el próximo 13', async () => {
    const { parseTodo } = await import('./todos');
    expect(parseTodo('Avisar mamá megas día 13', '2026-12-28')).toMatchObject({ due: '2027-01-13', text: 'Avisar mamá megas' });
    expect(parseTodo('Dentista el día 13 de febrero', '2026-12-28')).toMatchObject({ due: '2027-02-13', text: 'Dentista' });
    expect(parseTodo('Leer 13 páginas', '2026-12-28').due).toBeUndefined();
  });
  it('salen las de los próximos dos meses, y no hay círculo de entrenos', async () => {
    const { widgetData } = await import('./widget');
    const { saveEvent } = await import('./calendar');
    saveEvent({ title: 'Dentista', date: '2027-01-13', start: '10:00', kind: 'otro', personal: true });
    const m = widgetData(getDoc(), '2026-12-28').mio;
    expect(m.agenda.map((e) => e.title)).toContain('Dentista');
    expect(m.rings.map((r) => r.label)).not.toContain('Entrenos');
  });
});
