import { live } from './grading';
import { norm } from './notes';
import { getDoc, transact, uid } from './store';
import type { CheckItem, CheckMark, CheckState, Checklist, Doc, Student } from './types';

/** Estados por defecto de una casilla. Se cambian en cada lista. */
export const DEFAULT_STATES: CheckState[] = [
  { key: 'si', symbol: '✓', label: 'Sí', color: '#4caf50', done: true },
  { key: 'no', symbol: '✗', label: 'No', color: '#e53935' },
  { key: 'pend', symbol: '⏳', label: 'Pendiente', color: '#fb8c00' },
];

/** Listas rápidas para empezar. */
export const CHECKLIST_PRESETS: { name: string; items: string[]; steps?: boolean }[] = [
  { name: 'Autorizaciones', items: ['Uso de imagen', 'Salidas del entorno', 'Recogida'], steps: true },
  { name: 'Material', items: ['Libros', 'Estuche', 'Cuadernos'] },
  { name: 'Excursión', items: ['Autorización', 'Pagado'], steps: true },
  { name: 'Documentación', items: ['Ficha de datos', 'Foto'] },
];

export const listsOf = (doc: Doc, groupId: string) =>
  live(doc.checklists ?? {}).filter((l) => l.groupId === groupId).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

export const markId = (itemId: string, studentId: string) => `${itemId}|${studentId}`;
export const markOf = (doc: Doc, itemId: string, studentId: string): CheckMark | undefined => {
  const m = doc.checks?.[markId(itemId, studentId)];
  return m && !m._del ? m : undefined;
};
export const stateOf = (l: Checklist, key: string | null | undefined) => (key ? l.states.find((s) => s.key === key) : undefined);
/** Pasos por defecto de un papel que se da y se recoge. */
export const STEPS = ['Entregada', 'Devuelta'];
export const newItem = (name: string, date?: string, subs?: string[]): CheckItem =>
  ({ id: uid('ci'), name: name.trim(), ...(date ? { date } : {}), ...(subs?.length ? { subs } : {}) });

/** Columnas reales de una casilla: una, o una por paso (Entregada / Devuelta). */
export function columnsOf(it: CheckItem): { key: string; label: string; step: number }[] {
  return it.subs?.length ? it.subs.map((label, i) => ({ key: `${it.id}~${i}`, label, step: i })) : [{ key: it.id, label: '', step: 0 }];
}
const belongs = (markItem: string, itemId: string) => markItem === itemId || markItem.startsWith(`${itemId}~`);

export function createChecklist(groupId: string, name: string, items: string[] = [], id = uid('cl'), subs?: string[]): string {
  const order = listsOf(getDoc(), groupId).length;
  transact(`Nueva lista «${name}»`, (tx) => tx.put('checklists', {
    id, groupId, name: name.trim() || 'Lista', order,
    items: items.filter((i) => i.trim()).map((i) => newItem(i, undefined, subs)),
    states: DEFAULT_STATES.map((s) => ({ ...s })),
  } as Checklist));
  return id;
}

export function patchChecklist(id: string, patch: Partial<Checklist>, label = 'Cambiar la lista') {
  transact(label, (tx) => tx.patch('checklists', id, patch));
}

export function removeChecklist(id: string) {
  transact('Borrar la lista', (tx) => {
    for (const m of live(getDoc().checks ?? {})) if (m.listId === id) tx.remove('checks', m.id);
    tx.remove('checklists', id);
  });
}

export function addItem(listId: string, name: string, date?: string, subs?: string[]): string {
  const l = getDoc().checklists[listId];
  const it = newItem(name, date, subs);
  patchChecklist(listId, { items: [...l.items, it] }, `Nueva casilla «${it.name}»`);
  return it.id;
}

export function updateItem(listId: string, itemId: string, patch: Partial<CheckItem>) {
  const doc = getDoc();
  const l = doc.checklists[listId];
  const old = l.items.find((i) => i.id === itemId);
  const next = l.items.map((i) => {
    if (i.id !== itemId) return i;
    const n = { ...i, ...patch };
    if (!n.subs?.length) delete n.subs;
    if (!n.date) delete n.date;
    return n;
  });
  const now = next.find((i) => i.id === itemId)!;
  transact('Cambiar la casilla', (tx) => {
    // Al pasar de casilla simple a pasos (o al revés), las marcas pasan al primer paso; las de pasos quitados se borran.
    const had = old?.subs?.length ?? 0, has = now.subs?.length ?? 0;
    for (const m of live(doc.checks ?? {})) {
      if (!belongs(m.itemId, itemId)) continue;
      const step = m.itemId.includes('~') ? Number(m.itemId.split('~')[1]) : 0;
      let to: string | null = has ? (step < has ? `${itemId}~${step}` : null) : (step === 0 ? itemId : null);
      if (!had && has) to = `${itemId}~0`;
      if (to === m.itemId) continue;
      tx.remove('checks', m.id);
      if (to) tx.put('checks', { ...m, id: markId(to, m.studentId), itemId: to });
    }
    tx.patch('checklists', listId, { items: next });
  });
}

