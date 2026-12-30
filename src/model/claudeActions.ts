import { applyGameRows, assignGameCodes, changeGameCodes } from './game';
import { addStudentDoc, docTemplates } from './prints';
import { compose, factsOf, noteOf, patchReport, suggestProfiles, templatesOf } from './informe';
import { describeRule, removeWatchRule, saveWatchRule } from './watch';
// Órdenes de Claude: lo que el maestro le pide en el chat («hoy no han venido Nerea, Javi y
// Pepe») llega como un archivo .json en la carpeta «Cuaderno del profesor – Claude» de su
// Drive y la app lo aplica al sincronizar. Las órdenes usan nombres (de grupo y de alumno),
// no ids: la app los busca y, si alguno no encaja, no se lo inventa: lo deja en el informe.
//
// Formato:
// { "cuaderno-acciones": 1, "acciones": [ { "tipo": "asistencia", ... }, ... ] }
import { addTodo, removeTodo } from './todos';
import { addSanction, nextSchoolDays, sanctionsOn, setSanctionDone } from './sanctions';
import { NP, childrenOf, colMax, parseGradeInput } from './grading';
import { addNode, createGroup, createNotebook, removeNotebook, fitSiblingsTo100, removeGroup, renameGroup, setGrade, sortGroupAlpha, suggestedPercent } from './actions';
import { periodsOf as termPeriods, setGroupObs, setJuntaObs } from './junta';
import { notebookAt, periodsOf as dayPeriods, replaceTimetable, setSlot, saveHoliday, saveSession, termRanges } from './planner';
import { addActa, syncEventTutoria } from './familyLog';
import { STEPS, addItem, createChecklist, findItem, findList, findState, markOf, patchChecklist, removeChecklist, setMark, stepKey } from './checklists';
import { normalizeUrl } from './planner';
import { colorFromSets, defaultLevels, withIds } from './rubricLevels';
import { applyFamily, parseBirth, parseFamilyTable } from './family';
import { live } from './grading';
import { matchStudent } from './pasteGrades';
import { getDoc, transact, uid } from './store';
import { mailSettings, markMail } from './mail';
import { fillDocTemplate, studentData } from './studentDocs';
import type { AttendanceStatus, Doc, EventKind, Group, Node, Student, WatchRule } from './types';
import { COLLECTIONS } from './types';
import { addCategory, categories } from './bank';
import { addBirthday, addMark, birthdays, parseRaceTime, setBudget, setGoal5k, setMeal } from './vida';
import { setCoachNote } from './entreno';
import { parseExercises, removeRoutine, routineId, routines, saveRoutine } from './rutinas';
import { saveDato } from './datos';
import { addExpense, addShopping, euros, moveWorkout, removeWorkout, saveWorkout, sportInfo, sportOf, workoutsOn } from './midia';
import { cleanFolder } from './resources';

/** Toda orden puede llevar `correo`: el id del mensaje de Gmail del que sale (ver src/model/mail.ts). */
export type Accion = AccionBase & { correo?: string };
type AccionBase =
  | { tipo: 'asistencia'; grupo: string; fecha: string; faltan?: string[]; justificadas?: string[]; retrasos?: string[]; restoPresentes?: boolean }
  | { tipo: 'familia'; grupo: string; tabla: string }
  | { tipo: 'tarea'; texto: string; fecha?: string; cambiar?: string; personal?: boolean }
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
  | { tipo: 'restaurar'; tareas: string[] }
  | { tipo: 'apoyos'; grupo: string; alumnos: string[]; acnee?: boolean; dea?: boolean; refLengua?: boolean; refMate?: boolean; comp?: boolean; absentismo?: boolean }
  | { tipo: 'evento'; titulo: string; fecha: string; inicio?: string; fin?: string; clase?: EventKind; grupo?: string; alumno?: string; nota?: string; lugar?: string; personal?: boolean }
  | { tipo: 'anotacion'; grupo: string; alumno: string; clase?: 'positivo' | 'negativo' | 'familia' | 'nota' | 'fuerte' | 'mejora'; texto: string; fecha?: string }
  | AccionAlumno
  | { tipo: 'tutoria'; grupo?: string; alumno: string; fecha: string; con?: string; resumen?: string; via?: string; motivo?: string; noAcudio?: boolean }
  | AccionRubrica
  | { tipo: 'casilla'; grupo: string; lista: string; casilla: string; paso?: string; pasos?: boolean; fecha?: string; estado?: string; alumnos?: string[]; todosMenos?: string[]; restoEstado?: string; nota?: string }
  | { tipo: 'recurso'; titulo: string; enlace?: string; archivo?: string; nombreArchivo?: string; tamano?: number; carpeta?: string; etiquetas?: string[]; notas?: string; asignatura?: string }
  | AccionNotas
  | AccionEstructura
  | { tipo: 'observacion'; grupo: string; alumno: string; texto: string; asignatura?: string; trimestre?: string | number; sustituir?: boolean }
  | { tipo: 'juego'; alumnos?: { codigo: string; apodo?: string; stats: Record<string, Record<string, [number, number]>> }[]; grupo?: string; codigos?: { alumno: string; codigo: string }[]; cambios?: { de: string; a: string }[]; renombrar?: boolean }
  | { tipo: 'informe'; grupo: string; alumno: string; trimestre?: string | number; plantillas?: string[]; junta?: string; familia?: string; medidas?: { texto: string; responsable?: string }[]; rellenar?: boolean }
  | { tipo: 'sesion'; grupo: string; asignatura: string; fecha: string; hora?: string; titulo?: string; detalle?: string; deberes?: string; diario?: string; hecha?: boolean }
  | { tipo: 'reunion'; titulo: string; fecha: string; hora?: string; acuerdos: string }
  | { tipo: 'castigo'; grupo: string; alumnos: string[]; que?: string; motivo?: string; fecha?: string; fechas?: string[]; dias?: number; aviso?: boolean; cumplido?: boolean }
  | { tipo: 'vacaciones'; nombre: string; desde: string; hasta?: string }
  | { tipo: 'documento'; clase: 'absentismo' | 'dia' | 'seguimiento' | 'libre'; titulo?: string; plantilla?: string; grupo?: string; alumno: string; fecha?: string; desde?: string; hasta?: string; texto?: string }
  | { tipo: 'cuaderno'; grupo: string; asignatura: string; color?: string; temas?: number; borrar?: boolean }
  | { tipo: 'hora'; dia: string | number; inicio: string; grupo?: string; asignatura?: string; texto?: string; quitar?: boolean }
  | { tipo: 'horario'; franjas: { inicio: string; fin: string; nombre?: string }[]; clases: { dia: string | number; inicio: string; grupo?: string; asignatura?: string; texto?: string }[] }
  | { tipo: 'grupo'; grupo: string; id?: string; crear?: boolean; curso?: string; nombre?: string; borrar?: boolean }
  | { tipo: 'vigilancia'; nombre: string; grupo?: string; alumno?: string; que: string; cuantas: number; periodo: 'mes' | 'seguidas' | 'dias' | number; tarea?: string; importante?: boolean; aviso?: boolean; quitar?: boolean; activa?: boolean }
  | { tipo: 'ordenar'; grupo: string }
  | { tipo: 'lista'; grupo: string; lista: string; nombre?: string; borrar?: boolean }
  | { tipo: 'limpiar'; tareas?: string[]; anotaciones?: string[]; apuntes?: string[]; alumnos?: string[]; renombrar?: { id: string; nombre?: string; apellidos?: string }[] }
  | { tipo: 'apunte'; carpeta: string; texto: string; titulo?: string; etiquetas?: string[]; fecha?: string; grupo?: string; alumnos?: string[] };

