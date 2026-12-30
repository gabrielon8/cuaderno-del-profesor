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

// ---------- Objetivos (antes «hábitos») ----------

export type Period = 'dia' | 'semana' | 'mes';
/** «per» dice cada cuánto y «times» cuántas veces: al día son veces; a la semana o al mes, días. */
export interface Habit { id: string; name: string; per?: Period; times?: number }
export const habits = (doc: Doc): Habit[] => all<Habit>(doc, 'habito_').sort((a, b) => a.name.localeCompare(b.name));
export const addHabit = (name: string, per: Period = 'dia', times = 1) => {
  if (name.trim()) put('Nuevo objetivo', `habito_${uid('')}`, { name: name.trim(), per, times: Math.max(1, Math.min(per === 'semana' ? 7 : 31, Math.round(times) || 1)) });
};
export const removeHabit = (id: string) => del('Quitar objetivo', id);

/** Los de entrenar se cuentan solos con los entrenos marcados como hechos. */
export const isTraining = (h: Habit) => /entren|gym|gimnasio/i.test(h.name);

export function timesOn(doc: Doc, h: Habit, date: string): number {
  if (isTraining(h)) return workoutsOn(doc, date).filter((w) => w.done && w.sport !== 'descanso').length;
  const r = rec<{ ids?: string[]; n?: Record<string, number> }>(doc, `habitos-${date}`);
  return r?.n?.[h.id] ?? (r?.ids?.includes(h.id) ? 1 : 0);
}
export function setTimes(id: string, date: string, times: number) {
  const r = rec<{ ids?: string[]; n?: Record<string, number> }>(getDoc(), `habitos-${date}`);
  const n = { ...Object.fromEntries((r?.ids ?? []).map((x) => [x, 1])), ...r?.n };
  n[id] = Math.max(0, times);
  put('Objetivo', `habitos-${date}`, { n });
}

const periodDays = (per: Period, date: string): string[] => {
  if (per === 'dia') return [date];
  if (per === 'semana') return Array.from({ length: 7 }, (_, i) => addDays(monday(date), i));
  const out: string[] = [];
  for (let d = `${date.slice(0, 7)}-01`; d.slice(0, 7) === date.slice(0, 7); d = addDays(d, 1)) out.push(d);
  return out;
};

/** Lo que llevas del objetivo en el día, la semana o el mes de «date». */
export function habitProgress(doc: Doc, h: Habit, date: string): { done: number; goal: number; part: number } {
  const per = h.per ?? 'dia';
  const goal = h.times ?? 1;
  const done = per === 'dia' ? timesOn(doc, h, date) : periodDays(per, date).filter((d) => timesOn(doc, h, d) > 0).length;
  return { done, goal, part: Math.min(1, done / goal) };
}

/** Periodos seguidos cumplidos (días, semanas o meses). El de ahora solo cuenta si ya está hecho. */
export function streak(doc: Doc, h: Habit, today: string): number {
  const per = h.per ?? 'dia';
  const back = (d: string) => (per === 'dia' ? addDays(d, -1) : per === 'semana' ? addDays(monday(d), -7) : addDays(`${d.slice(0, 7)}-01`, -1));
  let n = 0;
  let d = habitProgress(doc, h, today).part >= 1 ? today : back(today);
  while (n < 500 && habitProgress(doc, h, d).part >= 1) { n++; d = back(d); }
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
  const hs = habits(doc);
  const goals = hs.length ? hs.reduce((n, h) => n + habitProgress(doc, h, today).part, 0) / hs.length : undefined;
  const spentIn = (from: string) => total(live(doc.expenses).filter((x) => x.date >= from && x.date <= addDays(from, 6)));
  return {
    trainsDone: trains.filter((w) => w.done).length,
    trains: trains.length,
    goals,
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
    habits: {
      done: hs.filter((h) => habitProgress(doc, h, today).part >= 1).length,
      total: hs.length,
      part: hs.length ? hs.reduce((n, h) => n + habitProgress(doc, h, today).part, 0) / hs.length : 0,
    },
    budget: { done: b.spent, total: b.limit },
  };
}
