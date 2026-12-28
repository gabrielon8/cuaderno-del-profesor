// Lista de tareas del maestro: alta rápida en lenguaje normal («llamar a la familia
// de Leo mañana a las 9 !»), grupos por urgencia y aviso opcional en el móvil
// (un evento en Google Calendar con aviso, que se quita al marcar la tarea como hecha).
import { live } from './grading';
import { addDays, weekday } from './planner';
import { getDoc, transact, uid, type Tx } from './store';
import type { CalEvent, Doc, Todo } from './types';

export interface ParsedTodo { text: string; due?: string; time?: string; important?: boolean }

const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n: number) => String(n).padStart(2, '0');
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Año de una fecha día/mes sin año: la próxima vez que llegue, salvo que haya pasado hace
 *  menos de dos meses (entonces es una tarea atrasada de este año). */
function nextDate(day: number, month: number, year: number | undefined, today: string): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  let y = year ?? Number(today.slice(0, 4));
  if (y < 100) y += 2000;
  let d = `${y}-${pad(month)}-${pad(day)}`;
  if (!year && d < addDays(today, -60)) d = `${y + 1}-${pad(month)}-${pad(day)}`;
  return d;
}

/** Saca fecha, hora y «importante» del texto escrito. Lo que reconoce se quita del texto. */
export function parseTodo(input: string, today: string): ParsedTodo {
  let t = ` ${input.trim()} `;
  const out: ParsedTodo = { text: '' };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean) => {
    const m = norm(t).match(re);
    if (m && m.index !== undefined && fn(m)) t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
  };
  // Importante: «!» suelto o al final de una palabra, «urgente», «importante».
  take(/\s!+(?=\s)|\s(urgente|importante)(?=[\s.,]|$)/, () => (out.important = true));
  if (/!\s*$/.test(t)) { out.important = true; t = t.replace(/!+\s*$/, ' '); }
  // Hora: «a las 9», «a las 9:30», «9:30», «9h».
  take(/\s(a las?\s+)?(\d{1,2})(?::|\.|h)(\d{2})?(?=[\s.,]|$)|\sa las?\s+(\d{1,2})(?=[\s.,]|$)/, (m) => {
    const h = Number(m[2] ?? m[4]), min = Number(m[3] ?? 0);
    if (h > 23 || min > 59) return false;
    out.time = `${pad(h)}:${pad(min)}`; return true;
  });
  // Fecha.
  take(/\s(para\s+)?(el\s+)?pasado manana(?=[\s.,]|$)/, () => ((out.due = addDays(today, 2)), true));
  if (!out.due) take(/\s(para\s+)?(manana)(?=[\s.,]|$)/, () => ((out.due = addDays(today, 1)), true));
  if (!out.due) take(/\s(para\s+)?(hoy|esta tarde|esta manana)(?=[\s.,]|$)/, () => ((out.due = today), true));
  if (!out.due) take(/\s(para\s+)?(el\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=[\s.,]|$)/, (m) => {
    const d = nextDate(Number(m[3]), Number(m[4]), m[5] ? Number(m[5]) : undefined, today);
    return !!d && !!(out.due = d);
  });
  if (!out.due) take(new RegExp(`\\s(para\\s+)?(el\\s+)?(?:dia\\s+)?(\\d{1,2})\\s+de\\s+(${MONTHS.join('|')})(?:\\s+de\\s+(\\d{4}))?(?=[\\s.,]|$)`), (m) => {
    const d = nextDate(Number(m[3]), MONTHS.indexOf(m[4]) + 1, m[5] ? Number(m[5]) : undefined, today);
    return !!d && !!(out.due = d);
  });
  if (!out.due) take(new RegExp(`\\s(para\\s+)?(el\\s+)?(proximo\\s+|este\\s+)?(${DAYS.map(norm).join('|')})(\\s+que viene)?(?=[\\s.,]|$)`), (m) => {
    const target = DAYS.map(norm).indexOf(m[4]) + 1;
    let diff = (target - weekday(today) + 7) % 7;
    if (diff === 0) diff = 7;
    out.due = addDays(today, diff); return true;
  });
  if (!out.due) take(/\s(para\s+)?(la\s+)?semana que viene(?=[\s.,]|$)/, () => ((out.due = addDays(today, 8 - weekday(today))), true));
  // «el día 24», «día 24», o «el 24» si no va seguido de más texto («navidad el 24 a las 17:00»).
  if (!out.due) take(/\s(para\s+)?(?:(?:el\s+)?dia\s+(\d{1,2})(?=[\s.,]|$)|el\s+(\d{1,2})(?=\s*$|\s*[.,]|\s{2}))/, (m) => {
    const day = Number(m[2] ?? m[3]);
    if (day < 1 || day > 31) return false;
    let y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
    for (let i = 0; i < 3; i++) {
      const d = new Date(Date.UTC(y, mo - 1, day));
      const iso = d.toISOString().slice(0, 10);
      if (d.getUTCDate() === day && iso >= today) { out.due = iso; return true; }
      if (++mo > 12) { mo = 1; y++; }
    }
    return false;
  });
  out.text = t.replace(/\s+/g, ' ').replace(/\s+([.,])/g, '$1').trim().replace(/[,.]$/, '');
  out.text = out.text.charAt(0).toUpperCase() + out.text.slice(1);
  return out;
}

