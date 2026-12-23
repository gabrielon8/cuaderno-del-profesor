// Enlace con la app «Mis tickets»: lee su lista de Drive y apunta aquí lo que falte como gasto.
import { getDoc, transact } from './store';
import type { Doc, Expense } from './types';

export interface Ticket { id?: string; fecha?: string; total?: number | null; moneda?: string; tienda?: string; producto?: string }

const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

/** Los que faltan: no repite uno ya traído (aunque se borrara aquí) ni uno que ya esté en el banco o a mano. */
export function newTicketExpenses(doc: Doc, list: Ticket[]): Expense[] {
  const free = Object.values(doc.expenses ?? {}).filter((e) => !e._del && !e.id.startsWith('ex_tk_'));
  const used = new Set<string>();
  const out: Expense[] = [];
  for (const t of list) {
    const amount = Math.round(Number(t.total) * 100) / 100;
    if (!t.id || !/^\d{4}-\d{2}-\d{2}$/.test(t.fecha ?? '') || !(amount > 0) || (t.moneda && t.moneda !== 'EUR')) continue;
    const id = `ex_tk_${t.id}`;
    if (doc.expenses?.[id]) continue;
    const same = free.find((e) => !used.has(e.id) && e.amount === amount && days(e.date, t.fecha!) <= 2);
    if (same) { used.add(same.id); continue; }
    out.push({ id, date: t.fecha!, amount, text: String(t.tienda || t.producto || 'Ticket').slice(0, 80) } as Expense);
  }
  return out;
}

export function importTickets(list: Ticket[]): number {
  const add = newTicketExpenses(getDoc(), list);
  if (add.length) transact('Traer gastos de Mis tickets', (tx) => add.forEach((e) => tx.put('expenses', e)));
  return add.length;
}
