// Sincronización en los dos sentidos con Google Tasks, en una lista «Cuaderno».
// Así las tareas salen en el widget de Google Tasks del móvil (y, las que tienen fecha,
// en Google Calendar). Lo que se tache o se apunte en el móvil llega a la app.
//
//  1. Baja las tareas de la lista que cambiaron desde la última vez y las fusiona:
//     gana el cambio más reciente.
//  2. Sube las tareas de la app que cambiaron desde la última subida en ESTE dispositivo.
//
// Google pone el id de cada tarea, así que la app lo guarda en la tarea (gtaskId) y los
// demás dispositivos lo reciben por Drive. Si dos dispositivos suben la misma tarea a la
// vez, al bajar se enlazan por título y fecha en vez de duplicarse.
import { useSyncExternalStore } from 'react';
import { live } from '../model/grading';
import { getDoc, mergeIn, uid } from '../model/store';
import { emptyDoc, type Todo } from '../model/types';

const API = 'https://tasks.googleapis.com/tasks/v1';
export const LIST_NAME = 'Mi día';

export interface GTask {
  id: string; title?: string; notes?: string; due?: string; status?: 'needsAction' | 'completed';
  completed?: string; deleted?: boolean; hidden?: boolean; updated?: string;
}
export interface TaskList { id: string; title: string }

export interface TasksApi {
  lists(): Promise<TaskList[]>;
  createList(title: string): Promise<TaskList>;
  removeList(listId: string): Promise<void>;
  list(listId: string, updatedMin?: string): Promise<GTask[]>;
  insert(listId: string, body: object): Promise<GTask>;
  patch(listId: string, id: string, body: object): Promise<GTask>;
  remove(listId: string, id: string): Promise<void>;
}

export class TasksError extends Error {
  constructor(message: string, public status: number, public reason = '') { super(message); }
}

