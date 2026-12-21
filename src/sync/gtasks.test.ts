import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { live } from '../model/grading';
import { addTodo, removeTodo, toggleTodo, updateTodo } from '../model/todos';
import { __reset, getDoc } from '../model/store';
import { resetTasksList, saveTasksMeta, syncTasksOnce, type GTask, type TasksApi, type TasksMeta } from './gtasks';

const HOY = '2026-12-17';

/** Google Tasks de mentira, en memoria. */
function fakeTasks() {
  const lists: { id: string; title: string }[] = [{ id: 'default', title: 'Mis tareas' }];
  const tasks = new Map<string, GTask & { list: string }>();
  let n = 0, clock = Date.now();
  const tick = () => new Date((clock += 1000)).toISOString();
  const api: TasksApi = {
    async lists() { return lists; },
    async createList(title) { const l = { id: `list${++n}`, title }; lists.push(l); return l; },
    async removeList(id) { const i = lists.findIndex((l) => l.id === id); if (i >= 0) lists.splice(i, 1); for (const t of tasks.values()) if (t.list === id) tasks.delete(t.id); },
    async list(listId, updatedMin) {
      if (!lists.some((l) => l.id === listId)) throw Object.assign(new Error('nf'), { status: 404 });
      return [...tasks.values()].filter((t) => t.list === listId && (!updatedMin || t.updated! >= updatedMin)).map(({ list, ...t }) => t);
    },
    async insert(listId, body: any) { const t = { ...clean(body), id: `g${++n}`, list: listId, updated: tick() }; tasks.set(t.id, t); return t; },
    async patch(_l, id, body: any) {
      const t = tasks.get(id); if (!t) throw Object.assign(new Error('nf'), { status: 404 });
      Object.assign(t, clean(body), { updated: tick() }); for (const k of Object.keys(body)) if (body[k] === null) delete (t as any)[k];
      return t;
    },
    async remove(_l, id) { const t = tasks.get(id); if (t) Object.assign(t, { deleted: true, updated: tick() }); },
  };
  const clean = (b: any) => Object.fromEntries(Object.entries(b).filter(([, v]) => v !== null));
  /** Lo que haría el usuario desde el widget del móvil. */
  const phone = {
    add(title: string, due?: string) { const id = `g${++n}`; tasks.set(id, { id, title, due: due && `${due}T00:00:00.000Z`, status: 'needsAction', list: 'list1', updated: tick() }); return id; },
    complete(id: string) { Object.assign(tasks.get(id)!, { status: 'completed', completed: '2026-12-17T18:00:00.000Z', updated: tick() }); },
    del(id: string) { Object.assign(tasks.get(id)!, { deleted: true, updated: tick() }); },
  };
  return { api, tasks, lists, phone, now: () => (clock += 1000) };
}

