// «Mi día»: lo personal (no del cole). Entrenos, lista de la compra, citas, tareas y «apuntar lo que sea».
import { saveEvent } from './calendar';
import { live } from './grading';
import { addDays, weekday } from './planner';
import { getDoc, transact, uid } from './store';
import { addTodo, parseTodo, pendingTodos, sortTodos, updateTodo } from './todos';
import type { Doc, ShopItem, Sport, Todo, Workout } from './types';

export const SPORTS: { k: Sport; icon: string; label: string; re: RegExp }[] = [
  { k: 'series', icon: '🏃', label: 'Series', re: /series/ },
  { k: 'larga', icon: '🏃', label: 'Carrera larga', re: /carrera larga|tirada larga|rodaje largo/ },
  { k: 'carrera', icon: '🏃', label: 'Carrera', re: /carrera|correr|rodaje|trote/ },
  { k: 'gym', icon: '🏋️', label: 'Gym', re: /gym|gimnasio|pesas|fuerza|full ?body|pierna|tiron|empuje/ },
  { k: 'futbol', icon: '⚽', label: 'Fútbol', re: /futbol|partido/ },
  { k: 'descanso', icon: '😴', label: 'Descanso', re: /descanso|descansar/ },
  { k: 'otro', icon: '🤸', label: 'Otro', re: /comba|boxeo|bici|nadar|natacion|yoga/ },
];
export const sportInfo = (k: Sport) => SPORTS.find((s) => s.k === k) ?? SPORTS[SPORTS.length - 1];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const sportOf = (text: string): Sport => SPORTS.find((s) => s.re.test(norm(text)))?.k ?? 'otro';

// ---------- Entrenos ----------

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

export interface Captured { kind: 'compra' | 'entreno' | 'cita' | 'tarea'; msg: string }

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