export function restTasks(getToken: () => Promise<string>): TasksApi {
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await getToken();
    const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!res.ok) {
      let msg = res.statusText, reason = '';
      try { const j = await res.json(); msg = j.error?.message ?? msg; reason = j.error?.errors?.[0]?.reason ?? j.error?.status ?? ''; } catch { /* sin cuerpo */ }
      throw new TasksError(`Google Tasks: ${msg}`, res.status, reason);
    }
    return res;
  }
  const tasks = (l: string) => `${API}/lists/${encodeURIComponent(l)}/tasks`;
  return {
    async lists() {
      const out: TaskList[] = [];
      let page = '';
      do {
        const r = await (await call(`${API}/users/@me/lists?maxResults=100${page ? `&pageToken=${page}` : ''}`)).json();
        out.push(...(r.items ?? []));
        page = r.nextPageToken ?? '';
      } while (page);
      return out;
    },
    async createList(title) {
      return (await call(`${API}/users/@me/lists`, { method: 'POST', body: JSON.stringify({ title }) })).json();
    },
    async removeList(listId) {
      await call(`${API}/users/@me/lists/${encodeURIComponent(listId)}`, { method: 'DELETE' });
    },
    async list(listId, updatedMin) {
      const out: GTask[] = [];
      let page = '';
      do {
        const qs = new URLSearchParams({ showCompleted: 'true', showHidden: 'true', showDeleted: 'true', maxResults: '100' });
        if (updatedMin) qs.set('updatedMin', updatedMin);
        if (page) qs.set('pageToken', page);
        const r = await (await call(`${tasks(listId)}?${qs}`)).json();
        out.push(...(r.items ?? []));
        page = r.nextPageToken ?? '';
      } while (page);
      return out;
    },
    async insert(listId, body) {
      return (await call(tasks(listId), { method: 'POST', body: JSON.stringify(body) })).json();
    },
    async patch(listId, id, body) {
      return (await call(`${tasks(listId)}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) })).json();
    },
    async remove(listId, id) {
      await call(`${tasks(listId)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
  };
}

// ---------- Conversión ----------

const STAR = '⭐ ';

/** Lo que se manda a Google. Las importantes llevan ⭐ delante para verlas en el widget. */
export function todoToGoogle(t: Todo): object {
  const doc = getDoc();
  const nb = t.notebookId ? doc.notebooks[t.notebookId] : undefined;
  const group = nb ? doc.groups[nb.groupId] : undefined;
  const notes = [nb && `${nb.subject}${group ? ` · ${group.name}` : ''}`, t.time && `Hora: ${t.time}`].filter(Boolean).join('\n');
  return {
    title: (t.important ? STAR : '') + t.text,
    notes: notes || null,
    due: t.due ? `${t.due}T00:00:00.000Z` : null,
    status: t.done ? 'completed' : 'needsAction',
    completed: t.done ? `${t.doneOn ?? new Date().toISOString().slice(0, 10)}T12:00:00.000Z` : null,
  };
}

/** Lo que llega de Google, sobre la tarea que ya había (si la había). */
export function todoFromGoogle(g: GTask, base?: Todo): Omit<Todo, '_ts' | '_dev' | '_del'> | null {
  if (g.deleted) return null;
  const raw = (g.title ?? '').trim();
  if (!raw && !base) return null;
  const important = raw.startsWith(STAR.trim());
  const text = important ? raw.slice(STAR.trim().length).trim() : raw;
  const done = g.status === 'completed';
  const { _ts, _dev, _del, ...b } = (base ?? {}) as Todo;
  const out: any = { ...b, personal: true, id: base?.id ?? uid('td_'), order: base?.order ?? 0, text: text || base!.text, gtaskId: g.id };
  if (g.due) out.due = g.due.slice(0, 10); else delete out.due;
  if (important) out.important = true; else delete out.important;
  if (done) { out.done = true; out.doneOn = base?.done ? base.doneOn : (g.completed ?? new Date().toISOString()).slice(0, 10); }
  else { delete out.done; delete out.doneOn; }
  // Sin fecha no puede haber aviso en el móvil.
  if (!out.due) delete out.phone;
  return out;
}

const sameTodo = (a: Todo, b: Omit<Todo, '_ts' | '_dev' | '_del'>) =>
  a.text === b.text && (a.due ?? '') === (b.due ?? '') && !!a.important === !!b.important && !!a.done === !!b.done && a.gtaskId === b.gtaskId;

// ---------- Estado de este dispositivo ----------

export interface TasksSettings { on: boolean; listId?: string }
export interface TasksMeta { listId?: string; lastPull?: string; synced: Record<string, number> }
const KEY = 'midia-gtasks';
const META_KEY = 'midia-gtasks-meta';
const read = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) ?? '{}') }; } catch { return d; } };
const write = (k: string, v: object) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
export const loadTasksSettings = (): TasksSettings => read(KEY, { on: false });
export const saveTasksSettings = (s: TasksSettings) => write(KEY, s);
export const loadTasksMeta = (): TasksMeta => read(META_KEY, { synced: {} });
export const saveTasksMeta = (m: TasksMeta) => write(META_KEY, m);

/** La lista «Cuaderno»: la que ya se usaba, una que se llame así o una nueva. */
async function ensureList(api: TasksApi, wanted?: string): Promise<string> {
  const lists = await api.lists();
  if (wanted && lists.some((l) => l.id === wanted)) return wanted;
  const found = lists.find((l) => l.title.trim().toLowerCase() === LIST_NAME.toLowerCase());
  return found ? found.id : (await api.createList(LIST_NAME)).id;
}

// ---------- Una pasada ----------

export interface TasksResult { pulled: number; pushed: number; removed: number; meta: TasksMeta }