describe('Google Tasks', () => {
  beforeEach(() => __reset());

  it('crea la lista «Cuaderno» y sube las tareas, con ⭐ en las importantes', async () => {
    const g = fakeTasks();
    addTodo('Fotocopias mañana !', HOY);
    addTodo('Pedir material', HOY);
    const r = await syncTasksOnce(g.api, { synced: {} }, g.now());
    expect(g.lists.map((l) => l.title)).toEqual(['Mis tareas', 'Cuaderno']);
    expect(r.pushed).toBe(2);
    const titles = [...g.tasks.values()].map((t) => [t.title, t.due]);
    expect(titles).toEqual([['⭐ Fotocopias', '2026-12-18T00:00:00.000Z'], ['Pedir material', undefined]]);
    expect(live(getDoc().todos).every((t) => t.gtaskId)).toBe(true);
    // Sin cambios, la siguiente pasada no sube nada.
    const r2 = await syncTasksOnce(g.api, r.meta, g.now());
    expect([r2.pulled, r2.pushed]).toEqual([0, 0]);
  });

  it('lo que se hace en el móvil llega a la app, y al revés', async () => {
    const g = fakeTasks();
    const a = addTodo('Corregir dictado el lunes', HOY)!;
    let m: TasksMeta = (await syncTasksOnce(g.api, { synced: {} }, g.now())).meta;
    const gid = getDoc().todos[a].gtaskId!;
    // En el móvil: tacha la tarea y apunta otra.
    g.phone.complete(gid);
    g.phone.add('⭐ Llamar a la familia', '2026-12-18');
    let r = await syncTasksOnce(g.api, m, g.now()); m = r.meta;
    expect(r.pulled).toBe(2);
    expect(getDoc().todos[a]).toMatchObject({ done: true, doneOn: HOY });
    const nueva = live(getDoc().todos).find((t) => t.text === 'Llamar a la familia')!;
    expect(nueva).toMatchObject({ important: true, due: '2026-12-18' });
    // En la app: la desmarca y cambia la nueva de fecha.
    toggleTodo(a, HOY);
    updateTodo(nueva.id, { due: '2026-12-21' });
    r = await syncTasksOnce(g.api, m, g.now()); m = r.meta;
    expect(r.pushed).toBe(2);
    expect(g.tasks.get(gid)!.status).toBe('needsAction');
    expect(g.tasks.get(nueva.gtaskId!)!.due).toBe('2026-12-21T00:00:00.000Z');
    // Borrar en un lado borra en el otro.
    removeTodo(a);
    g.phone.del(nueva.gtaskId!);
    r = await syncTasksOnce(g.api, m, g.now());
    expect(g.tasks.get(gid)!.deleted).toBe(true);
    expect(getDoc().todos[nueva.id]._del).toBe(true);
  });

  it('dos dispositivos no duplican: otro dispositivo enlaza por título y fecha', async () => {
    const g = fakeTasks();
    addTodo('Reunión de ciclo el lunes', HOY);
    const first = await syncTasksOnce(g.api, { synced: {} }, g.now());
    // Otro dispositivo con la misma tarea aún sin enlazar (no le ha llegado por Drive).
    const id = live(getDoc().todos)[0].id;
    const { gtaskId, ...rest } = getDoc().todos[id];
    __reset();
    const { transact } = await import('../model/store');
    transact('x', (tx) => tx.put('todos', { ...rest }));
    const r = await syncTasksOnce(g.api, { synced: {} }, g.now());
    expect(r.pushed).toBe(0);
    expect(g.tasks.size).toBe(1);
    expect(getDoc().todos[id].gtaskId).toBe(gtaskId);
    expect(first.meta.listId).toBe(r.meta.listId);
  });

  it('un dispositivo nuevo (ya enlazada la tarea) no la vuelve a subir', async () => {
    const g = fakeTasks();
    addTodo('Contestar a la familia', HOY);
    await syncTasksOnce(g.api, { synced: {} }, g.now());
    const r = await syncTasksOnce(g.api, { synced: {} }, g.now()); // sin listId: pasada completa
    expect([...g.tasks.values()].filter((t) => !t.deleted).length).toBe(1);
    expect(r.meta.listId).toBeTruthy();
  });

  it('quita de Google las copias repetidas', async () => {
    const g = fakeTasks();
    addTodo('Hacer el cuestionario', HOY);
    const m = (await syncTasksOnce(g.api, { synced: {} }, g.now())).meta;
    g.phone.add('Hacer el cuestionario', '2026-12-21');
    const r = await syncTasksOnce(g.api, m, g.now());
    expect([...g.tasks.values()].filter((t) => !t.deleted).length).toBe(1);
    expect(live(getDoc().todos).length).toBe(1);
    expect(r.removed).toBe(1);
  });

  it('«Rehacer la lista» deja solo lo de la app y otro dispositivo no borra nada', async () => {
    const g = fakeTasks();
    addTodo('Una', HOY); addTodo('Dos', HOY);
    const m = (await syncTasksOnce(g.api, { synced: {} }, g.now())).meta;
    saveTasksMeta(m);
    g.phone.add('Fantasma'); // en Google, pero la app no la conoce aún
    const otro = { ...m, lastPull: new Date(g.now()).toISOString() }; // otro dispositivo, al día
    await resetTasksList(g.api);
    await syncTasksOnce(g.api, { synced: {} }, g.now());
    const vivas = [...g.tasks.values()].filter((t) => !t.deleted).map((t) => t.title).sort();
    expect(vivas).toEqual(['Dos', 'Una']);
    // El otro dispositivo aún apunta a la lista vieja: no debe borrar tareas de la app.
    await expect(syncTasksOnce(g.api, otro, g.now())).rejects.toThrow();
    expect(live(getDoc().todos).map((t) => t.text).sort()).toEqual(['Dos', 'Una']);
    const r = await syncTasksOnce(g.api, { synced: {} }, g.now());
    expect(r.pushed).toBe(0);
    expect([...g.tasks.values()].filter((t) => !t.deleted).length).toBe(2);
  });

  it('quita copias viejas que la pasada normal ya no ve', async () => {
    const g = fakeTasks();
    addTodo('Recogida de libros', HOY);
    const m = (await syncTasksOnce(g.api, { synced: {} }, g.now())).meta;
    g.phone.add('Recogida de libros', '2026-12-21'); // copias huérfanas que la pasada normal no verá
    g.phone.add('Recogida de libros');
    const r = await syncTasksOnce(g.api, { ...m, lastPull: new Date(g.now() + 60e3).toISOString() }, g.now());
    expect([...g.tasks.values()].filter((t) => !t.deleted).length).toBe(1);
    expect(live(getDoc().todos).length).toBe(1);
    expect(r.removed).toBeGreaterThan(0);
  });
});
