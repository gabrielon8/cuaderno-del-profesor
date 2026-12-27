import { dayClasses, type ClassEntry } from './classReport';
import { childrenOf, live, nodeValue } from './grading';
import { addDays, isDayOff, weekday, weekStart } from './planner';
import type { CalEvent, Doc, Node, Student } from './types';

/**
 * «📁 Documentación»: los papeles que pide el centro (programación de aula, diario, registro de asistencia,
 * cuaderno de reuniones y progreso por alumno). No se escriben aparte: salen de lo que ya hay en el
 * planificador, el diario, la asistencia, el calendario y las notas.
 */
export type DocKind = 'programacion' | 'diario' | 'asistencia' | 'reuniones' | 'progreso';
export const DOC_KINDS: { k: DocKind; icon: string; label: string; from: string }[] = [
  { k: 'programacion', icon: '🗓', label: 'Programación de aula', from: 'de lo que pones en cada sesión del planificador' },
  { k: 'diario', icon: '📖', label: 'Diario de aula', from: 'del «Qué se hizo» de cada clase' },
  { k: 'asistencia', icon: '🙋', label: 'Registro de asistencia', from: 'de pasar lista' },
  { k: 'reuniones', icon: '🤝', label: 'Cuaderno de reuniones', from: 'de los eventos «Reunión» del calendario' },
  { k: 'progreso', icon: '📈', label: 'Progreso de contenidos por alumno', from: 'de las notas de cada tema' },
];

export interface DocOpts {
  from: string; to: string;
  /** Solo un grupo o una asignatura (vacío = todo). */
  groupId?: string; notebookId?: string;
  /** Alumnos con iniciales («P. G. L.») en lugar del nombre. */
  initials?: boolean;
  /** Solo alumnado con apoyos (ACNEE, compensatoria, refuerzos). */
  onlySupport?: boolean;
}

export const hasSupport = (s: Student) => !!(s.apoyos?.acnee || s.apoyos?.comp || s.apoyos?.refLengua || s.apoyos?.refMate);
export const docStudentName = (s: Student, initials?: boolean) => initials
  ? [s.firstName, s.lastName].join(' ').split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).map((w) => `${w[0]}.`).join(' ')
  : `${s.lastName}, ${s.firstName}`;

export const docStudents = (doc: Doc, groupId: string, o: DocOpts) =>
  live(doc.students).filter((s) => s.groupId === groupId && (!o.onlySupport || hasSupport(s))).sort((a, b) => a.order - b.order);

export const docGroups = (doc: Doc, o: DocOpts) => {
  const g = o.notebookId ? doc.notebooks[o.notebookId]?.groupId : o.groupId;
  return live(doc.groups).filter((x) => !g || x.id === g).sort((a, b) => a.order - b.order);
};
export const docNotebooks = (doc: Doc, o: DocOpts) => docGroups(doc, o).flatMap((g) =>
  live(doc.notebooks).filter((n) => n.groupId === g.id && (!o.notebookId || n.id === o.notebookId)).sort((a, b) => a.order - b.order));

export interface DatedClass extends ClassEntry { date: string }
/** Todas las clases (del horario y añadidas) entre dos fechas. */
export function classesBetween(doc: Doc, o: DocOpts): DatedClass[] {
  const ids = new Set(docNotebooks(doc, o).map((n) => n.id));
  const out: DatedClass[] = [];
  for (let d = o.from; d <= o.to; d = addDays(d, 1))
    for (const c of dayClasses(doc, d)) if (ids.has(c.notebookId)) out.push({ ...c, date: d });
  return out;
}
export const isPlanned = (c: ClassEntry) => !!(c.session?.title || c.session?.plan);

