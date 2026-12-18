import { get, set } from 'idb-keyval';
import { useSyncExternalStore } from 'react';
import { mergeDocs, validateDoc } from './merge';
import { COLLECTIONS, emptyDoc, type CollectionName, type Collections, type Doc } from './types';

type Rec<C extends CollectionName> = Collections[C][string];
type Data<C extends CollectionName> = Omit<Rec<C>, '_ts' | '_dev' | '_del'>;

interface Change { c: CollectionName; id: string; before: any; after: any }
interface Entry { label: string; changes: Change[] }

const DB_KEY = 'cuaderno-doc';
const BACKUPS_KEY = 'cuaderno-backups';
const MAX_UNDO = 200;

let cachedDevice: string | undefined;
export function deviceId(): string {
  if (cachedDevice) return cachedDevice;
  let id: string | null = null;
  try { id = globalThis.localStorage?.getItem('cuaderno-device') ?? null; } catch { /* sin almacenamiento */ }
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2, 10);
    try { globalThis.localStorage?.setItem('cuaderno-device', id); } catch { /* sin almacenamiento */ }
  }
  return (cachedDevice = id);
}

export const uid = (prefix = '') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let doc: Doc = emptyDoc();
let undoStack: Entry[] = [];
let redoStack: Entry[] = [];
let lastTs = 0;
const listeners = new Set<() => void>();
let snapshot = { doc, canUndo: false, canRedo: false, undoLabel: '', redoLabel: '' };

/** Marca de tiempo estrictamente creciente en este dispositivo. */
function stamp(): number {
  lastTs = Math.max(Date.now(), lastTs + 1);
  return lastTs;
}

function emit() {
  snapshot = {
    doc,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoLabel: undoStack.at(-1)?.label ?? '',
    redoLabel: redoStack.at(-1)?.label ?? '',
  };
  listeners.forEach((l) => l());
  schedulePersist();
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
function schedulePersist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => set(DB_KEY, doc).catch((e) => console.error('No se pudo guardar', e)), 300);
}

function writeRaw(changes: Change[], useAfter: boolean) {
  const dev = deviceId();
  const touched = new Set<CollectionName>();
  for (const ch of changes) touched.add(ch.c);
  const next: Doc = { ...doc };
  for (const c of touched) next[c] = { ...doc[c] } as any;
  for (const ch of changes) {
    const val = useAfter ? ch.after : ch.before;
    const ts = stamp();
    const coll = next[ch.c] as Record<string, any>;
    if (val === undefined) {
      // No existía: se borra lógicamente para que el borrado se sincronice.
      if (coll[ch.id]) coll[ch.id] = { ...coll[ch.id], _ts: ts, _dev: dev, _del: true };
    } else {
      const { _del, ...rest } = val;
      coll[ch.id] = { ...rest, ...(_del ? { _del } : {}), _ts: ts, _dev: dev };
    }
  }
  doc = next;
}

export class Tx {
  changes: Change[] = [];
  private cur(c: CollectionName, id: string) {
    const r = (doc[c] as any)[id];
    return r && !r._del ? r : undefined;
  }
  private push(c: CollectionName, id: string, after: any) {
    const before = this.cur(c, id);
    this.changes.push({ c, id, before, after });
    writeRaw([{ c, id, before, after }], true);
  }
  put<C extends CollectionName>(c: C, rec: Data<C>) {
    this.push(c, (rec as any).id, { ...rec });
  }
  patch<C extends CollectionName>(c: C, id: string, partial: Partial<Data<C>>) {
    const before = this.cur(c, id);
    if (!before) return;
    const { _ts, _dev, ...rest } = before;
    this.push(c, id, { ...rest, ...partial });
  }
  remove(c: CollectionName, id: string) {
    const before = this.cur(c, id);
    if (!before) return;
    const { _ts, _dev, ...rest } = before;
    this.push(c, id, { ...rest, _del: true });
  }
  get<C extends CollectionName>(c: C, id: string): Rec<C> | undefined {
    return this.cur(c, id);
  }
}