export type Bucket = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'someday';
export const BUCKETS: { k: Bucket; label: string; color: string; bg: string }[] = [
  { k: 'overdue', label: 'Atrasadas', color: '#b71c1c', bg: '#fde2e2' },
  { k: 'today', label: 'Hoy', color: '#b45309', bg: '#ffe8cc' },
  { k: 'tomorrow', label: 'Mañana', color: '#7a5d00', bg: '#fff4b8' },
  { k: 'week', label: 'Próximos 7 días', color: '#1d4f91', bg: '#dbe8fb' },
  { k: 'later', label: 'Más adelante', color: '#455a64', bg: '#eceff1' },
  { k: 'someday', label: 'Sin fecha', color: '#455a64', bg: '#f5f5f5' },
];

export function bucketOf(t: Todo, today: string): Bucket {
  if (!t.due) return 'someday';
  if (t.due < today) return 'overdue';
  if (t.due === today) return 'today';
  if (t.due === addDays(today, 1)) return 'tomorrow';
  if (t.due <= addDays(today, 7)) return 'week';
  return 'later';
}

/** Tareas pendientes del cole (las de «Mi día» van aparte). */
export const pendingTodos = (doc: Doc) => live(doc.todos).filter((t) => !t.done && !t.personal);

/** Orden dentro de un grupo: importantes primero, luego por fecha y hora, luego por orden de alta. */
export function sortTodos(list: Todo[]): Todo[] {
  return [...list].sort((a, b) => Number(!!b.important) - Number(!!a.important)
    || (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || a.order - b.order);
}

/** Cuántas atrasadas y para hoy (lo que sale en el contador de arriba). */
export function urgentCount(doc: Doc, today: string): { overdue: number; today: number } {
  let overdue = 0, td = 0;
  for (const t of pendingTodos(doc)) { const b = bucketOf(t, today); if (b === 'overdue') overdue++; else if (b === 'today') td++; }
  return { overdue, today: td };
}

// ---------- Aviso en el móvil (evento de Google Calendar) ----------

export const todoEventId = (todoId: string) => `ev_t_${todoId}`;
const plus15 = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); const x = h * 60 + m + 15; return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`; };

/** Crea, cambia o quita el evento de aviso de una tarea, según cómo esté. */
export function syncPhoneEvent(tx: Tx, t: Todo) {
  const id = todoEventId(t.id);
  const want = t.phone && t.due && !t.done;
  if (!want) { if (tx.get('events', id)) tx.remove('events', id); return; }
  const start = t.time ?? '08:00';
  const ev: Omit<CalEvent, '_ts' | '_dev' | '_del'> = {
    id, title: `✅ ${t.text}`, date: t.due!, start, endTime: plus15(start), kind: 'otro', remind: [0],
    notes: 'Tarea del Cuaderno del profesor. Márcala como hecha en la app y este aviso se quita solo.',
    ...(t.notebookId ? { notebookId: t.notebookId } : {}), ...(t.groupId ? { groupId: t.groupId } : {}),
  };
  const cur = tx.get('events', id) as CalEvent | undefined;
  if (cur && cur.title === ev.title && cur.date === ev.date && cur.start === ev.start) return;
  tx.put('events', ev as CalEvent);
}

// ---------- Acciones ----------

export function addTodo(input: string, today: string, extra: Partial<Pick<Todo, 'notebookId' | 'groupId' | 'phone' | 'id' | 'personal' | 'focus'>> = {}): string | null {
  const p = parseTodo(input, today);
  if (!p.text) return null;
  const id = extra.id ?? uid('td_');
  const order = Math.max(0, ...live(getDoc().todos).map((t) => t.order + 1));
  transact(`Nueva tarea «${p.text}»`, (tx) => {
    const t: Todo = { id, text: p.text, order, ...(p.due ? { due: p.due } : {}), ...(p.time ? { time: p.time } : {}),
      ...(p.important ? { important: true } : {}), ...extra } as Todo;
    // Con hora puesta, se entiende que quiere el aviso.
    if (p.time && p.due && extra.phone === undefined) t.phone = true;
    tx.put('todos', t);
    syncPhoneEvent(tx, t);
  });
  return id;
}

export function updateTodo(id: string, patch: Partial<Omit<Todo, 'id' | 'order'>>) {
  transact('Editar tarea', (tx) => {
    const cur = tx.get('todos', id) as Todo | undefined;
    if (!cur) return;
    const next = { ...cur, ...patch } as Todo;
    for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (next as any)[k];
    tx.put('todos', next);
    syncPhoneEvent(tx, next);
  });
}

export function toggleTodo(id: string, today: string) {
  const t = getDoc().todos[id];
  if (!t) return;
  updateTodo(id, t.done ? { done: undefined, doneOn: undefined } : { done: true, doneOn: today });
}

export function removeTodo(id: string) {
  transact('Borrar tarea', (tx) => {
    tx.remove('todos', id);
    if (tx.get('events', todoEventId(id))) tx.remove('events', todoEventId(id));
  });
}

/** Quita de la lista las tareas hechas antes de hoy (se pueden recuperar con ↶). */
export function clearDone(today: string): number {
  const old = live(getDoc().todos).filter((t) => t.done && (t.doneOn ?? '') < today);
  if (old.length) transact('Limpiar tareas hechas', (tx) => old.forEach((t) => tx.remove('todos', t.id)));
  return old.length;
}
