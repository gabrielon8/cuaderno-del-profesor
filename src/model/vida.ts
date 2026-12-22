// Lo demás de «Mi día»: hábitos, cumpleaños, menú, marcas del 5K, topes de gasto, gastos fijos y resumen.
// Todo va en «settings», un registro por cosa, para que dos dispositivos no se pisen.
import { categoryOf, conceptKey } from './bank';
import { live } from './grading';
import { addShopping, focusOf, monday, monthExpenses, personalTodos, total, workoutsOn } from './midia';
import { addDays } from './planner';
import { getDoc, transact, uid } from './store';
import type { Doc } from './types';

const rec = <T>(doc: Doc, id: string): T | undefined => { const r = doc.settings?.[id] as any; return r && !r._del ? (r as T) : undefined; };
const put = (label: string, id: string, data: object) => transact(label, (tx) => tx.put('settings', { id, ...data } as any));
const del = (label: string, id: string) => transact(label, (tx) => tx.remove('settings', id));
const all = <T>(doc: Doc, prefix: string): (T & { id: string })[] => live(doc.settings as any).filter((r: any) => r.id.startsWith(prefix)) as any;

// ---------- Hábitos ----------

export interface Habit { id: string; name: string }
export const habits = (doc: Doc): Habit[] => all<Habit>(doc, 'habito_').sort((a, b) => a.name.localeCompare(b.name));
export const addHabit = (name: string) => { if (name.trim()) put('Nuevo hábito', `habito_${uid('')}`, { name: name.trim() }); };
export const removeHabit = (id: string) => del('Quitar hábito', id);
export const habitsDone = (doc: Doc, date: string): string[] => rec<{ ids: string[] }>(doc, `habitos-${date}`)?.ids ?? [];
export function toggleHabit(id: string, date: string) {
  const ids = habitsDone(getDoc(), date);
  put('Hábito', `habitos-${date}`, { ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] });
}
/** Días seguidos cumplidos hasta hoy (hoy cuenta si ya está marcado). */
export function streak(doc: Doc, id: string, today: string): number {
  let n = 0;
  let d = habitsDone(doc, today).includes(id) ? today : addDays(today, -1);
  while (habitsDone(doc, d).includes(id)) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- Cumpleaños ----------

export interface Birthday { id: string; name: string; md: string } // md: MM-DD
export const addBirthday = (name: string, date: string) => { if (name.trim() && date) put(`Cumpleaños de ${name}`, `cumple_${uid('')}`, { name: name.trim(), md: date.slice(-5) }); };
export const removeBirthday = (id: string) => del('Quitar cumpleaños', id);
/** Los cumpleaños, del más cercano al más lejano, con la fecha en que caen y los días que faltan. */
export function birthdays(doc: Doc, today: string): (Birthday & { date: string; in: number })[] {
  return all<Birthday>(doc, 'cumple_').map((b) => {
    const y = Number(today.slice(0, 4));
    const date = `${y}-${b.md}` >= today ? `${y}-${b.md}` : `${y + 1}-${b.md}`;
    return { ...b, date, in: Math.round((Date.parse(date) - Date.parse(today)) / 864e5) };
  }).sort((a, b) => a.in - b.in);
}

// ---------- Menú de la semana ----------

export interface Meals { comida?: string; cena?: string }
export const mealsOn = (doc: Doc, date: string): Meals => rec<Meals>(doc, `menu-${date}`) ?? {};
export const setMeal = (date: string, meal: 'comida' | 'cena', text: string) => {
  const cur = mealsOn(getDoc(), date);
  if ((cur[meal] ?? '') === text.trim()) return;
  put('Menú', `menu-${date}`, { comida: cur.comida ?? '', cena: cur.cena ?? '', [meal]: text.trim() });
};
/** «lentejas: chorizo, zanahoria» → lo de después de los dos puntos va a la compra. */
export function menuToShopping(week: string): number {
  const items: string[] = [];
  for (let i = 0; i < 7; i++) {
    for (const t of Object.values(mealsOn(getDoc(), addDays(week, i)))) {
      if (typeof t === 'string' && t.includes(':')) items.push(...t.slice(t.indexOf(':') + 1).split(/,| y /).map((x) => x.trim()).filter(Boolean));
    }
  }
  return addShopping(items);
}

// ---------- Marcas del 5K ----------

export interface Mark { id: string; date: string; secs: number }
export const marks = (doc: Doc): Mark[] => all<Mark>(doc, 'marca5k_').sort((a, b) => a.date.localeCompare(b.date));
/** «31:20», «31'20», «1:02:05» → segundos. */
export function parseRaceTime(s: string): number | null {
  const m = s.trim().match(/^(?:(\d):)?(\d{1,2})[:'.](\d{2})$/);
  if (!m || Number(m[3]) > 59) return null;
  const secs = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return secs >= 600 ? secs : null;
}
export const raceTime = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
export const addMark = (date: string, secs: number) => put('Marca 5K', `marca5k_${date}`, { date, secs });
export const removeMark = (id: string) => del('Borrar marca', id);
export const goal5k = (doc: Doc): number | undefined => rec<{ secs: number }>(doc, 'objetivo-5k')?.secs;
export const setGoal5k = (secs: number) => put('Objetivo 5K', 'objetivo-5k', { secs });

// ---------- Topes de gasto ----------

export const budgets = (doc: Doc): Record<string, number> => rec<{ map: Record<string, number> }>(doc, 'presupuestos')?.map ?? {};
export function setBudget(cat: string, amount: number) {
  const map = { ...budgets(getDoc()) };
  if (amount > 0) map[cat] = amount; else delete map[cat];
  put('Tope de gasto', 'presupuestos', { map });
}
/** Lo gastado este mes en las secciones con tope, y la suma de los topes. */
export function budgetStatus(doc: Doc, month: string): { spent: number; limit: number; over: string[] } {
  const b = budgets(doc);
  const list = monthExpenses(doc, month);
  let spent = 0, limit = 0;
  const over: string[] = [];
  for (const [cat, max] of Object.entries(b)) {
    const s = total(list.filter((x) => categoryOf(doc, x) === cat));
    spent += s; limit += max;
    if (s > max) over.push(cat);
  }
  return { spent: Math.round(spent * 100) / 100, limit, over };
}

// ---------- Gastos fijos ----------

export interface Fixed { key: string; text: string; amount: number; next: string }
const nextMonth = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last))).toISOString().slice(0, 10);
};
/** Lo que se cobra todos los meses (mismo comercio, importe parecido, cada 25–35 días) y cuándo toca. */
export function fixedExpenses(doc: Doc, today: string): Fixed[] {
  const by: Record<string, { date: string; amount: number; text: string }[]> = {};
  for (const x of live(doc.expenses)) { const k = conceptKey(x.text); if (k) (by[k] ??= []).push(x); }
  const out: Fixed[] = [];
  for (const [key, list] of Object.entries(by)) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const last = list[list.length - 1], prev = list[list.length - 2];
    if (!prev) continue;
    const gap = (Date.parse(last.date) - Date.parse(prev.date)) / 864e5;
    if (gap < 25 || gap > 35 || Math.abs(last.amount - prev.amount) > last.amount * 0.15) continue;
    const next = nextMonth(last.date);
    if (next < addDays(today, -7)) continue; // dejó de cobrarse
    out.push({ key, text: last.text, amount: last.amount, next });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}

