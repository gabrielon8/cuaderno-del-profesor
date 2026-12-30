// Traer lo personal desde el Cuaderno (o desde una copia suya). Lo del cole no entra nunca.
import { isTaskEvent } from './calendar';
import { getDoc, mergeIn } from './store';
import { emptyDoc, type CollectionName, type Doc } from './types';

/** Ajustes que son de «Mi día» (el resto son del cole). */
const SETTING = /^(habito_|habitos-|cumple_|marca5k_|rutina_|cambio_|peso_|menu-|dato_)|^(presupuestos|entrenador|objetivo-5k|plan-semana|gastos-cat|avisos-movil)$/;
const ALL: CollectionName[] = ['workouts', 'shopping', 'expenses', 'health'];

/** De un cuaderno entero, solo lo personal (también lo borrado, para que aquí se borre igual). */
export function onlyPersonal(src: any): Doc {
  const out = emptyDoc() as any;
  const take = (c: string, ok: (id: string, r: any) => boolean) => {
    for (const [id, r] of Object.entries<any>(src?.[c] ?? {})) if (ok(id, r)) out[c][id] = r;
  };
  for (const c of ALL) take(c, () => true);
  take('events', (id, r) => !!r.personal && !isTaskEvent(id));
  take('todos', (_id, r) => !!r.personal);
  take('settings', (id) => SETTING.test(id));
  // El enlace con Google Tasks es con la lista del Cuaderno: aquí va a otra.
  for (const id in out.todos) { const { gtaskId, ...rest } = out.todos[id]; out.todos[id] = rest; }
  return out as Doc;
}

export interface Traido { total: number; lines: string[] }

/** Mete aquí lo personal de esa copia. Cuenta lo que entra o cambia; repetirlo no duplica nada. */
export function bringFrom(src: unknown): Traido {
  if (!src || typeof src !== 'object' || !('schema' in src)) throw new Error('Ese archivo no es un cuaderno.');
  const inc = onlyPersonal(src) as any;
  inc.schema = (src as any).schema;
  const before = getDoc() as any;
  const fresh = (c: string) => Object.values<any>(inc[c]).filter((r) => !r._del && (!before[c][r.id] || before[c][r.id]._ts < r._ts)).length;
  const counts: [string, number][] = [
    ['entrenos', fresh('workouts')], ['días de Garmin', fresh('health')], ['citas', fresh('events')], ['tareas y recados', fresh('todos')],
    ['cosas de la compra', fresh('shopping')], ['gastos', fresh('expenses')], ['rutinas, objetivos y apuntes', fresh('settings')],
  ];
  mergeIn(inc);
  return { total: counts.reduce((n, [, x]) => n + x, 0), lines: counts.filter(([, x]) => x).map(([k, x]) => `${x} ${k}`) };
}
