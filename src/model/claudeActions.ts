// Órdenes de Claude: lo que el maestro le pide en el chat («hoy no han venido Nerea, Javi y
// Pepe») llega como un archivo .json en la carpeta «Cuaderno del profesor – Claude» de su
// Drive y la app lo aplica al sincronizar. Las órdenes usan nombres (de grupo y de alumno),
// no ids: la app los busca y, si alguno no encaja, no se lo inventa: lo deja en el informe.
//
// Formato:
// { "cuaderno-acciones": 1, "acciones": [ { "tipo": "asistencia", ... }, ... ] }
import { addTodo } from './todos';
import { STEPS, addItem, createChecklist, findItem, findList, findState, markOf, setMark, stepKey } from './checklists';
import { normalizeUrl } from './planner';
import { colorFromSets, defaultLevels, withIds } from './rubricLevels';
import { applyFamily, parseBirth, parseFamilyTable } from './family';
import { live } from './grading';
import { matchStudent } from './pasteGrades';
import { getDoc, transact, uid } from './store';
import type { AttendanceStatus, Doc, EventKind, Group, Student } from './types';

export type Accion =
  | { tipo: 'asistencia'; grupo: string; fecha: string; faltan?: string[]; justificadas?: string[]; retrasos?: string[]; restoPresentes?: boolean }
  | { tipo: 'familia'; grupo: string; tabla: string }
  | { tipo: 'tarea'; texto: string }
  | { tipo: 'evento'; titulo: string; fecha: string; inicio?: string; fin?: string; clase?: EventKind; grupo?: string; alumno?: string; nota?: string; lugar?: string }
  | { tipo: 'anotacion'; grupo: string; alumno: string; clase?: 'positivo' | 'negativo' | 'familia' | 'nota'; texto: string; fecha?: string }
  | AccionAlumno
  | { tipo: 'tutoria'; grupo: string; alumno: string; fecha: string; con?: string; resumen: string }
  | AccionRubrica
  | { tipo: 'casilla'; grupo: string; lista: string; casilla: string; paso?: string; pasos?: boolean; fecha?: string; estado?: string; alumnos?: string[]; todosMenos?: string[]; restoEstado?: string; nota?: string }
  | { tipo: 'recurso'; titulo: string; enlace: string; carpeta?: string; etiquetas?: string[]; notas?: string; asignatura?: string }
  | { tipo: 'apunte'; carpeta: string; texto: string; titulo?: string; etiquetas?: string[]; fecha?: string; grupo?: string; alumnos?: string[] };

/** Rúbrica para la biblioteca. Niveles de menor a mayor; si no vienen, los del maestro por defecto. */
export interface AccionRubrica {
  tipo: 'rubrica'; nombre: string; asignatura?: string; carpeta?: string; descripcion?: string;
  niveles?: { nombre: string; puntos: number; color?: string }[];
  /** `descriptores` en el mismo orden que los niveles (de menor a mayor). */
  criterios: { nombre: string; peso?: number; descriptores?: string[] }[];
}

