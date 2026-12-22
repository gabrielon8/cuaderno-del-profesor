import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { addExpense, capture, shopList } from './midia';
import { localAlerts } from './phoneAlerts';
import { __reset, getDoc } from './store';
import { addHabit, birthdays, budgetStatus, dayRings, fixedExpenses, habits, marks, menuToShopping, setBudget, setMeal, streak, toggleHabit } from './vida';

const HOY = '2026-12-22';

describe('Mi día: lo demás', () => {
  beforeEach(() => __reset());
  it('hábitos, topes, gastos fijos, menú, cumpleaños y 5K', () => {
    addHabit('Leer');
    const id = habits(getDoc())[0].id;
    toggleHabit(id, '2026-12-21'); toggleHabit(id, HOY);
    expect(streak(getDoc(), id, HOY)).toBe(2);
    addExpense(13.99, 'Netflix', '2026-11-07'); addExpense(13.99, 'Netflix', '2026-12-07');
    expect(fixedExpenses(getDoc(), HOY).map((x) => [x.next, x.amount])).toEqual([['2027-01-07', 13.99]]);
    setBudget('Suscripciones', 10);
    expect(budgetStatus(getDoc(), '2026-12')).toEqual({ spent: 13.99, limit: 10, over: ['Suscripciones'] });
    expect(dayRings(getDoc(), HOY).habits).toEqual({ done: 1, total: 1 });
    setMeal('2026-12-23', 'comida', 'Lentejas: chorizo, zanahoria y cebolla');
    expect(menuToShopping('2026-12-21')).toBe(3);
    expect(shopList(getDoc()).map((x) => x.text)).toEqual(['Chorizo', 'Zanahoria', 'Cebolla']);
    capture('cumple de mamá el 24 de diciembre', HOY);
    expect(birthdays(getDoc(), HOY).map((b) => [b.name, b.in])).toEqual([['Mamá', 2]]);
    capture('5k en 31:20', HOY);
    expect(marks(getDoc()).map((m) => m.secs)).toEqual([1880]);
    const titles = localAlerts(getDoc(), Date.parse('2026-12-22T08:00:00'), 8, 60, true).map((a) => a.title);
    expect(titles).toContain('🎂 Mañana es el cumple de Mamá');
    expect(titles).toContain('📊 Tu resumen de la semana');
  });
});