export async function syncTasksOnce(api: TasksApi, meta: TasksMeta = loadTasksMeta(), now = Date.now()): Promise<TasksResult> {
  const listId = meta.listId ?? await ensureList(api, loadTasksSettings().listId);
  // Lista nueva o cambiada: se baja entera y se vuelve a subir todo.
  const fresh = listId !== meta.listId;
  const synced = fresh ? {} : { ...meta.synced };
  const startedAt = new Date(now - 2 * 60e3).toISOString(); // margen por relojes desajustados

  // 1. Bajar.
  let items: GTask[];
  try {
    items = await api.list(listId, fresh ? undefined : meta.lastPull);
  } catch (e: any) {
    if (e?.status === 404) { saveTasksMeta({ synced: {} }); throw new TasksError('La lista «Mi día» ya no existe en Google Tasks; se creará otra en la siguiente sincronización.', 404); }
    throw e;
  }
  // En una pasada completa (lista nueva, otro dispositivo o «Rehacer») lo borrado en Google no cuenta:
  // si no, al rehacer la lista se borrarían también las tareas de la app.
  if (fresh) items = items.filter((g) => !g.deleted);
  const inGoogle = new Set(items.filter((g) => !g.deleted).map((g) => g.id));
  const doc = getDoc();
  const todos = live(doc.todos);
  const byG = new Map(Object.values(doc.todos).filter((t) => t.gtaskId).map((t) => [t.gtaskId!, t]));
  const incoming = emptyDoc();
  let ts = Math.max(now, ...Object.values(doc.todos).map((r) => r._ts + 1));
  let order = Math.max(0, ...todos.map((t) => t.order + 1));
  let pulled = 0, removed = 0;
  for (const g of items) {
    let local = byG.get(g.id);
    // Sin enlazar: ¿la subió otro dispositivo mientras aquí también estaba sin subir?
    if (!local && !g.deleted) {
      const p = todoFromGoogle(g);
      const free = (t: Todo) => !t.gtaskId && !Object.values(incoming.todos).some((x) => x.id === t.id);
      const twin = p ? (todos.find((t) => free(t) && t.text === p.text && (t.due ?? '') === (p.due ?? ''))
        ?? todos.find((t) => free(t) && t.text === p.text)) : undefined;
      if (twin) {
        incoming.todos[twin.id] = { ...twin, gtaskId: g.id, _ts: ts, _dev: 'gtasks' };
        synced[twin.id] = ts++; pulled++;
        continue;
      }
      // Copia repetida en Google de una tarea que ya está enlazada con otra: se quita de Google.
      const dup = p ? todos.find((t) => t.gtaskId && t.gtaskId !== g.id && t.text === p.text && inGoogle.has(t.gtaskId)) : undefined;
      if (dup) {
        try { await api.remove(listId, g.id); removed++; } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
        inGoogle.delete(g.id);
        continue;
      }
    }
    const gUpdated = g.updated ? Date.parse(g.updated) : now;
    if (local && local._ts > gUpdated && synced[local.id] !== local._ts) continue; // gana la app
    const data = todoFromGoogle(g, local && !local._del ? local : undefined);
    if (!data) {
      if (local && !local._del) { incoming.todos[local.id] = { ...local, _del: true, _ts: ts, _dev: 'gtasks' }; synced[local.id] = ts++; pulled++; }
      continue;
    }
    if (local?._del) continue; // borrada en la app: se borra en Google en el paso 2
    if (!local) data.order = order++;
    if (local && sameTodo(local, data)) { synced[local.id] = local._ts; continue; }
    incoming.todos[data.id] = { ...data, _ts: ts, _dev: 'gtasks' } as Todo;
    synced[data.id] = ts++; pulled++;
  }
  if (pulled) mergeIn({ ...incoming, schema: emptyDoc().schema });

  // 2. Subir.
  let pushed = 0;
  const links = emptyDoc();
  for (const t of Object.values(getDoc().todos)) {
    if (synced[t.id] === t._ts) continue;
    if (t._dev === 'gtasks' && !fresh) { synced[t.id] = t._ts; continue; } // ya está en Google
    if (t._del) {
      if (t.gtaskId) {
        try { await api.remove(listId, t.gtaskId); removed++; } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
      }
      synced[t.id] = t._ts;
      continue;
    }
    const body = todoToGoogle(t);
    let gid = t.gtaskId;
    // En una pasada completa se reutiliza la tarea de Google si sigue ahí (si no, saldría repetida).
    if (gid && (!fresh || inGoogle.has(gid))) {
      try { await api.patch(listId, gid, body); } catch (e: any) { if (e?.status !== 404) throw e; gid = undefined; }
    } else gid = undefined;
    if (!gid) {
      const created = await api.insert(listId, body);
      links.todos[t.id] = { ...t, gtaskId: created.id, _ts: ts, _dev: 'gtasks' };
      synced[t.id] = ts++;
    } else synced[t.id] = t._ts;
    pushed++;
  }
  if (Object.keys(links.todos).length) mergeIn({ ...links, schema: emptyDoc().schema });

  // 3. Limpieza: en Google, copias que la app no tiene enlazadas (repetidas de una tarea que ya está,
  // o de una tarea borrada en la app). Se mira la lista entera, no solo lo cambiado.
  const all = getDoc().todos;
  const full = (await api.list(listId)).filter((g) => !g.deleted);
  const alive = new Set(full.map((g) => g.id));
  const linkedLive = new Map<string, Todo>(), linkedDead = new Set<string>();
  for (const t of Object.values(all)) if (t.gtaskId) { if (t._del) linkedDead.add(t.gtaskId); else linkedLive.set(t.gtaskId, t); }
  const liveTexts = new Set([...linkedLive.entries()].filter(([gid]) => alive.has(gid)).map(([, t]) => t.text));
  for (const g of full) {
    if (linkedLive.has(g.id)) continue;
    const p = todoFromGoogle(g);
    if (linkedDead.has(g.id) || (p && liveTexts.has(p.text))) {
      try { await api.remove(listId, g.id); removed++; } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
    }
  }
  for (const id of Object.keys(synced)) if (!all[id]) delete synced[id];
  return { pulled, pushed, removed, meta: { listId, lastPull: startedAt, synced } };
}