// ---------- Resumen de la semana ----------

export function weekSummary(doc: Doc, today: string) {
  const week = monday(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const trains = days.flatMap((d) => workoutsOn(doc, d)).filter((w) => w.sport !== 'descanso');
  const past = days.filter((d) => d <= today);
  const hs = habits(doc);
  const habitTotal = hs.length * past.length;
  const habitOk = past.reduce((n, d) => n + habitsDone(doc, d).filter((id) => hs.some((h) => h.id === id)).length, 0);
  const spentIn = (from: string) => total(live(doc.expenses).filter((x) => x.date >= from && x.date <= addDays(from, 6)));
  return {
    trainsDone: trains.filter((w) => w.done).length,
    trains: trains.length,
    habitOk, habitTotal,
    tasksDone: live(doc.todos).filter((t) => t.personal && t.done && (t.doneOn ?? '') >= week).length,
    tasksLeft: personalTodos(doc).length,
    spent: spentIn(week),
    spentBefore: spentIn(addDays(week, -7)),
  };
}

/** Lo que llena los círculos del panel: hecho / total. */
export function dayRings(doc: Doc, today: string) {
  const f = focusOf(doc, today);
  const w = weekSummary(doc, today);
  const hs = habits(doc);
  const b = budgetStatus(doc, today.slice(0, 7));
  return {
    focus: { done: f.filter((t) => t.done).length, total: f.length },
    trains: { done: w.trainsDone, total: w.trains },
    habits: { done: habitsDone(doc, today).filter((id) => hs.some((h) => h.id === id)).length, total: hs.length },
    budget: { done: b.spent, total: b.limit },
  };
}
