// Órdenes de Claude: lo que el maestro le pide en el chat («hoy no han venido Nerea, Javi y
// Pepe») llega como un archivo .json en la carpeta «Cuaderno del profesor – Claude» de su
// Drive y la app lo aplica al sincronizar. Las órdenes usan nombres (de grupo y de alumno),
// no ids: la app los busca y, si alguno no encaja, no se lo inventa: lo deja en el informe.
//
// Formato:
// { "cuaderno-acciones": 1, "acciones": [ { "tipo": "asistencia", ... }, ... ] }
import { addTodo } from './todos';
import { applyFamily, parseFamilyTable } from './family';
import { live } from './grading';
import { matchStudent } from './pasteGrades';
import { getDoc, transact, uid } from './store';
import type { AttendanceStatus, Doc, EventKind, Group, Student } from './types';

export type Accion =
  | { tipo: 'asistencia'; grupo: string; fecha: string; faltan?: string[]; justificadas?: string[]; retrasos?: string[]; restoPresentes?: boolean }
  | { tipo: 'familia'; grupo: string; tabla: string }
  | { tipo: 'tarea'; texto: string }
  | { tipo: 'evento'; titulo: string; fecha: string; inicio?: string; fin?: string; clase?: EventKind; grupo?: string; alumno?: string; nota?: string; lugar?: string }
  | { tipo: 'anotacion'; grupo: string; alumno: string; clase?: 'positivo' | 'negativo' | 'familia' | 'nota'; texto: string; fecha?: string };

export interface AccionesFile { 'cuaderno-acciones': 1; acciones: Accion[] }
export const isAccionesFile = (x: any): x is AccionesFile => !!x && x['cuaderno-acciones'] === 1 && Array.isArray(x.acciones);

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fecha = (f?: string) => (!f || /^hoy$/i.test(f) ? today() : f);

/** «3A», «3.º A», «3º a (ejemplo)»… → el grupo. */
export function findGroup(doc: Doc, name: string): Group | undefined {
  const gs = live(doc.groups);
  const n = norm(name);
  return gs.find((g) => norm(g.name) === n) ?? (() => { const h = gs.filter((g) => norm(g.name).startsWith(n) || n.startsWith(norm(g.name))); return h.length === 1 ? h[0] : undefined; })();
}

