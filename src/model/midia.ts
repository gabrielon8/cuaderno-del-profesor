// «Mi día»: lo personal (no del cole). Entrenos, lista de la compra, citas, tareas y «apuntar lo que sea».
import { saveEvent } from './calendar';
import { routineFor } from './rutinas';
import { parseDato, saveDato } from './datos';
import { addBirthday, addMark, parseRaceTime, raceTime } from './vida';
import { live } from './grading';
import { addDays, weekday } from './planner';
import { getDoc, transact, uid } from './store';
import { addTodo, parseTodo, pendingTodos, sortTodos, updateTodo } from './todos';
import type { Doc, Expense, ShopItem, Sport, Todo, Workout } from './types';

/** `old`: ya no se ofrece al elegir, pero los entrenos antiguos lo siguen enseñando. */
export const SPORTS: { k: Sport; icon: string; label: string; re: RegExp; old?: boolean }[] = [
  { k: 'boxeo', icon: '🥊', label: 'Boxeo', re: /\bbox(?:eo|ing|ear)?\b/ },
  { k: 'comba', icon: '🪢', label: 'Comba', re: /\bcomba\b|jump ?rope/ },
  { k: 'bici', icon: '🚴', label: 'Bici', re: /\bbici(?:cleta)?\b|ciclismo|cycling/ },
  { k: 'series', icon: '🏃', label: 'Series', re: /series/ },
  { k: 'larga', icon: '🏃', label: 'Carrera larga', re: /carrera larga|tirada larga|rodaje largo/ },
  { k: 'carrera', icon: '🏃', label: 'Carrera', re: /carrera|correr|rodaje|trote/ },
  { k: 'gym', icon: '🏋️', label: 'Gym', re: /gym|gimnasio|pesas|fuerza|full ?body|pierna|tiron|empuje/ },
  { k: 'futbol', icon: '⚽', label: 'Fútbol', re: /futbol|partido/, old: true },
  { k: 'descanso', icon: '😴', label: 'Descanso', re: /descanso|descansar/ },
  { k: 'abierto', icon: '❓', label: 'Abierto', re: /\babierto\b|\blibre\b/ },
  { k: 'otro', icon: '🤸', label: 'Otro', re: /nadar|natacion|yoga/ },
];
export const sportInfo = (k: Sport) => SPORTS.find((s) => s.k === k) ?? SPORTS[SPORTS.length - 1];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const sportOf = (text: string): Sport => SPORTS.find((s) => s.re.test(norm(text)))?.k ?? 'otro';

// ---------- Entrenos ----------

/** «Carrera · Carrera suave 4 km» → «Carrera suave 4 km»; «Descanso · Descanso» → «Descanso». */
export function workoutText(w: { sport: Sport; title?: string }): { label: string; extra: string } {
  const label = sportInfo(w.sport).label;
  const title = w.title?.trim() ?? '';
  if (!title || norm(title) === norm(label)) return { label, extra: '' };
  return norm(title).startsWith(`${norm(label)} `) ? { label: title, extra: '' } : { label, extra: title };
}

export const monday = (date: string) => addDays(date, 1 - weekday(date));

export const workoutsOn = (doc: Doc, date: string): Workout[] =>
  live(doc.workouts).filter((w) => w.date === date).sort((a, b) => a.id.localeCompare(b.id));

export function saveWorkout(w: Omit<Workout, '_ts' | '_dev' | '_del' | 'id'> & { id?: string }): string {
  const id = w.id ?? uid('wo_');
  transact('Guardar entreno', (tx) => {
    const clean = Object.fromEntries(Object.entries({ ...w, id }).filter(([, v]) => v !== undefined && v !== '' && v !== false));
    tx.put('workouts', clean as unknown as Workout);
  });
  return id;
}

export function removeWorkout(id: string) {
  transact('Borrar entreno', (tx) => tx.remove('workouts', id));
}

