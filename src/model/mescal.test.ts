import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { itemsBetween, monthGrid } from './mescal';
import { capture } from './midia';
import { __reset, getDoc } from './store';

describe('calendario del mes', () => {
  beforeEach(() => __reset());
  it('pinta semanas completas y junta citas, cumpleaños y entrenos', () => {
    const g = monthGrid('2026-12');
    expect([g.length, g[0][0], g[g.length - 1][6]]).toEqual([5, '2026-11-30', '2027-01-03']);
    capture('navidad el 24 a las 17:00', '2026-12-22');
    capture('cumple de mamá el 24 de diciembre', '2026-12-22');
    capture('entreno el jueves series', '2026-12-22');
    expect(itemsBetween(getDoc(), '2026-12-24', '2026-12-24')['2026-12-24'].map((i) => i.kind)).toEqual(['cita', 'cumple', 'entreno']);
  });
});