/**
 * Estructura de un trimestre (carpetas, categorías y columnas con sus pesos), p. ej. para traer un cuaderno de Additio.
 * Cada columna puede traer ya sus notas. Idempotente: los ids salen de la orden, así que aplicarla dos veces no duplica nada.
 */
export interface NodoEstructura {
  nombre: string; tipo: 'carpeta' | 'categoria' | 'columna'; peso?: number; sobre?: number;
  /** Columnas: 'numero' (por defecto) o 'texto' (p. ej. «Sí hechos»). */
  valores?: 'numero' | 'texto';
  /** Carpetas y categorías: 'ponderada' (por defecto), 'media' o 'suma'. */
  calculo?: 'ponderada' | 'media' | 'suma';
  hijos?: NodoEstructura[];
  notas?: { alumno: string; nota?: string | number | null; comentario?: string }[];
}
export interface AccionEstructura { tipo: 'estructura'; grupo: string; asignatura: string; trimestre?: string | number; nodos: NodoEstructura[] }

/**
 * Notas de una columna (p. ej. un examen). `columna` es su nombre o la ruta «Tema 3 > Exámenes > Examen tema 3»;
 * si no existe y la ruta lleva carpeta, se crea dentro (con `sobre` como nota máxima y `peso` si viene).
 * Cada nota: número («7,5»), aciertos («6/8»), «NP» o vacío para borrar. `fallos` y `fuertes` quedan en el
 * comentario de la celda y en la ficha del alumno (🎯 A mejorar / 💪 Punto fuerte), para los informes.
 */
export interface AccionNotas {
  tipo: 'notas'; grupo: string; asignatura: string; trimestre?: string | number; columna: string; sobre?: number; peso?: number; fecha?: string;
  notas: { alumno: string; nota?: string | number | null; comentario?: string; fallos?: string; fuertes?: string }[];
}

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
  // «5», «nº 5», «el 5», «número 5»: por número de lista.
  const n = name.trim().toLowerCase().match(/^(?:el\s+)?(?:n(?:º|o|úm(?:ero)?|um(?:ero)?)?\.?\s*)?(\d{1,2})$/);
  if (n) return list.find((s) => s.num === Number(n[1]));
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
  const perMail: Record<string, number> = {};
  const mails = new Set<string>();
  acciones.forEach((a, i) => {
    // Lo que sale de un correo tiene ids fijos (del id del mensaje): si la app y Claude lo hacen los dos, no se duplica.
    const m = a.correo ? String(a.correo).replace(/[^A-Za-z0-9]/g, '') : '';
    let k = `${key.replace(/[^A-Za-z0-9_-]/g, '')}_${i}`;
    if (m) {
      // Descartado por el maestro en «📥 Correo»: lo que llegue después (p. ej. de la tarea programada de Claude) no se hace.
      if (mailSettings().seen[String(a.correo)]?.st === 'ignorado') { if (!mails.has('!' + a.correo)) out.problemas.push(`El correo «${a.correo}» lo descartaste en 📥 Correo: no hago nada con él.`); mails.add('!' + a.correo); return; }
      const n = `${m}_${a.tipo}`; perMail[n] = (perMail[n] ?? 0) + 1; k = `m${n}${perMail[n] > 1 ? perMail[n] : ''}`; mails.add(String(a.correo));
    }
    try { one(a, out, k); } catch (e: any) { out.problemas.push(`${a.tipo}: ${e?.message ?? e}`); }
  });
  const ok = [...mails].filter((x) => !x.startsWith('!'));
  if (ok.length) markMail(ok, 'hecho', today());
  return out;
}

function groupStudents(doc: Doc, grupo: string | undefined, out: Informe, alumno?: string): { g: Group; list: Student[] } | null {
  let g = grupo ? findGroup(doc, grupo) : undefined;
  // Si el grupo no se encuentra (o no viene) pero el alumno solo está en un grupo, vale ese.
  if (!g && alumno) { const s = findStudent(live(doc.students), alumno); if (s) g = live(doc.groups).find((x) => x.id === s.groupId); }
  if (!g) { out.problemas.push(`No encuentro el grupo «${grupo ?? ''}».`); return null; }
  return { g, list: live(doc.students).filter((s) => s.groupId === g.id).sort((a, b) => a.order - b.order) };
}

function findNotebook(doc: Doc, groupId: string, subject: string, out: Informe) {
  const nbs = live(doc.notebooks).filter((n) => n.groupId === groupId);
  const ALIAS: Record<string, string> = { mates: 'matematicas', mate: 'matematicas', mat: 'matematicas', cono: 'conocimiento', ef: 'educacionfisica', fisica: 'educacionfisica', plastica: 'artistica', english: 'ingles' };
  const n0 = norm(subject);
  const n = ALIAS[n0] ?? n0;
  const uniq = (f: (x: string) => boolean) => { const h = nbs.filter((x) => f(norm(x.subject))); return h.length === 1 ? h[0] : undefined; };
  const hit = nbs.find((x) => norm(x.subject) === n)
    ?? uniq((x) => x.startsWith(n) || n.startsWith(x)) ?? uniq((x) => x.includes(n)) ?? (n.length >= 3 ? uniq((x) => x.startsWith(n.slice(0, 3))) : undefined);
  if (!hit) out.problemas.push(`No encuentro el cuaderno «${subject}» en ese grupo${nbs.length ? ` (hay: ${nbs.map((x) => x.subject).join(', ')})` : ''}.`);
  return hit;
}