/**
 * Pasa un entreno a otro día. Con `swap`, los que hubiera ese día sin hacer se vienen al día que queda libre.
 * Los ya hechos no se tocan nunca: son lo que pasó de verdad.
 */
export function moveWorkout(id: string, to: string, swap = false) {
  const w = live(getDoc().workouts).find((x) => x.id === id);
  if (!w || w.date === to) return;
  const there = swap ? workoutsOn(getDoc(), to).filter((x) => !x.done) : [];
  transact(swap ? 'Cambiar entrenos de día' : 'Mover entreno', (tx) => {
    tx.put('workouts', { ...w, date: to });
    for (const x of there) tx.put('workouts', { ...x, date: w.date });
  });
}

/** Lo que se mueve al retrasar: ese entreno y los de después de esa semana, sin los ya hechos. */
export function pendingFrom(doc: Doc, w: Workout): Workout[] {
  const end = addDays(monday(w.date), 6);
  return live(doc.workouts).filter((x) => x.id === w.id || (!x.done && x.date > w.date && x.date <= end));
}

/** Retrasa un día ese entreno y todos los que quedan de su semana (el del domingo pasa al lunes). */
export function delayWorkouts(id: string): number {
  const w = live(getDoc().workouts).find((x) => x.id === id);
  if (!w) return 0;
  const all = pendingFrom(getDoc(), w);
  transact('Retrasar entrenos un día', (tx) => all.forEach((x) => tx.put('workouts', { ...x, date: addDays(x.date, 1) })));
  return all.length;
}

/** «Empezar ahora»: deja esa rutina en el día de hoy (trae la pendiente de la semana, o la crea). */
export function startRoutine(name: string, date: string) {
  const same = (w: Workout) => w.sport === 'gym' && routineFor(getDoc(), w)?.name === name;
  if (workoutsOn(getDoc(), date).some(same)) return;
  const end = addDays(monday(date), 6);
  const pending = live(getDoc().workouts).filter((w) => !w.done && w.date >= monday(date) && w.date <= end && same(w))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (pending) moveWorkout(pending.id, date);
  else saveWorkout({ date, sport: 'gym', title: name });
}

/** Copia a la semana que empieza en `to` los entrenos de la anterior (sin marcar), solo en los días vacíos. */
export function copyWeek(to: string): number {
  const doc = getDoc();
  let n = 0;
  transact('Repetir la semana anterior', (tx) => {
    for (let i = 0; i < 7; i++) {
      const date = addDays(to, i);
      if (workoutsOn(doc, date).length) continue;
      for (const w of workoutsOn(doc, addDays(date, -7))) {
        const { _ts, _dev, _del, done, ...rest } = w;
        tx.put('workouts', { ...rest, id: uid('wo_'), date } as Workout);
        n++;
      }
    }
  });
  return n;
}

// ---------- Compra ----------

export const shopList = (doc: Doc): ShopItem[] => live(doc.shopping).sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.order - b.order);

export function addShopping(items: string[]): number {
  const have = new Set(live(getDoc().shopping).filter((x) => !x.done).map((x) => norm(x.text)));
  let order = Math.max(0, ...live(getDoc().shopping).map((x) => x.order + 1));
  const fresh = items.map((t) => t.trim()).filter((t) => t && !have.has(norm(t)));
  if (fresh.length) transact('Añadir a la compra', (tx) => {
    for (const t of fresh) tx.put('shopping', { id: uid('sh_'), text: t.charAt(0).toUpperCase() + t.slice(1), order: order++ } as ShopItem);
  });
  return fresh.length;
}

export function toggleShopping(id: string) {
  transact('Lista de la compra', (tx) => {
    const x = tx.get('shopping', id) as ShopItem | undefined;
    if (x) tx.put('shopping', { ...x, done: !x.done });
  });
}

export function clearShopping() {
  transact('Quitar lo ya comprado', (tx) => live(getDoc().shopping).filter((x) => x.done).forEach((x) => tx.remove('shopping', x.id)));
}