/**
 * Rehace la lista del widget: crea una lista «Cuaderno» nueva (la siguiente sincronización la llena
 * desde la app) y borra la vieja entera. No se borran tareas una a una: los demás dispositivos lo
 * tomarían por tareas borradas en el móvil y las quitarían también de la app.
 */
export async function resetTasksList(api: TasksApi): Promise<number> {
  const old = loadTasksMeta().listId ?? loadTasksSettings().listId;
  const lists = await api.lists();
  const olds = lists.filter((l) => l.id === old || l.title.trim().toLowerCase() === LIST_NAME.toLowerCase());
  const fresh = await api.createList(LIST_NAME);
  for (const l of olds) {
    try { await api.removeList(l.id); } catch (e: any) { if (e?.status !== 404 && e?.status !== 410) throw e; }
  }
  saveTasksMeta({ listId: undefined, synced: {} });
  saveTasksSettings({ ...loadTasksSettings(), listId: fresh.id });
  return olds.length;
}

// ---------- Estado para la interfaz ----------

export interface TasksState {
  phase: 'off' | 'idle' | 'syncing' | 'error' | 'needs-consent';
  lastSync?: number; error?: string;
  last?: { pulled: number; pushed: number; removed: number };
}
let state: TasksState = { phase: loadTasksSettings().on ? 'idle' : 'off' };
const subs = new Set<() => void>();
const set = (p: Partial<TasksState>) => { state = { ...state, ...p }; subs.forEach((s) => s()); };
export const useTasksSync = () => useSyncExternalStore((l) => (subs.add(l), () => subs.delete(l)), () => state);
export const tasksOff = () => set({ phase: 'off' });

/** Paso de Google Tasks para cada sincronización (lo engancha DrivePanel). */
export function tasksStep(api: TasksApi): () => Promise<void> {
  return async () => {
    if (!loadTasksSettings().on) { set({ phase: 'off' }); return; }
    set({ phase: 'syncing', error: undefined });
    try {
      const r = await syncTasksOnce(api);
      saveTasksMeta(r.meta);
      saveTasksSettings({ ...loadTasksSettings(), listId: r.meta.listId });
      set({ phase: 'idle', lastSync: Date.now(), last: { pulled: r.pulled, pushed: r.pushed, removed: r.removed } });
    } catch (e: any) {
      const txt = `${e?.reason} ${e?.message}`;
      const disabled = e?.status === 403 && /accessNotConfigured|has not been used|disabled/i.test(txt);
      const consent = !disabled && (e?.status === 401 || (e?.status === 403 && /scope|insufficient|permission/i.test(txt)));
      set({
        phase: consent ? 'needs-consent' : 'error',
        error: disabled ? 'La API de Google Tasks no está activada en el proyecto de Google Cloud (ver docs/GOOGLE-CLOUD.md).' : String(e?.message ?? e),
      });
    }
  };
}
