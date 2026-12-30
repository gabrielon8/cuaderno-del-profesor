// Las órdenes del chat que entiende «Mi día» (solo lo personal). Las del cole las atiende el Cuaderno.
import { addCategory, categories } from './bank';
import { isTaskEvent } from './calendar';
import { saveDato } from './datos';
import { setCoachNote } from './entreno';
import { addExpense, addShopping, euros, moveWorkout, removeWorkout, saveWorkout, sportInfo, sportOf, workoutsOn } from './midia';
import { parseExercises, removeRoutine, routineId, routines, saveRoutine } from './rutinas';
import { getDoc, transact, uid } from './store';
import { addTodo } from './todos';
import { addBirthday, addMark, birthdays, parseRaceTime, setBudget, setGoal5k, setMeal } from './vida';
import type { EventKind } from './types';

export type Accion =
  | { tipo: 'entreno'; fecha?: string; deporte?: string; titulo?: string; detalle?: string; hecho?: boolean; borrar?: boolean; mover?: string; cambiar?: boolean }
  | { tipo: 'rutina'; nombre: string; ejercicios?: string[] | string; borrar?: boolean }
  | { tipo: 'objetivo'; cinco: string }
  | { tipo: 'entrenador'; texto: string; fecha?: string }
  | { tipo: 'dato'; titulo: string; categoria?: any; fecha?: string; km?: number; nota?: string; proxima?: string; proximosKm?: number }
  | { tipo: 'compra'; cosas: string[] }
  | { tipo: 'cumple'; nombre: string; fecha: string }
  | { tipo: 'marca'; tiempo: string; fecha?: string }
  | { tipo: 'tope'; seccion: string; importe: number }
  | { tipo: 'menu'; fecha: string; comida?: string; cena?: string }
  | { tipo: 'gasto'; importe: number; concepto?: string; fecha?: string }
  | { tipo: 'tarea'; texto: string; fecha?: string; cambiar?: string }
  | { tipo: 'evento'; titulo: string; fecha: string; inicio?: string; fin?: string; clase?: EventKind; nota?: string; lugar?: string };

