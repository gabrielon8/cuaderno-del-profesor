// «Mi día» es ya una app aparte: esto quita de este cuaderno lo personal que quedaba.
import { isTaskEvent } from './calendar';
import { live } from './grading';
import { getDoc, mergeIn, transact } from './store';
import { removeTodo, todoEventId } from './todos';
import { emptyDoc, type CollectionName, type Doc } from './types';

/** Ajustes de «Mi día». `avisos-movil` no: lo usa también el cuaderno. */
const SETTING = /^(habito_|habitos-|cumple_|marca5k_|rutina_|cambio_|peso_|menu-|dato_)|^(presupuestos|entrenador|objetivo-5k|plan-semana|gastos-cat)$/;
const ALL: CollectionName[] = ['workouts', 'shopping', 'expenses', 'health'];

/** Cuántas cosas personales quedan aquí. */
export function personalCount(doc: Doc): number {
  return ALL.reduce((n, c) => n + live((doc as any)[c] ?? {}).length, 0)
    + live(doc.events).filter((e) => e.personal && !isTaskEvent(e.id)).length
    + live(doc.todos).filter((t) => t.personal).length
    + live(doc.settings).filter((s) => SETTING.test(s.id)).length;
}

/**
 * Lo quita sin dejar el contenido en los borrados. Los eventos se marcan como si el borrado
 * viniera de Google, para que las citas NO se borren de Google Calendar (las usa «Mi día»).
 */
export function removePersonal(now = Date.now()): number {
  const count = personalCount(getDoc());
  for (const t of live(getDoc().todos).filter((x) => x.personal)) {
    removeTodo(t.id);
    if (getDoc().events[todoEventId(t.id)]) transact('Quitar aviso', (tx) => tx.remove('events', todoEventId(t.id)), { auto: true });
  }
  const gone = emptyDoc() as any;
  const doc = getDoc() as any;
  const bury = (c: string, r: any, dev: string, keep: object = {}) => {
    gone[c][r.id] = { id: r.id, ...keep, _del: true, _ts: Math.max(now, r._ts + 1), _dev: dev };
  };
  for (const c of ALL) for (const r of Object.values<any>(doc[c] ?? {})) bury(c, r, 'separar');
  for (const e of Object.values<any>(doc.events)) if (e.personal && !isTaskEvent(e.id)) bury('events', e, 'gcal', { title: '', date: e.date, kind: e.kind });
  for (const s of Object.values<any>(doc.settings)) if (SETTING.test(s.id)) bury('settings', s, 'separar');
  // El enlace con Google Tasks se conserva para que la tarea salga también de la lista «Cuaderno».
  for (const t of Object.values<any>(doc.todos)) if (t.personal) bury('todos', t, 'separar', { text: '', order: t.order, ...(t.gtaskId ? { gtaskId: t.gtaskId } : {}) });
  mergeIn(gone);
  return count;
}