/** Trimestre del cuaderno: por número («2»), por nombre, o el de hoy (sep–dic 1.º, ene–mar 2.º, abr–jun 3.º). */
function findTerm(doc: Doc, notebookId: string, t?: string | number) {
  const terms = live(doc.terms).filter((x) => x.notebookId === notebookId).sort((a, b) => a.order - b.order);
  if (t !== undefined && t !== '') {
    const k = String(t).match(/\d/)?.[0];
    if (k && terms[Number(k) - 1]) return { term: terms[Number(k) - 1], idx: Number(k) - 1 };
    const byName = terms.findIndex((x) => norm(x.name) === norm(String(t)));
    if (byName >= 0) return { term: terms[byName], idx: byName };
    return undefined;
  }
  const d = today();
  const idx = Math.max(0, termRanges(d).findIndex((r) => d >= r.from && d <= r.to));
  return terms[idx] ? { term: terms[idx], idx } : terms.length ? { term: terms[0], idx: 0 } : undefined;
}

/** Columna por nombre o ruta; la crea si no existe y la ruta tiene carpeta. */
function findOrCreateColumn(doc: Doc, termId: string, path: string, opts: { sobre?: number; peso?: number; fecha?: string }, out: Informe, key: string) {
  const made = doc.nodes[`n_c_${key}`];
  if (made && !made._del) return made;
  const parts = path.split(/\s*[>›/]\s*/).map((x) => x.trim()).filter(Boolean);
  const name = parts.pop()!;
  const nodes = live(doc.nodes).filter((x) => x.termId === termId);
  let parentId: string | null = null;
  for (const p of parts) {
    const kids: typeof nodes = childrenOf(getDoc(), termId, parentId).filter((x) => x.kind !== 'column');
    const hit = kids.find((x) => norm(x.name) === norm(p)) ?? nodes.find((x) => x.kind !== 'column' && norm(x.name) === norm(p) && (parentId === null || x.parentId === parentId));
    if (!hit) { out.problemas.push(`No encuentro «${p}» en ese trimestre.`); return undefined; }
    parentId = hit.id;
  }
  const cols = nodes.filter((x) => x.kind === 'column' && norm(x.name) === norm(name) && (!parts.length || x.parentId === parentId));
  if (cols.length === 1) return cols[0];
  if (cols.length > 1) { out.problemas.push(`Hay ${cols.length} columnas «${name}»: dime la ruta (Tema > Categoría > Columna).`); return undefined; }
  if (!parts.length) { out.problemas.push(`No encuentro la columna «${name}». Dime dónde crearla (p. ej. «Tema 3 > Exámenes > ${name}»).`); return undefined; }
  const sib = childrenOf(getDoc(), termId, parentId).map((x) => x.weight);
  const weight = opts.peso ?? suggestedPercent(sib);
  const id = addNode(termId, parentId, 'column', name, { ...(opts.sobre ? { max: opts.sobre } : {}), weight, ...(opts.fecha ? { date: opts.fecha } : {}) }, `n_c_${key}`);
  const fit = fitSiblingsTo100(id);
  out.hecho.push(`Columna nueva «${parts.join(' › ')} › ${name}»${opts.sobre ? ` (sobre ${opts.sobre})` : ''}${fit ? `; porcentajes: ${fit}` : ''}.`);
  return getDoc().nodes[id];
}


/** Pone las notas de una columna; devuelve «Nombre nota» de cada una. */
function putNotas(list: Student[], notebookId: string, col: Node, notas: AccionNotas['notas'], fechaTxt: string | undefined, out: Informe, key: string): string[] {
  const puestas: string[] = [];
  notas.forEach((n, i) => {
    const s = findStudent(list, n.alumno);
    if (!s) { out.problemas.push(`${col.name}: no sé quién es «${n.alumno}».`); return; }
    let value: number | string | null | undefined;
    if (n.nota !== undefined) {
      if ((col.type ?? 'number') === 'number' || col.type === 'rubric') {
    const r = parseGradeInput(String(n.nota ?? ''), colMax(col));
    if ('error' in r) { out.problemas.push(`${col.name} · ${s.firstName}: ${r.error}`); return; }
    value = r.value;
      } else value = n.nota === null ? null : String(n.nota);
    }
    const cur = getDoc().grades[`${col.id}|${s.id}`];
    const parts = [n.comentario, n.fuertes && `💪 ${n.fuertes}`, n.fallos && `🎯 ${n.fallos}`].filter(Boolean).join(' · ');
    const comment = parts ? (cur?.comment && !cur.comment.includes(parts) ? `${cur.comment} · ${parts}` : parts) : undefined;
    setGrade(col.id, s.id, value === undefined ? (cur && !cur._del ? cur.value : null) : value, comment);
    const d = fechaTxt ? fecha(fechaTxt) : today();
    transact('Ficha (Claude)', (tx) => {
      if (n.fuertes) tx.put('annotations', { id: `a_c_${key}_${i}_f`, studentId: s.id, date: d, kind: 'fuerte', notebookId: notebookId, text: `${col.name}: ${n.fuertes}` } as any);
      if (n.fallos) tx.put('annotations', { id: `a_c_${key}_${i}_m`, studentId: s.id, date: d, kind: 'mejora', notebookId: notebookId, text: `${col.name}: ${n.fallos}` } as any);
    });
    puestas.push(`${s.firstName}${value !== undefined && value !== null ? ` ${value === NP ? 'NP' : String(value).replace('.', ',')}` : ''}`);
  });
  return puestas;
}