export function moveItem(listId: string, itemId: string, dir: -1 | 1) {
  const items = [...getDoc().checklists[listId].items];
  const i = items.findIndex((x) => x.id === itemId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return;
  [items[i], items[j]] = [items[j], items[i]];
  patchChecklist(listId, { items }, 'Mover la casilla');
}

export function removeItem(listId: string, itemId: string) {
  const l = getDoc().checklists[listId];
  transact('Quitar la casilla', (tx) => {
    for (const m of live(getDoc().checks ?? {})) if (belongs(m.itemId, itemId)) tx.remove('checks', m.id);
    tx.patch('checklists', listId, { items: l.items.filter((i) => i.id !== itemId) });
  });
}

export function setMark(listId: string, itemId: string, studentId: string, value: string | null, note?: string | null) {
  const id = markId(itemId, studentId);
  const old = markOf(getDoc(), itemId, studentId);
  const n = note === undefined ? old?.note : note || undefined;
  transact('Marcar casilla', (tx) => {
    if (value === null && !n) { if (old) tx.remove('checks', id); return; }
    tx.put('checks', { id, listId, itemId, studentId, value, ...(n ? { note: n } : {}) } as CheckMark);
  });
}

/** Siguiente estado al tocar: vacío → estado 1 → … → vacío. */
export function nextState(l: Checklist, current: string | null | undefined): string | null {
  const seq = [null, ...l.states.map((s) => s.key)];
  const i = seq.indexOf(current ?? null);
  return seq[(i + 1) % seq.length];
}

/** Pone un estado a toda la clase en una casilla (por defecto solo a los que están vacíos). */
export function fillItem(listId: string, itemId: string, students: Student[], value: string | null, onlyEmpty = true) {
  const doc = getDoc();
  transact('Marcar a toda la clase', (tx) => {
    for (const s of students) {
      const old = markOf(doc, itemId, s.id);
      if (onlyEmpty && old?.value) continue;
      const id = markId(itemId, s.id);
      if (value === null && !old?.note) { if (old) tx.remove('checks', id); continue; }
      tx.put('checks', { id, listId, itemId, studentId: s.id, value, ...(old?.note ? { note: old.note } : {}) } as CheckMark);
    }
  });
}

/**
 * Recuento de una columna: cuántos «hecho» y quién falta.
 * En un paso que no es el primero (Devuelta), solo cuentan los que tienen hecho el paso anterior (a quien se le entregó).
 */
export function itemSummary(doc: Doc, l: Checklist, itemId: string, students: Student[]) {
  const doneKeys = new Set(l.states.filter((s) => s.done).map((s) => s.key));
  const [base, stepS] = itemId.split('~');
  const step = stepS ? Number(stepS) : 0;
  if (step > 0) students = students.filter((s) => doneKeys.has(markOf(doc, `${base}~${step - 1}`, s.id)?.value ?? ''));
  const by: Record<string, number> = {};
  const missing: Student[] = [];
  for (const s of students) {
    const v = markOf(doc, itemId, s.id)?.value;
    if (v) by[v] = (by[v] ?? 0) + 1;
    if (!v || !doneKeys.has(v)) missing.push(s);
  }
  return { done: students.length - missing.length, total: students.length, by, missing };
}

export const findList = (doc: Doc, groupId: string, name: string) =>
  listsOf(doc, groupId).find((l) => norm(l.name) === norm(name.trim()));
export const findItem = (l: Checklist, name: string) => l.items.find((i) => norm(i.name) === norm(name.trim()));
/** Columna de un paso por nombre («entregada», «devuelta»); sin paso, la primera. */
export function stepKey(it: CheckItem, paso?: string): string | null {
  const cols = columnsOf(it);
  if (!paso) return cols[0].key;
  const w = norm(paso.trim()).replace(/s$/, '');
  return cols.find((c) => { const n = norm(c.label); return n === w || n.startsWith(w) || w.startsWith(n.slice(0, 5)); })?.key ?? null;
}
/** Estado por nombre, símbolo o clave («sí», «✓», «pendiente»…). */
export function findState(l: Checklist, word: string | undefined): CheckState | undefined {
  if (!word) return l.states.find((s) => s.done) ?? l.states[0];
  const w = norm(word.trim());
  return l.states.find((s) => s.key === w || s.symbol === word.trim() || norm(s.label) === w || norm(s.label).split(/[\s/]+/).includes(w));
}
