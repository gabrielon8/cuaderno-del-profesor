import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { __reset, getDoc } from './store';
import { addExpense, removeExpense } from './midia';
import { importTickets } from './tickets';

const t = (id: string, total: number, fecha = '2027-01-10') => ({ id, total, fecha, tienda: 'Mercadona' });

describe('tickets', () => {
  beforeEach(() => __reset());
  it('trae lo que falta y no repite', () => {
    addExpense(5, 'café', '2027-01-11');
    expect(importTickets([t('a', 20), t('b', 5), t('c', 0), { id: 'd', total: 3, fecha: 'mal' }])).toBe(1);
    expect(importTickets([t('a', 20)])).toBe(0);
    removeExpense('ex_tk_a');
    expect(importTickets([t('a', 20)])).toBe(0);
    expect(Object.values(getDoc().expenses).filter((e) => !e._del)).toHaveLength(1);
  });
});