/** Agrupa por semana (lunes). */
export function byWeek<T extends { date: string }>(list: T[]): { monday: string; items: T[] }[] {
  const m = new Map<string, T[]>();
  for (const x of list) { const k = weekStart(x.date); m.set(k, [...(m.get(k) ?? []), x]); }
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([monday, items]) => ({ monday, items }));
}
export const months = (from: string, to: string) => {
  const out: string[] = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7);) {
    out.push(m);
    const [y, n] = m.split('-').map(Number);
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`;
  }
  return out;
};

export interface AttMonth { month: string; days: string[]; rows: { student: Student; marks: string[]; F: number; FJ: number; R: number }[] }
/** Cuadro de faltas de un grupo, un mes por tabla: solo los días en que se pasó lista. */
export function attendanceMonths(doc: Doc, groupId: string, o: DocOpts): AttMonth[] {
  const att = live(doc.attendance).filter((a) => a.groupId === groupId && a.date >= o.from && a.date <= o.to);
  const map = new Map(att.map((a) => [`${a.studentId}|${a.date}`, a.status]));
  const studs = docStudents(doc, groupId, o);
  return months(o.from, o.to).map((month) => {
    const days = [...new Set(att.filter((a) => a.date.startsWith(month)).map((a) => a.date))].sort();
    return {
      month, days, rows: studs.map((student) => {
        const st = days.map((d) => map.get(`${student.id}|${d}`));
        const n = (k: string) => st.filter((x) => x === k).length;
        return { student, marks: st.map((x) => (x === 'F' ? 'X' : x === 'FJ' ? 'J' : x === 'R' ? 'R' : '')), F: n('F'), FJ: n('FJ'), R: n('R') };
      }),
    };
  }).filter((m) => m.days.length);
}
/** Días lectivos con clase de un grupo en los que no se pasó lista. */
export function daysWithoutList(doc: Doc, groupId: string, from: string, to: string): string[] {
  const done = new Set(live(doc.attendance).filter((a) => a.groupId === groupId).map((a) => a.date));
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) > 5 || isDayOff(doc, d) || done.has(d)) continue;
    if (dayClasses(doc, d).some((c) => doc.notebooks[c.notebookId]?.groupId === groupId)) out.push(d);
  }
  return out;
}

/** Reuniones del cole (no las personales), por fecha. */
export const meetings = (doc: Doc, from: string, to: string): CalEvent[] =>
  live(doc.events).filter((e) => e.kind === 'reunion' && !e.personal && e.date >= from && e.date <= to)
    .sort((a, b) => `${a.date} ${a.start ?? ''}`.localeCompare(`${b.date} ${b.start ?? ''}`));
export const meetingNotes = (e: CalEvent) => (e.acuerdos?.trim() || e.notes?.trim() || '');
export const isClaustro = (e: CalEvent) => /claustro/i.test(e.title);
export const isCiclo = (e: CalEvent) => /\bciclo\b/i.test(e.title);

export type Progress = 'Conseguido' | 'En proceso' | 'Iniciado';
export const progressOf = (v: number): Progress => (v >= 7 ? 'Conseguido' : v >= 5 ? 'En proceso' : 'Iniciado');

export interface ProgressTable { term: string; topics: Node[]; rows: { student: Student; cells: (Progress | '')[] }[] }
/** Progreso por temas en un trimestre: solo los temas que ya tienen alguna nota. */
export function progressTable(doc: Doc, notebookId: string, termIdx: number, o: DocOpts): ProgressTable | null {
  const nb = doc.notebooks[notebookId];
  const term = live(doc.terms).filter((t) => t.notebookId === notebookId).sort((a, b) => a.order - b.order)[termIdx];
  if (!nb || !term) return null;
  const studs = docStudents(doc, nb.groupId, o);
  const val = (n: Node, s: Student) => nodeValue(doc, n, s.id);
  const graded = (list: Node[]) => {
    const groups = list.filter((n) => n.kind !== 'column' && studs.some((s) => val(n, s) !== null));
    return groups.length ? groups : list.filter((n) => studs.some((s) => val(n, s) !== null));
  };
  let topics = graded(childrenOf(doc, term.id, null));
  // Si todo está dentro de una sola carpeta (como lo traído de Additio), se enseña lo de dentro.
  while (topics.length === 1 && topics[0].kind !== 'column') {
    const inner = graded(childrenOf(doc, term.id, topics[0].id));
    if (!inner.length) break;
    topics = inner;
    if (inner.length > 1) break;
  }
  if (!topics.length || !studs.length) return null;
  return { term: term.name, topics, rows: studs.map((student) => ({ student, cells: topics.map((n) => { const v = val(n, student); return v === null ? '' : progressOf(v); }) })) };
}

export interface DocStatus { done: number; total: number; /** Primeros días a los que les falta algo. */ missing: string[] }
/** Cómo va cada documento hasta hoy (las clases que aún no han llegado no cuentan como pendientes). */
export function docStatus(doc: Doc, o: DocOpts, today: string): Record<DocKind, DocStatus> {
  const to = o.to < today ? o.to : today;
  const cl = classesBetween(doc, { ...o, to });
  const uniq = (l: { date: string }[]) => [...new Set(l.map((x) => x.date))];
  // Solo los grupos en los que se pasa lista (el maestro no la pasa en los que no es tutor).
  const withList = new Set(live(doc.attendance).map((a) => a.groupId));
  const att = docGroups(doc, o).filter((g, i) => withList.has(g.id) || (!withList.size && !i)).map((g) => {
    const missing = daysWithoutList(doc, g.id, o.from, to);
    const done = new Set(live(doc.attendance).filter((a) => a.groupId === g.id && a.date >= o.from && a.date <= to).map((a) => a.date)).size;
    return { missing, done };
  });
  const ms = meetings(doc, o.from, to);
  const pr = docNotebooks(doc, o);
  const idx = (n: string) => [0, 1, 2].some((i) => progressTable(doc, n, i, o));
  const noPlan = cl.filter((c) => !isPlanned(c)), noDiary = cl.filter((c) => !c.session?.diary?.trim());
  return {
    programacion: { done: cl.length - noPlan.length, total: cl.length, missing: uniq(noPlan) },
    diario: { done: cl.length - noDiary.length, total: cl.length, missing: uniq(noDiary) },
    asistencia: { done: att.reduce((a, x) => a + x.done, 0), total: att.reduce((a, x) => a + x.done + x.missing.length, 0), missing: [...new Set(att.flatMap((x) => x.missing))].sort() },
    reuniones: { done: ms.filter((e) => e.acuerdos?.trim()).length, total: ms.length, missing: ms.filter((e) => !e.acuerdos?.trim()).map((e) => e.id) },
    progreso: { done: pr.filter((n) => idx(n.id)).length, total: pr.length, missing: [] },
  };
}