/** Crear un alumno (o completar sus datos si ya está en el grupo). */
export interface AccionAlumno {
  tipo: 'alumno'; grupo: string; nombre: string; apellidos: string;
  nacimiento?: string; nia?: string; expediente?: string; direccion?: string;
  telefono?: string; telefonoUrgencias?: string; correo?: string;
  salud?: string; situacionFamiliar?: string; observaciones?: string;
  contactos?: { nombre: string; parentesco?: string; telefono?: string; telefonoUrgencias?: string; correo?: string; recoge?: boolean; tutorLegal?: boolean; observaciones?: string }[];
  otrosProfesores?: { texto: string; autor?: string; curso?: string; fecha?: string }[];
  /** Más datos de la ficha: { "Nivel de lectura": "Bueno" }. */
  otrosDatos?: Record<string, string>;
}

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
    case 'alumno': {
      const g = findGroup(doc, a.grupo);
      if (!g) { out.problemas.push(`No encuentro el grupo «${a.grupo}».`); return; }
      const list = live(doc.students).filter((s) => s.groupId === g.id);
      const full = `${a.nombre} ${a.apellidos}`.trim();
      const existing = list.find((s) => norm(`${s.firstName} ${s.lastName}`) === norm(full));
      const id = existing?.id ?? `st_c_${key}`;
      if (!existing && doc.students[id]) return; // ya creado en otro dispositivo (o dado de baja)
      const contacts = (a.contactos ?? []).map((c) => ({
        name: c.nombre, ...(c.parentesco ? { relation: c.parentesco } : {}), ...(c.telefono ? { phone: c.telefono } : {}),
        ...(c.telefonoUrgencias ? { phone2: c.telefonoUrgencias } : {}), ...(c.correo ? { email: c.correo } : {}),
        ...(c.recoge ? { canPickUp: true } : {}), ...(c.tutorLegal ? { guardian: true } : {}), ...(c.observaciones ? { notes: c.observaciones } : {}),
      }));
      const history = (a.otrosProfesores ?? []).map((h) => ({ text: h.texto, ...(h.autor ? { author: h.autor } : {}), ...(h.curso ? { course: h.curso } : {}), ...(h.fecha ? { date: h.fecha } : {}) }));
      const extra = Object.entries(a.otrosDatos ?? {}).filter(([k, v]) => k.trim() && String(v).trim()).map(([k, v]) => ({ label: k.trim(), value: String(v).trim() }));
      const birth = a.nacimiento ? parseBirth(a.nacimiento) ?? a.nacimiento : undefined;
      const fields = {
        ...(birth ? { birthDate: birth } : {}), ...(a.nia ? { nia: a.nia } : {}), ...(a.expediente ? { fileNo: a.expediente } : {}),
        ...(a.direccion ? { address: a.direccion } : {}), ...(a.telefono ? { phone: a.telefono } : {}),
        ...(a.telefonoUrgencias ? { phoneUrgent: a.telefonoUrgencias } : {}), ...(a.correo ? { email: a.correo } : {}),
        ...(a.salud ? { health: a.salud } : {}), ...(a.situacionFamiliar ? { family: a.situacionFamiliar } : {}),
      };
      transact(`${existing ? 'Datos de' : 'Nuevo alumno'} ${full} (Claude)`, (tx) => {
        if (existing) {
          const cur = [...(existing.contacts ?? [])];
          for (const c of contacts) { const i = cur.findIndex((x) => norm(x.name) === norm(c.name)); if (i >= 0) cur[i] = { ...cur[i], ...c }; else cur.push(c); }
          const hist = [...(existing.history ?? [])];
          for (const h of history) if (!hist.some((x) => x.text === h.text)) hist.push(h);
          const ex = [...(existing.extra ?? [])];
          for (const e of extra) { const i = ex.findIndex((x) => norm(x.label) === norm(e.label)); if (i >= 0) ex[i] = e; else ex.push(e); }
          tx.patch('students', id, {
            ...fields, ...(cur.length ? { contacts: cur } : {}), ...(hist.length ? { history: hist } : {}), ...(ex.length ? { extra: ex } : {}),
            ...(a.observaciones ? { notes: existing.notes && !existing.notes.includes(a.observaciones) ? `${existing.notes}. ${a.observaciones}` : a.observaciones } : {}),
          });
        } else {
          const order = Math.max(-1, ...list.map((s) => s.order)) + 1;
          tx.put('students', {
            id, groupId: g.id, firstName: a.nombre.trim(), lastName: a.apellidos.trim(), order, ...fields,
            ...(contacts.length ? { contacts } : {}), ...(history.length ? { history } : {}), ...(extra.length ? { extra } : {}), ...(a.observaciones ? { notes: a.observaciones } : {}),
          } as Student);
        }
      });
      out.hecho.push(`${existing ? 'Datos actualizados de' : 'Alumno nuevo en ' + g.name + ':'} ${full}${contacts.length ? ` (${contacts.length} contacto${contacts.length > 1 ? 's' : ''})` : ''}.`);
      return;
    }
    case 'tutoria': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Tutoría: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      const id = `tu_c_${key}`;
      if (getDoc().tutorias[id]) return;
      transact('Tutoría (Claude)', (tx) => tx.put('tutorias', { id, studentId: s.id, date: fecha(a.fecha), ...(a.con ? { with: a.con } : {}), summary: a.resumen } as any));
      out.hecho.push(`Tutoría de ${s.firstName} del ${fecha(a.fecha).split('-').reverse().join('/')}.`);
      return;
    }
    case 'rubrica': {
      const id = `r_c_${key}`;
      if (getDoc().rubrics[id]) return;
      if (!a.criterios?.length) { out.problemas.push(`Rúbrica «${a.nombre}»: no trae criterios.`); return; }
      const spec = a.niveles?.length ? a.niveles.map((n) => ({ label: n.nombre, score: Number(n.puntos), ...(n.color ? { color: n.color } : {}) })) : defaultLevels(doc);
      if (spec.length < 2 || spec.some((l) => !l.label || !Number.isFinite(l.score))) { out.problemas.push(`Rúbrica «${a.nombre}»: los niveles no están bien.`); return; }
      const inOrder = spec.map((l, i) => ({ ...l, i }));               // como vienen (de menor a mayor)
      const levels = colorFromSets(doc, withIds(spec));                  // ordenados por puntos
      const idOf = (i: number) => levels[[...inOrder].sort((x, y) => x.score - y.score).findIndex((l) => l.i === i)].id;
      const criteria = a.criterios.map((c) => ({
        id: uid('c_'), name: c.nombre, weight: c.peso && c.peso > 0 ? c.peso : 1,
        descriptors: Object.fromEntries((c.descriptores ?? []).slice(0, spec.length).map((d, i) => [idOf(i), d])),
      }));
      transact(`Rúbrica ${a.nombre} (Claude)`, (tx) => tx.put('rubrics', {
        id, name: a.nombre.trim() || 'Rúbrica', levels, criteria, order: live(doc.rubrics).length,
        ...(a.asignatura ? { subject: a.asignatura } : {}), ...(a.carpeta ? { folder: a.carpeta } : {}), ...(a.descripcion ? { description: a.descripcion } : {}),
      } as any));
      out.hecho.push(`Rúbrica «${a.nombre}» en la biblioteca (${criteria.length} criterios, ${levels.map((l) => l.label).join(' / ')}).`);
      return;
    }
    case 'casilla': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      // Lista y casilla: se crean si no existen (ids fijos para no duplicar entre dispositivos).
      let l = findList(doc, gs.g.id, a.lista);
      if (!l) { createChecklist(gs.g.id, a.lista, [], `cl_c_${key}`); l = getDoc().checklists[`cl_c_${key}`]; }
      let it = findItem(l, a.casilla);
      if (!it) { addItem(l.id, a.casilla, a.fecha ? fecha(a.fecha) : undefined, a.pasos || a.paso ? STEPS : undefined); l = getDoc().checklists[l.id]; it = findItem(l, a.casilla)!; }
      const col = stepKey(it, a.paso);
      if (!col) { out.problemas.push(`«${it.name}» no tiene el paso «${a.paso}».`); return; }
      const st = findState(l, a.estado);
      if (!st) { out.problemas.push(`Lista «${l.name}»: no conozco el estado «${a.estado}».`); return; }
      const targets: Student[] = [];
      if (a.todosMenos) {
        const except = new Set<string>();
        for (const n of a.todosMenos) { const s = findStudent(gs.list, n); if (s) except.add(s.id); else out.problemas.push(`Lista «${l.name}»: no sé quién es «${n}».`); }
        targets.push(...gs.list.filter((s) => !except.has(s.id)));
        const rest = a.restoEstado ? findState(l, a.restoEstado) : undefined;
        if (rest) for (const s of gs.list.filter((x) => except.has(x.id))) setMark(l.id, col, s.id, rest.key);
      } else {
        for (const n of a.alumnos ?? []) { const s = findStudent(gs.list, n); if (s) targets.push(s); else out.problemas.push(`Lista «${l.name}»: no sé quién es «${n}».`); }
      }
      for (const s of targets) setMark(l.id, col, s.id, st.key, a.nota ?? markOf(getDoc(), col, s.id)?.note ?? null);
      out.hecho.push(`${l.name} › ${it.name}${a.paso ? ` (${a.paso})` : ''}: ${st.symbol} a ${a.todosMenos ? `todos menos ${a.todosMenos.join(', ')}` : targets.map((s) => s.firstName).join(', ') || 'nadie'}.`);
      return;
    }
    case 'recurso': {
      const id = `res_c_${key}`;
      if (getDoc().resources?.[id]) return;
      const url = normalizeUrl(a.enlace ?? '');
      if (!url) { out.problemas.push(`Recurso «${a.titulo}»: el enlace no es válido.`); return; }
      const tags = [...new Set((a.etiquetas ?? []).map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
      transact('Recurso (Claude)', (tx) => tx.put('resources', {
        id, title: a.titulo?.trim() || url, url, folder: a.carpeta?.trim() || 'Otros',
        ...(tags.length ? { tags } : {}), ...(a.notas ? { notes: a.notas } : {}), ...(a.asignatura ? { subject: a.asignatura } : {}),
      } as any));
      out.hecho.push(`Recurso «${a.titulo}» en «${a.carpeta || 'Otros'}».`);
      return;
    }
    case 'apunte': {
      const id = `n_c_${key}`;
      if (getDoc().notes?.[id]) return;
      let groupId: string | undefined;
      const ids: string[] = [];
      if (a.grupo) {
        const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
        groupId = gs.g.id;
        for (const n of a.alumnos ?? []) {
          const s = findStudent(gs.list, n);
          if (s) ids.push(s.id); else out.problemas.push(`Apunte: no sé quién es «${n}» en ${gs.g.name}; lo guardo sin él.`);
        }
      }
      const tags = [...new Set((a.etiquetas ?? []).map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
      transact('Anotación (Claude)', (tx) => tx.put('notes', {
        id, folder: a.carpeta?.trim() || 'Otros', text: a.texto, date: fecha(a.fecha ?? 'hoy'),
        ...(a.titulo ? { title: a.titulo } : {}), ...(tags.length ? { tags } : {}), ...(groupId ? { groupId } : {}), ...(ids.length ? { studentIds: ids } : {}),
      } as any));
      out.hecho.push(`Anotación en «${a.carpeta || 'Otros'}»${a.titulo ? `: ${a.titulo}` : ''}.`);
      return;
    }
    default:
      out.problemas.push(`No sé hacer «${(a as any).tipo}».`);
  }
}