/** Agrupa cambios en un solo paso de deshacer. */
/** `auto`: cambio hecho solo por la app (p. ej. una tarea de una regla de vigilancia): no entra en deshacer. */
export function transact(label: string, fn: (tx: Tx) => void, opts?: { auto?: boolean }) {
  const tx = new Tx();
  fn(tx);
  if (!tx.changes.length) return;
  if (!opts?.auto) {
    undoStack.push({ label, changes: tx.changes });
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack = [];
  }
  emit();
  localChanged();
}

export function undo() {
  const e = undoStack.pop();
  if (!e) return;
  writeRaw([...e.changes].reverse(), false);
  redoStack.push(e);
  emit();
  localChanged();
}

export function redo() {
  const e = redoStack.pop();
  if (!e) return;
  writeRaw(e.changes, true);
  undoStack.push(e);
  emit();
  localChanged();
}

export const getDoc = () => doc;

export function useStore() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => snapshot,
  );
}

export async function loadFromDisk() {
  const saved = await get(DB_KEY);
  if (saved) {
    try {
      doc = validateDoc(saved);
    } catch (e) {
      // Nunca pisar datos que no se entienden: se apartan antes de seguir.
      await set(`${DB_KEY}-ilegible-${Date.now()}`, saved);
      throw e;
    }
  }
  for (const c of COLLECTIONS) for (const r of Object.values<any>(doc[c])) lastTs = Math.max(lastTs, r._ts);
  emit();
}

/** Fusiona otra copia (de Drive, de un archivo o de Claude). No entra en deshacer. */
/** Devuelve true si la otra copia traía algo nuevo. Deshacer sigue funcionando sobre los cambios propios. */
export function mergeIn(other: Doc): boolean {
  const merged = mergeDocs(doc, validateDoc(other));
  let changed = false;
  for (const c of COLLECTIONS) {
    const a = doc[c] as Record<string, any>, b = merged[c] as Record<string, any>;
    for (const id in b) {
      if (a[id] !== b[id]) { changed = true; lastTs = Math.max(lastTs, b[id]._ts); }
    }
  }
  if (!changed) return false;
  doc = merged;
  emit();
  return true;
}

/** Cuenta los cambios hechos en este dispositivo (para saber si hay algo pendiente de subir). */
let localVersion = 0;
export const getLocalVersion = () => localVersion;
const localListeners = new Set<() => void>();
export function onLocalChange(l: () => void) { localListeners.add(l); return () => localListeners.delete(l); }
function localChanged() { localVersion++; localListeners.forEach((l) => l()); }

/** Sustituye todo (restaurar copia). */
export function replaceAll(other: Doc) {
  // Al restaurar, todo se marca como recién escrito para que gane en la sincronización.
  const d = validateDoc(other);
  const dev = deviceId();
  for (const c of COLLECTIONS) {
    for (const r of Object.values<any>(d[c])) { r._ts = stamp(); r._dev = dev; }
    // Lo que no estaba en la copia se marca como borrado, para que la sincronización no lo traiga de vuelta.
    for (const [id, r] of Object.entries<any>(doc[c])) {
      if (!(d[c] as any)[id] && !r._del) (d[c] as any)[id] = { ...r, _del: true, _ts: stamp(), _dev: dev };
    }
  }
  doc = d;
  undoStack = [];
  redoStack = [];
  emit();
  localChanged();
}

export function exportDoc(): Doc {
  return { ...doc, exportedAt: new Date().toISOString() };
}

/** Copias locales en IndexedDB: una por día, se guardan las 30 últimas. */
export async function localBackup() {
  const n = new Date();
  const day = new Date(n.getTime() - n.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const list: { day: string; doc: Doc }[] = (await get(BACKUPS_KEY)) ?? [];
  const rest = list.filter((b) => b.day !== day);
  rest.push({ day, doc: exportDoc() });
  await set(BACKUPS_KEY, rest.slice(-30));
}

export async function listLocalBackups(): Promise<{ day: string; doc: Doc }[]> {
  return (await get(BACKUPS_KEY)) ?? [];
}

/** Solo para pruebas. */
export function __reset(d: Doc = emptyDoc()) {
  doc = d; undoStack = []; redoStack = []; lastTs = 0; emit();
}