/** Alumno por nombre; también por el principio del nombre («Javi» → Javier) si solo hay uno. */
export function findStudent(list: Student[], name: string): Student | undefined {
  const hit = matchStudent(name, list);
  if (hit) return hit;
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[\s,]+/).filter((w) => w.length >= 3);
  if (!words.length) return undefined;
  const cands = list.filter((s) => {
    const parts = `${s.firstName} ${s.lastName}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/);
    return words.every((w) => parts.some((p) => p.startsWith(w)));
  });
  return cands.length === 1 ? cands[0] : undefined;
}

export interface Informe { hecho: string[]; problemas: string[] }

/**
 * Aplica las órdenes. Devuelve qué se hizo y qué no se pudo (para enseñárselo al maestro).
 * `key` (el id del archivo) hace que lo que se crea tenga ids fijos: si el mismo archivo lo
 * aplican dos dispositivos, no se duplica nada.
 */
export function applyAcciones(acciones: Accion[], key = uid('c')): Informe {
  const out: Informe = { hecho: [], problemas: [] };
  acciones.forEach((a, i) => {
    try { one(a, out, `${key.replace(/[^A-Za-z0-9_-]/g, '')}_${i}`); } catch (e: any) { out.problemas.push(`${a.tipo}: ${e?.message ?? e}`); }
  });
  return out;
}

function groupStudents(doc: Doc, grupo: string, out: Informe): { g: Group; list: Student[] } | null {
  const g = findGroup(doc, grupo);
  if (!g) { out.problemas.push(`No encuentro el grupo «${grupo}».`); return null; }
  return { g, list: live(doc.students).filter((s) => s.groupId === g.id).sort((a, b) => a.order - b.order) };
}

function one(a: Accion, out: Informe, key: string) {
  const doc = getDoc();
  switch (a.tipo) {
    case 'asistencia': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const date = fecha(a.fecha);
      const marks = new Map<string, AttendanceStatus>();
      const take = (names: string[] | undefined, st: AttendanceStatus) => (names ?? []).forEach((n) => {
        const s = findStudent(gs.list, n);
        if (s) marks.set(s.id, st); else out.problemas.push(`Asistencia ${gs.g.name}: no sé quién es «${n}».`);
      });
      take(a.faltan, 'F'); take(a.justificadas, 'FJ'); take(a.retrasos, 'R');
      transact(`Asistencia de ${gs.g.name} (Claude)`, (tx) => {
        for (const s of gs.list) {
          const id = `${gs.g.id}|${date}|${s.id}`;
          const st = marks.get(s.id) ?? (a.restoPresentes !== false ? 'P' : undefined);
          if (st) tx.put('attendance', { id, groupId: gs.g.id, date, studentId: s.id, status: st });
        }
      });
      const f = [...marks.entries()].map(([id, st]) => `${doc.students[id].firstName}${st === 'F' ? '' : ` (${st === 'FJ' ? 'justificada' : 'retraso'})`}`);
      out.hecho.push(`Asistencia de ${gs.g.name} del ${date.split('-').reverse().join('/')}: ${f.length ? `faltan ${f.join(', ')}` : 'todos presentes'}${a.restoPresentes !== false ? '; el resto, presentes' : ''}.`);
      return;
    }
    case 'familia': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const { rows, error } = parseFamilyTable(a.tabla, gs.list);
      if (error) { out.problemas.push(`Familias ${gs.g.name}: ${error}`); return; }
      rows.filter((r) => !r.studentId).forEach((r) => out.problemas.push(`Familias ${gs.g.name}: no sé quién es «${r.name}».`));
      const n = applyFamily(rows, doc.students);
      out.hecho.push(`Datos de familia de ${gs.g.name}: ${n} ficha${n === 1 ? '' : 's'} al día.`);
      return;
    }
    case 'tarea': {
      if (getDoc().todos[`td_c_${key}`]) return; // ya aplicada en otro dispositivo
      if (addTodo(a.texto, today(), { id: `td_c_${key}` })) out.hecho.push(`Tarea: «${a.texto}».`);
      return;
    }
    case 'evento': {
      let groupId: string | undefined, studentId: string | undefined;
      if (a.grupo) {
        const gs = groupStudents(doc, a.grupo, out);
        if (gs) {
          groupId = gs.g.id;
          if (a.alumno) { studentId = findStudent(gs.list, a.alumno)?.id; if (!studentId) out.problemas.push(`Evento «${a.titulo}»: no sé quién es «${a.alumno}»; lo creo sin alumno.`); }
        }
      }
      const id = `ev_c_${key}`;
      if (getDoc().events[id]) return;
      transact(`Nuevo evento «${a.titulo}» (Claude)`, (tx) => tx.put('events', {
        id, title: a.titulo, date: fecha(a.fecha), kind: a.clase ?? 'otro',
        ...(a.inicio ? { start: a.inicio } : {}), ...(a.fin ? { endTime: a.fin } : {}), ...(groupId ? { groupId } : {}),
        ...(studentId ? { studentId } : {}), ...(a.nota ? { notes: a.nota } : {}), ...(a.lugar ? { place: a.lugar } : {}),
        ...(a.inicio ? { remind: [60] } : { remind: [1440] }),
      } as any));
      out.hecho.push(`Evento «${a.titulo}» el ${fecha(a.fecha).split('-').reverse().join('/')}${a.inicio ? ` a las ${a.inicio}` : ''}.`);
      return;
    }
    case 'anotacion': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Anotación: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      if (getDoc().annotations[`a_c_${key}`]) return;
      transact('Anotación (Claude)', (tx) => tx.put('annotations', { id: `a_c_${key}`, studentId: s.id, date: fecha(a.fecha), kind: a.clase ?? 'nota', text: a.texto } as any));
      out.hecho.push(`Anotación para ${s.firstName}: «${a.texto}».`);
      return;
    }
    default:
      out.problemas.push(`No sé hacer «${(a as any).tipo}».`);
  }
}