// ---------- Gastos ----------

export const euros = (n: number) => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

/** Gastos de un mes (AAAA-MM), los últimos primero. */
export const monthExpenses = (doc: Doc, month: string): Expense[] =>
  live(doc.expenses).filter((x) => x.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date) || b._ts - a._ts);

export const total = (list: Expense[]) => Math.round(list.reduce((s, x) => s + x.amount, 0) * 100) / 100;

export function addExpense(amount: number, text: string, date: string, id = uid('ex_')): string {
  transact('Apuntar gasto', (tx) => tx.put('expenses', { id, date, amount: Math.round(amount * 100) / 100, text: text || 'Gasto' } as Expense));
  return id;
}

export function removeExpense(id: string) {
  transact('Borrar gasto', (tx) => tx.remove('expenses', id));
}

/** «gasolina 40», «40 en gasolina», «12,50€ café» → importe y concepto. */
export function parseExpense(s: string): { amount: number; text: string } | null {
  const m = s.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)?/i);
  if (!m) return null;
  const amount = Number(m[1].replace(',', '.'));
  if (!(amount > 0)) return null;
  const rest = (s.slice(0, m.index) + ' ' + s.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim()
    .replace(/^(?:en|de|para|por)\s+/i, '').replace(/\s+(?:en|de|para|por)$/i, '');
  return { amount, text: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

// ---------- Tareas y «las 3» ----------

export const personalTodos = (doc: Doc): Todo[] => sortTodos(live(doc.todos).filter((t) => t.personal && !t.done));

/** Las elegidas para hoy (también las ya hechas, para ver cómo va el día). */
export const focusOf = (doc: Doc, today: string): Todo[] =>
  live(doc.todos).filter((t) => t.focus === today).sort((a, b) => a.order - b.order);

export function setFocus(id: string, today: string, on: boolean): boolean {
  if (on && focusOf(getDoc(), today).length >= 3) return false;
  updateTodo(id, { focus: on ? today : undefined });
  return true;
}

/** Candidatas a «las 3»: primero lo personal y después las tareas del cole. */
export const focusCandidates = (doc: Doc, today: string): Todo[] =>
  [...personalTodos(doc), ...sortTodos(pendingTodos(doc))].filter((t) => t.focus !== today);

// ---------- Apuntar lo que sea ----------

export interface Captured { kind: 'dato' | 'compra' | 'entreno' | 'gasto' | 'cita' | 'tarea' | 'cumple' | 'marca'; msg: string }

const list = (s: string) => s.split(/\s*,\s*|\s+y\s+/).map((x) => x.trim()).filter(Boolean);
const when = (date: string, today: string) => date === today ? 'hoy' : date === addDays(today, 1) ? 'mañana'
  : `el ${date.slice(8, 10).replace(/^0/, '')}/${date.slice(5, 7).replace(/^0/, '')}`;

/** Entiende una frase («añade patatas a la compra», «dentista el jueves a las 17:00») y la guarda donde toca. */
export function capture(input: string, today: string): Captured | null {
  const raw = input.trim().replace(/[.]+$/, '');
  if (!raw) return null;
  // Compra.
  const shop = raw.match(/^(?:a[ñn]ade|apunta|pon(?:me)?|mete)\s+(.+?)\s+(?:a|en)\s+(?:la\s+)?(?:lista\s+de\s+(?:la\s+)?)?compra$/i)
    ?? raw.match(/^(?:(?:lista\s+de\s+(?:la\s+)?)?compra\s*:?|comprar)\s+(.+)$/i);
  if (shop) {
    const items = list(shop[1]);
    addShopping(items);
    return { kind: 'compra', msg: `🛒 A la compra: ${items.join(', ')}` };
  }
  const text = raw.replace(/^(?:recu[eé]rdame|apunta(?:me)?|a[ñn]ade)\s+(?:que\s+)?/i, '');
  // Cumpleaños: «cumple de mamá el 14 de marzo».
  const bday = text.match(/^(?:el\s+)?cumple(?:a[ñn]os)?\s+de\s+(.+)$/i);
  if (bday) {
    const p = parseTodo(bday[1], today);
    if (p.due && p.text) {
      addBirthday(p.text, p.due);
      return { kind: 'cumple', msg: `🎂 Cumpleaños de ${p.text}: ${Number(p.due.slice(8))}/${Number(p.due.slice(5, 7))}` };
    }
  }
  // Marca de 5K: «5k en 31:20».
  const race = text.match(/^(?:he\s+hecho\s+)?(?:los\s+)?5\s*k(?:m)?\s+(?:en\s+)?(\S+)$/i);
  const secs = race ? parseRaceTime(race[1]) : null;
  if (secs) { addMark(today, secs); return { kind: 'marca', msg: `🏁 5K en ${raceTime(secs)}` }; }
  // Para no olvidar: «he sacado el coche del taller con 45000 km».
  const d = parseDato(text, today);
  if (d) {
    saveDato(d);
    return { kind: 'dato', msg: `🔖 Apuntado: ${d.title}${d.km ? ` · ${d.km.toLocaleString('es-ES')} km` : ''}. Revísalo en «Para no olvidar».` };
  }
  // Gasto.
  const spent = text.match(/^(?:(?:apunta\s+)?(?:un\s+)?gasto(?:\s+de)?|(?:me\s+)?he\s+gastado|gast[eé]|he\s+pagado)\s*:?\s+(.+)$/i);
  const ex = spent && parseExpense(spent[1]);
  if (ex) {
    const p = parseTodo(ex.text || 'Gasto', today);
    const date = p.due && p.due <= today ? p.due : today;
    addExpense(ex.amount, p.text, date);
    return { kind: 'gasto', msg: `💶 Gasto: ${euros(ex.amount)}${p.text && p.text !== 'Gasto' ? ` en ${p.text.toLowerCase()}` : ''}` };
  }
  // Entreno.
  const train = text.match(/^entren(?:o|amiento)\s*:?\s+(.+)$/i);
  if (train) {
    const p = parseTodo(train[1], today);
    const date = p.due ?? today;
    const sport = sportOf(p.text);
    const info = sportInfo(sport);
    // «Series 6 x 800» → el título es solo «6 x 800».
    const rest = norm(p.text).startsWith(norm(info.label)) ? p.text.slice(info.label.length).replace(/^[\s:·-]+/, '') : p.text;
    const title = rest || undefined;
    saveWorkout({ date, sport, title });
    return { kind: 'entreno', msg: `${info.icon} Entreno ${when(date, today)}: ${title ?? info.label}` };
  }
  const p = parseTodo(text, today);
  if (!p.text) return null;
  // Con hora, es una cita.
  if (p.time) {
    const date = p.due ?? today;
    saveEvent({ title: p.text, date, start: p.time, kind: 'otro', remind: [60], personal: true });
    return { kind: 'cita', msg: `📅 Cita ${when(date, today)} a las ${p.time}: ${p.text}` };
  }
  addTodo(text, today, { personal: true });
  return { kind: 'tarea', msg: `✅ Tarea${p.due ? ` para ${when(p.due, today)}` : ''}: ${p.text}` };
}

/**
 * «Mi día» solo sale en el cuaderno que ya lo usa (el de su dueño): quien recibe la app para el cole no lo ve.
 * Se reconoce por sus datos propios, que solo se pueden crear desde «Mi día».
 */
export function hasMiDia(doc: Doc): boolean {
  return [doc.workouts, doc.expenses, doc.shopping].some((c) => Object.keys(c ?? {}).length > 0)
    || Object.keys(doc.settings ?? {}).some((id) => /^(habito_|cumple_|marca5k_|rutina_|menu-|presupuestos|dato_|entrenador$|objetivo-5k$)/.test(id));
}
