import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { categoryOf, htmlRows, importMovements, parseAmount, readMovements, setCategory } from './bank';
import { addExpense, monthExpenses, total } from './midia';
import { __reset, getDoc } from './store';

const ROWS = [
  ['Movimientos de la cuenta'], [],
  ['Fecha operación', 'Fecha valor', 'Concepto', 'Importe', 'Saldo'],
  ['02/12/2026', '02/12/2026', 'COMPRA TARJ. 5402XXXXXXXX1234 MERCADONA 0123', '-45,30', '1.954,70'],
  ['03/12/2026', '03/12/2026', 'BAR LA ESQUINA', '-12,00 €', '1.942,70'],
  ['03/12/2026', '03/12/2026', 'BAR LA ESQUINA', '-12,00 €', '1.930,70'],
  ['05/12/2026', '05/12/2026', 'NOMINA', '1.800,00', '3.730,70'],
  ['Total', '', '', '', ''],
];

describe('extracto del banco', () => {
  beforeEach(() => __reset());
  it('entiende los números y las tablas', () => {
    expect([parseAmount('-1.234,56'), parseAmount('1,234.56'), parseAmount('12.50'), parseAmount('1.200'), parseAmount('hola')]).toEqual([-1234.56, 1234.56, 12.5, 1200, null]);
    const web = '<table><tr><th>Fecha</th><th>Descripci&oacute;n</th><th>Cargo</th><th>Abono</th></tr><tr><td>1/12/26</td><td>Netflix</td><td>13,99</td><td></td></tr></table>';
    expect(readMovements(htmlRows(web))).toEqual([{ date: '2026-12-01', amount: -13.99, text: 'Netflix' }]);
    expect(() => readMovements([['a', 'b']])).toThrow(/columnas/);
  });
  it('guarda los gastos sin repetir, quita números de tarjeta y aprende las categorías', () => {
    addExpense(45.3, 'Compra', '2026-12-02');
    const list = readMovements(ROWS);
    expect(importMovements(list)).toEqual({ added: 2, repeated: 0, byHand: 1, income: 1 });
    expect(importMovements(list)).toEqual({ added: 0, repeated: 3, byHand: 0, income: 1 });
    const m = monthExpenses(getDoc(), '2026-12');
    expect(total(m)).toBe(69.3);
    expect(list[0].text).toBe('COMPRA TARJ. MERCADONA 0123');
    const bar = m.filter((x) => x.text === 'BAR LA ESQUINA');
    expect(categoryOf(getDoc(), bar[0])).toBe('Comer fuera');
    setCategory(bar[0].id, 'Ocio y viajes');
    expect(monthExpenses(getDoc(), '2026-12').filter((x) => x.text === 'BAR LA ESQUINA').map((x) => categoryOf(getDoc(), x))).toEqual(['Ocio y viajes', 'Ocio y viajes']);
  });
});