function one(a: Accion, out: Informe, key: string) {
  const doc = getDoc();
  // Lo personal va en la app «Mi día», no aquí.
  if (['entreno', 'rutina', 'objetivo', 'entrenador', 'dato', 'compra', 'gasto', 'cumple', 'marca', 'tope', 'menu'].includes(a.tipo) || (a as { personal?: boolean }).personal) {
    out.problemas.push(`«${a.tipo}» es personal: pégalo en la app «Mi día».`);
    return;
  }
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
    case 'apoyos': {
      // Apoyos del alumno (para actas e informes): solo cambia lo que viene (true/false).
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const flags = (['acnee', 'refLengua', 'refMate', 'comp', 'absentismo'] as const).filter((k) => typeof a[k] === 'boolean');
      const names: string[] = [];
      transact('Apoyos (Claude)', (tx) => {
        for (const n of a.alumnos ?? []) {
          const st = findStudent(gs.list, n);
          if (!st) { out.problemas.push(`Apoyos: no sé quién es «${n}» en ${gs.g.name}.`); continue; }
          const ap: Record<string, boolean | undefined> = { ...(st.apoyos ?? {}) };
          for (const k of flags) ap[k] = a[k] ? true : undefined;
          const clean = Object.fromEntries(Object.entries(ap).filter(([, v]) => v));
          tx.patch('students', st.id, { apoyos: Object.keys(clean).length ? clean : undefined, ...(typeof a.dea === 'boolean' ? { dea: a.dea || undefined } : {}) });
          names.push(st.firstName);
        }
      });
      if (names.length) out.hecho.push(`Apoyos en ${gs.g.name} (${[...flags, ...(typeof a.dea === 'boolean' ? ['dea'] : [])].join(', ')}): ${names.join(', ')}.`);
      return;
    }
    case 'restaurar': {
      // Recupera tareas borradas (por id, de cuaderno.json), sin hacer y sin enlace a Google Tasks: se vuelven a subir.
      const back = (a.tareas ?? []).map((id) => getDoc().todos[id]).filter((t) => t && t._del);
      if (!back.length) return;
      transact('Recuperar tareas (Claude)', (tx) => {
        for (const t of back) {
          const { _ts, _dev, _del, gtaskId, done, doneOn, ...rest } = t as any;
          tx.put('todos', rest);
        }
      });
      out.hecho.push(`Recuperadas ${back.length} tareas: ${back.map((t) => `«${t.text.slice(0, 40)}»`).join(', ')}.`);
      return;
    }
    case 'tarea': {
      // `cambiar`: id de una tarea que ya existe (sale de leer cuaderno.json) → se cambian su texto y su fecha.
      if (a.cambiar) {
        const t = getDoc().todos[a.cambiar];
        if (!t || t._del) { out.problemas.push(`No encuentro la tarea «${a.texto}».`); return; }
        transact('Cambiar tarea (Claude)', (tx) => tx.patch('todos', t.id, { ...(a.texto ? { text: a.texto } : {}), ...(a.fecha ? { due: fecha(a.fecha) } : {}) }));
        out.hecho.push(`Tarea cambiada: «${a.texto || t.text}»${a.fecha ? ` para el ${fecha(a.fecha).split('-').reverse().join('/')}` : ''}.`);
        return;
      }
      if (getDoc().todos[`td_c_${key}`]) return; // ya aplicada en otro dispositivo
      if (addTodo(a.texto, today(), { id: `td_c_${key}`, ...(a.personal ? { personal: true } : {}) })) {
        if (a.fecha) transact('Fecha de la tarea', (tx) => tx.patch('todos', `td_c_${key}`, { due: fecha(a.fecha) }), { auto: true });
        out.hecho.push(`Tarea: «${a.texto}»${a.fecha ? ` para el ${fecha(a.fecha).split('-').reverse().join('/')}` : ''}.`);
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
      transact(`Nuevo evento «${a.titulo}» (Claude)`, (tx) => {
        const ev = {
          id, title: a.titulo, date: fecha(a.fecha), kind: a.clase ?? 'otro',
          ...(a.inicio ? { start: a.inicio } : {}), ...(a.fin ? { endTime: a.fin } : {}), ...(groupId ? { groupId } : {}),
          ...(studentId ? { studentId } : {}), ...(a.nota ? { notes: a.nota } : {}), ...(a.lugar ? { place: a.lugar } : {}),
          ...(a.inicio ? { remind: [60] } : { remind: [1440] }), ...(a.personal ? { personal: true } : {}),
        } as any;
        tx.put('events', ev);
        syncEventTutoria(tx, ev, id);
      });
      out.hecho.push(`Evento «${a.titulo}» el ${fecha(a.fecha).split('-').reverse().join('/')}${a.inicio ? ` a las ${a.inicio}` : ''}.`);
      return;
    }
    case 'anotacion': {
      const gs = groupStudents(doc, a.grupo, out, a.alumno); if (!gs) return;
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
      const gs = groupStudents(doc, a.grupo, out, a.alumno); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Tutoría: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      const id = `tu_c_${key}`;
      if (getDoc().tutorias[id]) return;
      if (a.via && a.via !== 'Tutoría') {
        transact('Contacto con la familia (Claude)', (tx) => tx.put('tutorias', { id, studentId: s.id, date: fecha(a.fecha), via: a.via, ...(a.motivo ? { reason: a.motivo } : {}), ...(a.con ? { with: a.con } : {}), summary: a.resumen } as any));
        out.hecho.push(`${a.via} con la familia de ${s.firstName} del ${fecha(a.fecha).split('-').reverse().join('/')}.`);
        return;
      }
      const r = addActa(s.id, fecha(a.fecha), a.resumen?.trim() || (a.noAcudio ? `${a.con || 'La familia'} no acudió a la tutoría.` : ''), { with: a.con, id, noShow: !!a.noAcudio });
      out.hecho.push(`${r.created ? 'Tutoría' : 'Acta añadida a la tutoría'} de ${s.firstName} del ${fecha(a.fecha).split('-').reverse().join('/')} (historial con la familia).`);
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
    case 'notas': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const nb = findNotebook(doc, gs.g.id, a.asignatura, out); if (!nb) return;
      const t = findTerm(doc, nb.id, a.trimestre);
      if (!t) { out.problemas.push(`${nb.subject}: no encuentro el trimestre «${a.trimestre}».`); return; }
      // Idempotente: si esta orden ya creó la columna en otro dispositivo, no la duplica.
      const col = findOrCreateColumn(getDoc(), t.term.id, a.columna, { sobre: a.sobre, peso: a.peso, fecha: a.fecha ? fecha(a.fecha) : undefined }, out, key);
      if (!col) return;
      const puestas = putNotas(gs.list, nb.id, col, a.notas, a.fecha, out, key);
      if (puestas.length) out.hecho.push(`${nb.subject} › ${t.term.name} › ${col.name}: ${puestas.join(', ')}.`);
      return;
    }
    case 'estructura': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const nb = findNotebook(doc, gs.g.id, a.asignatura, out); if (!nb) return;
      const t = findTerm(doc, nb.id, a.trimestre);
      if (!t) { out.problemas.push(`${nb.subject}: no encuentro el trimestre «${a.trimestre}».`); return; }
      const CALC = { ponderada: 'weighted', media: 'mean', suma: 'sum' } as const;
      let cols = 0, notas = 0;
      const walk = (list: NodoEstructura[], parentId: string | null, path: string) => list.forEach((n, i) => {
        const id = `n_e_${key}${path}_${i}`;
        const kind = n.tipo === 'carpeta' ? 'folder' : n.tipo === 'categoria' ? 'category' : 'column';
        if (!getDoc().nodes[id] || getDoc().nodes[id]._del) {
          addNode(t.term.id, parentId, kind, n.nombre.trim(), {
            weight: n.peso ?? 1,
            ...(kind === 'column' ? { type: n.valores === 'texto' ? 'text' : 'number', ...(n.sobre ? { max: n.sobre } : {}) } : { calc: CALC[n.calculo ?? 'ponderada'] }),
          }, id);
        }
        if (kind === 'column') {
          cols++;
          if (n.notas?.length) notas += putNotas(gs.list, nb.id, getDoc().nodes[id], n.notas, undefined, out, `${key}${path}_${i}`).length;
        } else walk(n.hijos ?? [], id, `${path}_${i}`);
      });
      walk(a.nodos, null, '');
      out.hecho.push(`${nb.subject} › ${t.term.name}: estructura con ${cols} columnas y ${notas} notas.`);
      return;
    }
    case 'observacion': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Observación: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      if (a.asignatura) {
        const nb = findNotebook(doc, gs.g.id, a.asignatura, out); if (!nb) return;
        const t = findTerm(doc, nb.id, a.trimestre);
        const period = t ? `T${t.idx + 1}` : 'T1';
        const prev = doc.juntas?.[`nb|${nb.id}|${period}|${s.id}`];
        const old = prev && !prev._del ? prev.text?.trim() : '';
        if (old?.includes(a.texto.trim())) return;
        setJuntaObs(nb.id, period, s.id, a.sustituir || !old ? a.texto.trim() : `${old} ${a.texto.trim()}`);
        out.hecho.push(`Observación de ${s.firstName} en ${nb.subject} (${termPeriods(doc, nb.id).find((p) => p.key === period)?.label ?? period}).`);
      } else {
        const d = today();
        const idx = Math.max(0, termRanges(d).findIndex((r) => d >= r.from && d <= r.to));
        const period = a.trimestre ? `T${String(a.trimestre).match(/\d/)?.[0] ?? idx + 1}` : `T${idx + 1}`;
        const prev = doc.juntas?.[`group|${gs.g.id}|${period}|${s.id}`];
        const old = prev && !prev._del ? prev.text?.trim() : '';
        if (old?.includes(a.texto.trim())) return;
        setGroupObs(gs.g.id, period, s.id, a.sustituir || !old ? a.texto.trim() : `${old} ${a.texto.trim()}`);
        out.hecho.push(`Observación general de ${s.firstName} (${period}).`);
      }
      return;
    }
    case 'juego': {
      if (a.cambios?.length) {
        const c = changeGameCodes(getDoc(), a.cambios);
        out.hecho.push(`Códigos del juego: ${c.changed} cambiados${c.already ? `, ${c.already} ya estaban` : ''}.`);
        if (c.unknown.length) out.problemas.push(`Códigos del juego: ningún alumno tiene ${c.unknown.join(', ')}.`);
        if (!a.codigos?.length && !a.alumnos?.length) return;
      }
      if (a.codigos?.length) {
        const g = a.grupo ? findGroup(doc, a.grupo) : undefined;
        if (a.grupo && !g) { out.problemas.push(`No encuentro el grupo «${a.grupo}».`); return; }
        const c = assignGameCodes(getDoc(), a.codigos.map((x) => ({ name: x.alumno, code: String(x.codigo).trim().toUpperCase() })), g?.id, !!a.renombrar);
        out.hecho.push(`Códigos del juego: ${c.set.length} puestos${a.renombrar ? `, ${c.renamed.length} nombres cambiados` : ''}${c.same.length ? `, ${c.same.length} ya estaban` : ''}.`);
        if (c.renamed.length) out.hecho.push(`Nombres cambiados: ${c.renamed.join('; ')}.`);
        if (c.missing.length) out.problemas.push(`Códigos del juego: no encuentro a ${c.missing.join(', ')}.`);
        if (!a.alumnos?.length) return;
      }
      const r = applyGameRows(getDoc(), a.alumnos ?? []);
      out.hecho.push(`«Aventura en el Cole»: datos de ${r.matched.length} alumno(s).`);
      if (r.unknown.length) out.problemas.push(`Juego: estos códigos no están en ningún «Usuario juego» de la ficha: ${r.unknown.join(', ')}.`);
      return;
    }
    case 'informe': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Informe: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      const d = today();
      const idx = Math.max(0, termRanges(d).findIndex((r) => d >= r.from && d <= r.to));
      const period = a.trimestre ? (/^f/i.test(String(a.trimestre)) ? 'F' : `T${String(a.trimestre).match(/\d/)?.[0] ?? idx + 1}`) : `T${idx + 1}`;
      const tpls = templatesOf(getDoc());
      const norm = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const profiles = a.plantillas?.map((p) => tpls.find((t) => t.id === p || norm(t.name).includes(norm(p)))?.id)
        .filter((x): x is string => !!x);
      if (a.plantillas && profiles!.length < a.plantillas.length) out.problemas.push(`Informe de ${s.firstName}: alguna plantilla no existe (${a.plantillas.join(', ')}).`);
      const cur = noteOf(getDoc(), gs.g.id, period, s.id);
      const measures = [...(cur?.measures ?? [])];
      for (const m of a.medidas ?? []) if (m.texto?.trim() && !measures.some((x) => x.text === m.texto.trim()))
        measures.push({ id: `m_${s.id}_${period}_${measures.length}`, text: m.texto.trim(), ...(m.responsable ? { who: m.responsable } : {}) });
      const patch: Parameters<typeof patchReport>[3] = { measures };
      if (profiles) patch.profiles = profiles;
      if (a.junta?.trim()) patch.report = a.junta.trim();
      if (a.familia?.trim()) patch.family = a.familia.trim();
      if (a.rellenar && !a.junta && !a.familia) {
        const f = factsOf(getDoc(), gs.g.id, period, s.id);
        const t = compose(getDoc(), f, profiles ?? cur?.profiles ?? suggestProfiles(f), measures);
        patch.report = t.junta; patch.family = t.family; patch.profiles = profiles ?? cur?.profiles ?? suggestProfiles(f);
      }
      patchReport(gs.g.id, period, s.id, patch, 'Informe desde el chat');
      out.hecho.push(`Informe de ${s.firstName} (${period})${measures.length > (cur?.measures?.length ?? 0) ? ` con ${measures.length - (cur?.measures?.length ?? 0)} medida(s) nueva(s)` : ''}.`);
      return;
    }
    case 'reunion': {
      // Lo tratado en una reunión: se añade a la del calendario de ese día (la única, o la del mismo título) o se crea.
      const d = fecha(a.fecha);
      const same = live(getDoc().events).filter((e) => e.kind === 'reunion' && !e.personal && e.date === d);
      const hit = same.find((e) => norm(e.title) === norm(a.titulo)) ?? same.find((e) => norm(e.title).includes(norm(a.titulo)) || norm(a.titulo).includes(norm(e.title)));
      const id = hit?.id ?? `ev_c_${key}`;
      if (hit?.acuerdos?.includes(a.acuerdos.trim())) return;
      transact(`Reunión «${a.titulo}» (Claude)`, (tx) => hit
        ? tx.patch('events', id, { acuerdos: [hit.acuerdos, a.acuerdos.trim()].filter(Boolean).join('\n') })
        : tx.put('events', { id, title: a.titulo, date: d, kind: 'reunion', ...(a.hora ? { start: a.hora } : {}), acuerdos: a.acuerdos.trim(), remind: [] } as any));
      out.hecho.push(`Reunión «${hit?.title ?? a.titulo}» del ${d.split('-').reverse().join('/')}: acuerdos apuntados`);
      return;
    }
    case 'sesion': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const nb = findNotebook(doc, gs.g.id, a.asignatura, out); if (!nb) return;
      const d = fecha(a.fecha);
      const ps = dayPeriods(doc).filter((p) => !p.label && notebookAt(doc, d, p.id) === nb.id);
      const p = a.hora ? ps.find((x) => x.start === a.hora) ?? ps.find((x) => x.start <= a.hora! && x.end > a.hora!) : ps[0];
      if (!p) { out.problemas.push(`${nb.subject}: el ${d.split('-').reverse().join('/')} no tiene sesión en el horario${a.hora ? ` a las ${a.hora}` : ''}.`); return; }
      saveSession(d, p.id, {
        ...(a.titulo !== undefined ? { title: a.titulo } : {}), ...(a.detalle !== undefined ? { plan: a.detalle } : {}),
        ...(a.deberes !== undefined ? { homework: a.deberes } : {}), ...(a.diario !== undefined ? { diary: a.diario } : {}),
        ...(a.hecha !== undefined ? { done: a.hecha } : {}),
      }, 'Sesión (Claude)');
      out.hecho.push(`Planificador: ${nb.subject} ${d.split('-').reverse().join('/')} ${p.start}${a.titulo ? ` «${a.titulo}»` : ''}.`);
      return;
    }
    case 'castigo': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const ids: string[] = [];
      for (const n of a.alumnos ?? []) { const s = findStudent(gs.list, n); if (s) ids.push(s.id); else out.problemas.push(`Castigo: no sé quién es «${n}» en ${gs.g.name}.`); }
      if (!ids.length) return;
      const names = ids.map((id) => doc.students[id].firstName).join(', ');
      if (a.cumplido) {
        // «Pepe ya ha cumplido»: marca como cumplidos los castigos de ese día (o de hoy).
        const d = fecha(a.fecha);
        const hits = sanctionsOn(getDoc(), d, gs.g.id).filter((x) => ids.includes(x.studentId));
        hits.forEach((x) => setSanctionDone(x.id, true, today()));
        if (hits.length) out.hecho.push(`Castigo cumplido: ${names} (${d.split('-').reverse().join('/')}).`);
        else out.problemas.push(`No hay castigos de ${names} el ${d.split('-').reverse().join('/')}.`);
        return;
      }
      const dates = a.fechas?.length ? a.fechas.map((f) => fecha(f)) : nextSchoolDays(fecha(a.fecha), Math.max(1, a.dias ?? 1));
      addSanction({ studentIds: ids, dates, what: a.que || 'Sin recreo', reason: a.motivo, phone: a.aviso !== false, seriesId: `sr_c_${key}` });
      out.hecho.push(`⛔ ${a.que || 'Sin recreo'}: ${names} (${dates.map((d) => d.split('-').reverse().slice(0, 2).join('/')).join(', ')}).`);
      return;
    }
    case 'cuaderno': {
      // Asignatura dentro de un grupo (si ya existe, solo cambia el color).
      const g = findGroup(doc, a.grupo);
      if (!g) { out.problemas.push(`No encuentro el grupo «${a.grupo}».`); return; }
      const ex = live(doc.notebooks).find((n) => n.groupId === g.id && norm(n.subject) === norm(a.asignatura));
      if (a.borrar) {
        if (!ex) { out.problemas.push(`No encuentro el cuaderno «${a.asignatura}» en ${g.name}.`); return; }
        removeNotebook(ex.id);
        out.hecho.push(`Cuaderno borrado: ${g.name} · ${ex.subject} (y sus horas del horario).`);
        return;
      }
      const id = ex?.id ?? createNotebook(g.id, a.asignatura.trim(), a.temas ?? 0, undefined, `nb_c_${key}`);
      if (a.color) transact('Color del cuaderno', (tx) => tx.patch('notebooks', id, { color: a.color }));
      if (!ex) out.hecho.push(`Cuaderno creado: ${g.name} · ${a.asignatura.trim()}.`);
      return;
    }
    case 'hora': {
      // Cambia una sola hora del horario semanal, sin tocar lo demás.
      const names = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
      const day = typeof a.dia === 'number' ? a.dia : names.indexOf(norm(a.dia)) + 1;
      const p = dayPeriods(getDoc()).find((x) => !x.label && x.start === a.inicio.trim().padStart(5, '0'));
      if (day < 1 || day > 5 || !p) { out.problemas.push(`Horario: no hay ninguna clase el ${a.dia} a las ${a.inicio}.`); return; }
      const when = `${['lunes', 'martes', 'miércoles', 'jueves', 'viernes'][day - 1]} ${p.start}`;
      if (a.quitar) { setSlot(day, p.id, null); out.hecho.push(`Horario: ${when}, libre.`); return; }
      if (a.grupo && a.asignatura) {
        const g = findGroup(getDoc(), a.grupo);
        const nb = g && live(getDoc().notebooks).find((n) => n.groupId === g.id && norm(n.subject) === norm(a.asignatura!));
        if (!nb) { out.problemas.push(`Horario: no encuentro ${a.grupo} · ${a.asignatura}.`); return; }
        setSlot(day, p.id, { notebookId: nb.id });
      } else if (a.texto?.trim()) setSlot(day, p.id, { text: a.texto });
      else { out.problemas.push(`Horario: falta qué poner el ${when}.`); return; }
      out.hecho.push(`Horario: ${when}, ${a.texto?.trim() || `${a.asignatura} ${a.grupo}`}.`);
      return;
    }
    case 'horario': {
      const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes'];
      const hhmm = (t: string) => { const m = /^(\d{1,2})[:.h]?(\d{2})?/.exec(t.trim()); return m ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : t; };
      const slots: { day: number; start: string; notebookId?: string; text?: string }[] = [];
      for (const c of a.clases) {
        const day = typeof c.dia === 'number' ? c.dia : DAYS.indexOf(norm(c.dia)) + 1;
        if (day < 1 || day > 5) { out.problemas.push(`Horario: no entiendo el día «${c.dia}».`); continue; }
        if (c.grupo && c.asignatura) {
          const g = findGroup(getDoc(), c.grupo);
          const nb = g && live(getDoc().notebooks).find((n) => n.groupId === g.id && norm(n.subject) === norm(c.asignatura!));
          if (!nb) { out.problemas.push(`Horario: no encuentro ${c.grupo} · ${c.asignatura}.`); continue; }
          slots.push({ day, start: hhmm(c.inicio), notebookId: nb.id });
        } else if (c.texto) slots.push({ day, start: hhmm(c.inicio), text: c.texto });
      }
      replaceTimetable(key, a.franjas.map((f) => ({ start: hhmm(f.inicio), end: hhmm(f.fin), label: f.nombre })), slots);
      out.hecho.push(`Horario semanal: ${a.franjas.length} franjas, ${slots.length} clases.`);
      return;
    }
    case 'grupo': {
      // Crear, renombrar o borrar un grupo. Si hay dos con el mismo nombre, Claude manda también el id.
      const all = live(doc.groups);
      if (a.crear) {
        if (findGroup(doc, a.grupo) && norm(findGroup(doc, a.grupo)!.name) === norm(a.grupo)) { out.problemas.push(`Ya hay un grupo «${a.grupo}».`); return; }
        createGroup(a.grupo.trim(), a.curso, `g_c_${key}`);
        out.hecho.push(`Grupo creado: ${a.grupo.trim()}.`);
        return;
      }
      const same = all.filter((g) => norm(g.name) === norm(a.grupo));
      const g = a.id ? all.find((x) => x.id === a.id) : same.length === 1 ? same[0] : same.length ? undefined : findGroup(doc, a.grupo);
      if (!g) { out.problemas.push(same.length > 1 ? `Hay ${same.length} grupos «${a.grupo}»: no sé cuál.` : `No encuentro el grupo «${a.grupo}».`); return; }
      if (a.borrar) {
        const n = live(doc.students).filter((x) => x.groupId === g.id).length;
        removeGroup(g.id);
        out.hecho.push(`Grupo borrado: ${g.name} (${n} alumno${n === 1 ? '' : 's'}). Se puede deshacer con ↶.`);
        return;
      }
      if (a.nombre?.trim()) { renameGroup(g.id, a.nombre.trim()); out.hecho.push(`Grupo «${g.name}» → «${a.nombre.trim()}».`); }
      return;
    }
    case 'vigilancia': {
      // Regla de vigilancia: «más de 5 faltas injustificadas en un mes → avisar y tarea Llamar a la familia».
      let groupId: string | undefined; let studentId: string | undefined;
      if (a.grupo) {
        const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
        groupId = gs.g.id;
        if (a.alumno) { const st = findStudent(gs.list, a.alumno); if (!st) { out.problemas.push(`Vigilancia: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; } studentId = st.id; }
      } else if (a.alumno) { out.problemas.push(`Vigilancia de «${a.alumno}»: dime también el grupo.`); return; }
      const existing = live(doc.watchRules ?? {}).find((x) => norm(x.name) === norm(a.nombre) && x.groupId === groupId && x.studentId === studentId);
      if (a.quitar) {
        if (existing) { removeWatchRule(existing.id); out.hecho.push(`Regla quitada: ${a.nombre}.`); } else out.problemas.push(`No encuentro la regla «${a.nombre}».`);
        return;
      }
      const w = norm(a.que);
      const what: WatchRule['what'] = w.includes('negativ') ? 'negativos' : w.includes('retras') ? 'retrasos'
        : w.includes('injustif') ? 'injustificadas' : w.includes('justif') ? 'justificadas' : 'faltas';
      const period: WatchRule['period'] = typeof a.periodo === 'number' ? 'dias' : a.periodo;
      const id = existing?.id ?? `wr_c_${key}`;
      saveWatchRule({
        id, name: a.nombre.trim(), groupId, studentId, what, count: Math.max(1, Math.round(a.cuantas)), period,
        ...(typeof a.periodo === 'number' ? { days: a.periodo } : {}),
        task: a.tarea?.trim() || undefined, important: a.importante !== false, phone: !!a.aviso, off: a.activa === false,
      });
      const r = getDoc().watchRules[id];
      out.hecho.push(`🚨 Regla «${r.name}» (${studentId ? doc.students[studentId].firstName : groupId ? doc.groups[groupId].name : 'todos los grupos'}): ${describeRule(r)}.`);
      return;
    }
    case 'documento': {
      const gs = groupStudents(doc, a.grupo, out, a.alumno); if (!gs) return;
      const s = findStudent(gs.list, a.alumno);
      if (!s) { out.problemas.push(`Documento: no sé quién es «${a.alumno}» en ${gs.g.name}.`); return; }
      const tpl = a.plantilla ? docTemplates(getDoc()).find((t) => norm(t.name) === norm(a.plantilla!)) : undefined;
      if (a.plantilla && !tpl) { out.problemas.push(`Documento: no tengo ninguna plantilla «${a.plantilla}».`); return; }
      if (!tpl && !['absentismo', 'dia', 'seguimiento', 'libre'].includes(a.clase)) { out.problemas.push(`Documento: no conozco la clase «${a.clase}» (absentismo, dia, seguimiento o libre).`); return; }
      const from = a.clase === 'dia' ? fecha(a.fecha ?? a.desde) : fecha(a.desde);
      const to = a.clase === 'dia' ? from : fecha(a.hasta);
      if (getDoc().prints?.[`pr_c_${key}`]) return;
      const id = addStudentDoc(tpl ? 'libre' : a.clase, s.id, from, to, today(), `pr_c_${key}`, { title: a.titulo, tplId: tpl?.id });
      // El texto puede traer huecos ({alumno}, {faltas}…): se rellenan con los datos del alumno.
      if (a.texto?.trim()) transact('Documento (Claude)', (tx) => tx.patch('prints', id, { text: fillDocTemplate(a.texto!, studentData(getDoc(), s.id, from, to, today())) }));
      out.hecho.push(`Documento preparado en 🖨 Imprimir: ${getDoc().prints[id]?.title}.`);
      return;
    }
    case 'vacaciones': {
      const id = `hol_c_${key}`;
      if (getDoc().holidays?.[id]) return;
      saveHoliday({ id, name: a.nombre, from: fecha(a.desde), to: a.hasta ? fecha(a.hasta) : undefined });
      out.hecho.push(`No lectivo: ${a.nombre} (${fecha(a.desde).split('-').reverse().join('/')}${a.hasta ? `–${fecha(a.hasta).split('-').reverse().join('/')}` : ''}).`);
      return;
    }
    case 'recurso': {
      const id = `res_c_${key}`;
      if (getDoc().resources?.[id]) return;
      // Un archivo que Claude ha subido a «Cuaderno del profesor/archivos» con el nombre f_….ext.
      const file = /^f_[A-Za-z0-9_-]+\.[a-z0-9]{1,5}$/.test(a.archivo ?? '') ? a.archivo! : undefined;
      const url = file ? undefined : normalizeUrl(a.enlace ?? '');
      if (!file && !url) { out.problemas.push(`Recurso «${a.titulo}»: falta un enlace o un archivo válido.`); return; }
      const tags = [...new Set((a.etiquetas ?? []).map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
      transact('Recurso (Claude)', (tx) => tx.put('resources', {
        id, title: a.titulo?.trim() || a.nombreArchivo || url || file, folder: cleanFolder(a.carpeta ?? ''),
        ...(url ? { url } : { fileId: file, fileName: a.nombreArchivo || file, ...(a.tamano ? { size: a.tamano } : {}) }),
        ...(tags.length ? { tags } : {}), ...(a.notas ? { notes: a.notas } : {}), ...(a.asignatura ? { subject: a.asignatura } : {}),
      } as any));
      out.hecho.push(`Recurso «${a.titulo}» en «${a.carpeta || 'Otros'}».`);
      return;
    }
    case 'lista': {
      // Cambiar el nombre de una lista de control o borrarla (se puede deshacer con ↶).
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const l = findList(doc, gs.g.id, a.lista);
      if (!l) { if (!a.borrar) out.problemas.push(`${gs.g.name}: no encuentro la lista «${a.lista}».`); return; }
      if (a.borrar) { removeChecklist(l.id); out.hecho.push(`Lista «${l.name}» borrada.`); return; }
      if (a.nombre?.trim() && a.nombre.trim() !== l.name) { patchChecklist(l.id, { name: a.nombre.trim() }, 'Cambiar el nombre de la lista'); out.hecho.push(`Lista «${l.name}» → «${a.nombre.trim()}».`); }
      return;
    }
    case 'ordenar': {
      const gs = groupStudents(doc, a.grupo, out); if (!gs) return;
      const n = sortGroupAlpha(gs.g.id);
      out.hecho.push(`Lista de ${gs.g.name} ordenada por apellidos y numerada del 1 al ${n}.`);
      return;
    }
    case 'limpiar': {
      // Borra por id (los ids salen de leer cuaderno.json); se puede deshacer con ↶.
      const tds = (a.tareas ?? []).filter((id) => doc.todos[id] && !doc.todos[id]._del);
      const ans = (a.anotaciones ?? []).filter((id) => doc.annotations[id] && !doc.annotations[id]._del);
      const aps = (a.apuntes ?? []).filter((id) => doc.notes?.[id] && !doc.notes[id]._del);
      tds.forEach((id) => removeTodo(id));
      if (aps.length) transact('Quitar anotaciones (Claude)', (tx) => aps.forEach((id) => tx.remove('notes', id)));
      if (ans.length) transact('Quitar anotaciones (Claude)', (tx) => ans.forEach((id) => tx.remove('annotations', id)));
      if (tds.length || ans.length || aps.length) out.hecho.push(`Quitadas ${tds.length} tareas y ${ans.length + aps.length} anotaciones.`);
      // Alumnos duplicados o creados por error: se quitan con todo lo suyo (notas, asistencia, casillas…).
      const als = (a.alumnos ?? []).filter((id) => doc.students[id] && !doc.students[id]._del);
      if (als.length) {
        const ids = new Set(als);
        transact('Quitar alumnos duplicados (Claude)', (tx) => {
          for (const c of COLLECTIONS) {
            if (c === 'students') continue;
            for (const rec of Object.values(getDoc()[c] as Record<string, any>)) if (!rec._del && ids.has(rec.studentId)) tx.remove(c, rec.id);
          }
          als.forEach((id) => tx.remove('students', id));
        });
        out.hecho.push(`Quitados ${als.length} alumnos duplicados: ${als.map((id) => `${doc.students[id].firstName} ${doc.students[id].lastName}`).join(', ')}.`);
      }
      const ren = (a.renombrar ?? []).filter((x) => doc.students[x.id] && !doc.students[x.id]._del);
      if (ren.length) {
        transact('Corregir nombres (Claude)', (tx) => ren.forEach((x) => tx.patch('students', x.id, {
          ...(x.nombre?.trim() ? { firstName: x.nombre.trim() } : {}), ...(x.apellidos?.trim() ? { lastName: x.apellidos.trim() } : {}) })));
        out.hecho.push(`Nombres corregidos: ${ren.map((x) => `${x.nombre ?? doc.students[x.id].firstName} ${x.apellidos ?? doc.students[x.id].lastName}`).join(', ')}.`);
      }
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
