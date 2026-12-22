import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { eventsOn, personalEvents } from './calendar';
import { capture, copyWeek, personalTodos, shopList, workoutsOn } from './midia';
import { __reset, getDoc } from './store';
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