/** Saca las órdenes de lo que se pega (con o sin bloque ```json, o solo la lista). */
export function parseAccionesText(text: string): Accion[] {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const src = (fenced ? fenced[1] : text).trim();
  const start = src.search(/[[{]/);
  if (start < 0) throw new Error('No encuentro las órdenes: copia el bloque entero que te dio Claude.');
  let json: any;
  try { json = JSON.parse(src.slice(start, Math.max(src.lastIndexOf('}'), src.lastIndexOf(']')) + 1)); }
  catch { throw new Error('El texto está incompleto o cambiado: copia otra vez el bloque entero.'); }
  if (Array.isArray(json)) return json;
  if (isAccionesFile(json)) return json.acciones;
  if (json && typeof json.tipo === 'string') return [json];
  throw new Error('Esto no son órdenes del cuaderno.');
}

export interface AccionesFile { 'cuaderno-acciones': 1; acciones: Accion[] }
export const isAccionesFile = (x: any): x is AccionesFile => !!x && x['cuaderno-acciones'] === 1 && Array.isArray(x.acciones);

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fecha = (f?: string) => (!f || /^hoy$/i.test(f) ? today() : f);

export interface Informe { hecho: string[]; problemas: string[] }

/**
 * Aplica las órdenes. Devuelve qué se hizo y qué no se pudo (para enseñárselo al maestro).
 * `key` (el id del archivo) hace que lo que se crea tenga ids fijos: si el mismo archivo lo
 * aplican dos dispositivos, no se duplica nada.
 */
export function applyAcciones(acciones: Accion[], key = uid('c')): Informe {
  const out: Informe = { hecho: [], problemas: [] };
  const safe = key.replace(/[^A-Za-z0-9_-]/g, '');
  acciones.forEach((a, i) => {
    try { one(a, out, `${safe}_${i}`); } catch (e: any) { out.problemas.push(`${a.tipo}: ${e?.message ?? e}`); }
  });
  return out;
}

const dmy = (d: string) => d.split('-').reverse().join('/');

function one(a: Accion, out: Informe, key: string) {
  switch (a.tipo) {
    case 'tarea': {
      if (a.cambiar) {
        const t = getDoc().todos[a.cambiar];
        if (!t || t._del) { out.problemas.push(`No encuentro la tarea «${a.texto}».`); return; }
        transact('Cambiar tarea (Claude)', (tx) => tx.patch('todos', t.id, { ...(a.texto ? { text: a.texto } : {}), ...(a.fecha ? { due: fecha(a.fecha) } : {}) }));
        out.hecho.push(`Tarea cambiada: «${a.texto || t.text}».`);
        return;
      }
      if (getDoc().todos[`td_c_${key}`]) return; // ya aplicada en otro dispositivo
      if (addTodo(a.texto, today(), { id: `td_c_${key}`, personal: true })) {
        if (a.fecha) transact('Fecha de la tarea', (tx) => tx.patch('todos', `td_c_${key}`, { due: fecha(a.fecha) }), { auto: true });
        out.hecho.push(`Tarea: «${a.texto}»${a.fecha ? ` para el ${dmy(fecha(a.fecha))}` : ''}.`);
      }
      return;
    }
    case 'entreno': {
      // Un entreno por día y deporte: si ya está, se cambia.
      const date = fecha(a.fecha);
      const sport = sportOf(a.deporte ?? a.titulo ?? '');
      const that = workoutsOn(getDoc(), date);
      // Lo hecho (Garmin) rellena el «Abierto» de ese día, si no estaba previsto ese deporte.
      const cur = that.find((w) => w.sport === sport) ?? (a.hecho ? that.find((w) => w.sport === 'abierto' && !w.done) : undefined);
      const d = `${date.slice(8)}/${date.slice(5, 7)}`;
      if (a.borrar) {
        if (cur) { removeWorkout(cur.id); out.hecho.push(`Entreno del ${d} quitado.`); }
        return;
      }
      if (a.mover) {
        const to = fecha(a.mover);
        if (!cur) {
          // Ya movido (la misma orden en otro dispositivo): nada que hacer.
          if (!workoutsOn(getDoc(), to).some((w) => w.sport === sport)) out.problemas.push(`No hay ${sportInfo(sport).label.toLowerCase()} el ${d} para mover.`);
          return;
        }
        moveWorkout(cur.id, to, !!a.cambiar);
        out.hecho.push(`${sportInfo(sport).label} del ${d} pasa al ${to.slice(8)}/${to.slice(5, 7)}.`);
        return;
      }
      saveWorkout({
        id: cur?.id ?? `wo_c_${key}`, date, sport, title: a.titulo ?? cur?.title, detail: a.detalle ?? cur?.detail, done: a.hecho ?? cur?.done,
      });
      out.hecho.push(`Entreno del ${d}: ${sportInfo(sport).label}${a.titulo ? ` · ${a.titulo}` : ''}${a.hecho ? ' (hecho)' : ''}.`);
      return;
    }
    case 'rutina': {
      const name = String(a.nombre ?? '').trim(), old = routines(getDoc()).find((r) => r.id === routineId(name));
      if (a.borrar) { if (old) { removeRoutine(old.id); out.hecho.push(`Rutina «${old.name}» borrada.`); } return; }
      const ex = parseExercises(Array.isArray(a.ejercicios) ? a.ejercicios.join('\n') : a.ejercicios ?? '');
      if (!name || !ex.length) { out.problemas.push('Rutina sin nombre o sin ejercicios.'); return; }
      saveRoutine(old?.name ?? name, ex);
      out.hecho.push(`Rutina «${old?.name ?? name}» ${old ? 'cambiada' : 'creada'}: ${ex.length} ejercicios.`);
      return;
    }
    case 'objetivo': {
      const secs = parseRaceTime(String(a.cinco ?? ''));
      if (!secs) { out.problemas.push(`No entiendo el objetivo de 5 km «${a.cinco}».`); return; }
      setGoal5k(secs);
      out.hecho.push(`Objetivo: 5 km en ${a.cinco}.`);
      return;
    }
    case 'entrenador': {
      setCoachNote(String(a.texto ?? ''), fecha(a.fecha));
      out.hecho.push('Mensaje de tu entrenador, en Mi día › Yo.');
      return;
    }
    case 'dato': {
      saveDato({
        cat: a.categoria ?? 'otros', title: String(a.titulo ?? '').trim() || 'Apunte', date: fecha(a.fecha),
        km: a.km, note: a.nota, next: a.proxima ? fecha(a.proxima) : undefined, nextKm: a.proximosKm,
      });
      out.hecho.push(`Para no olvidar: ${a.titulo}.`);
      return;
    }
    case 'compra': {
      const n = addShopping(a.cosas ?? []);
      out.hecho.push(n ? `A la compra: ${a.cosas.join(', ')}.` : 'Eso ya estaba en la lista de la compra.');
      return;
    }
    case 'gasto': {
      const n = Number(a.importe);
      if (!(n > 0)) { out.problemas.push('Gasto sin importe.'); return; }
      if (getDoc().expenses[`ex_c_${key}`]) return;
      addExpense(n, a.concepto ?? '', fecha(a.fecha), `ex_c_${key}`);
      out.hecho.push(`Gasto: ${euros(n)}${a.concepto ? ` en ${a.concepto}` : ''}.`);
      return;
    }
    case 'cumple': {
      if (!a.nombre || !a.fecha) { out.problemas.push('Cumpleaños sin nombre o sin fecha.'); return; }
      if (!birthdays(getDoc(), today()).some((b) => norm(b.name) === norm(a.nombre) && b.md === a.fecha.slice(-5))) addBirthday(a.nombre, a.fecha);
      out.hecho.push(`Cumpleaños de ${a.nombre}.`);
      return;
    }
    case 'marca': {
      const secs = parseRaceTime(a.tiempo ?? '');
      if (!secs) { out.problemas.push(`No entiendo el tiempo «${a.tiempo}».`); return; }
      addMark(fecha(a.fecha), secs);
      out.hecho.push(`5K en ${a.tiempo}.`);
      return;
    }
    case 'tope': {
      const cat = categories(getDoc()).find((c) => norm(c) === norm(a.seccion ?? '')) ?? addCategory(a.seccion ?? '');
      if (!cat) { out.problemas.push('Tope sin sección.'); return; }
      setBudget(cat, Number(a.importe) || 0);
      out.hecho.push(`Tope de ${cat}: ${euros(Number(a.importe) || 0)}.`);
      return;
    }
    case 'menu': {
      if (a.comida !== undefined) setMeal(fecha(a.fecha), 'comida', a.comida);
      if (a.cena !== undefined) setMeal(fecha(a.fecha), 'cena', a.cena);
      out.hecho.push(`Menú del ${fecha(a.fecha).split('-').reverse().join('/')}.`);
      return;
    }
    case 'evento': {
      const id = `ev_c_${key}`;
      if (getDoc().events[id] || isTaskEvent(id)) return;
      transact(`Nueva cita «${a.titulo}» (Claude)`, (tx) => tx.put('events', {
        id, title: a.titulo, date: fecha(a.fecha), kind: a.clase ?? 'otro', personal: true,
        ...(a.inicio ? { start: a.inicio, remind: [60] } : { remind: [1440] }), ...(a.fin ? { endTime: a.fin } : {}),
        ...(a.nota ? { notes: a.nota } : {}), ...(a.lugar ? { place: a.lugar } : {}),
      } as any));
      out.hecho.push(`Cita «${a.titulo}» el ${dmy(fecha(a.fecha))}${a.inicio ? ` a las ${a.inicio}` : ''}.`);
      return;
    }
    default:
      out.problemas.push(`«${(a as any).tipo}» es del cole: pégalo en el Cuaderno.`);
  }
}
