import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addMonths, datos, parseDato, saveDato } from './datos';
import { capture } from './midia';
import { __reset, getDoc } from './store';

describe('Para no olvidar', () => {
  beforeEach(() => __reset());

  it('entiende el coche al salir del taller y propone la próxima', () => {
    expect(capture('acabo de sacar el coche del taller con 45.000 km', '2026-12-23')?.kind).toBe('dato');
    const [x] = datos(getDoc());
    expect(x).toMatchObject({ title: 'Revisión del taller', km: 45000, next: '2027-12-23', nextKm: 60000 });
  });

  it('al repetirlo guarda lo anterior', () => {
    saveDato({ cat: 'salud', title: 'Dentista', date: '2026-01-10' });
    saveDato({ cat: 'salud', title: 'dentista', date: '2026-12-23' });
    const list = datos(getDoc());
    expect(list).toHaveLength(1);
    expect(list[0].log?.[0].date).toBe('2026-01-10');
    expect(list[0].next).toBe('2027-12-23');
  });

  it('no confunde una cita con algo ya hecho', () => {
    expect(parseDato('taller el jueves a las 17:00', '2026-12-23')).toBeNull();
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
  });
});
