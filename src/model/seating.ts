// Plano de clase, alumno al azar y equipos.
import { live } from './grading';
import { transact } from './store';
import type { Doc, Seating, Student } from './types';

export const seatKey = (r: number, c: number) => `${r},${c}`;

export function studentsIn(doc: Doc, groupId: string): Student[] {
  return live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
}

/** Plano del grupo; si no hay, uno vacío de tamaño razonable (parejas de pupitres). */
export function seatingOf(doc: Doc, groupId: string): Seating {
  const g = doc.groups[groupId];
  if (g?.seating) return g.seating;
  const n = studentsIn(doc, groupId).length || 20;
  const cols = 6;
  return { rows: Math.max(3, Math.ceil(n / cols)), cols, seats: {} };
}

/** Quita alumnos dados de baja y pupitres fuera del tamaño. */
export function cleanSeating(doc: Doc, groupId: string, s: Seating): Seating {
  const ids = new Set(studentsIn(doc, groupId).map((x) => x.id));
  const gaps = new Set(s.gaps ?? []);
  const seats: Record<string, string> = {};
  for (const [k, id] of Object.entries(s.seats)) {
    const [r, c] = k.split(',').map(Number);
    if (ids.has(id) && r < s.rows && c < s.cols && !gaps.has(k)) seats[k] = id;
  }
  return { ...s, seats, gaps: s.gaps?.filter((k) => { const [r, c] = k.split(',').map(Number); return r < s.rows && c < s.cols; }) };
}

export const unseated = (doc: Doc, groupId: string, s: Seating) => {
  const sat = new Set(Object.values(s.seats));
  return studentsIn(doc, groupId).filter((x) => !sat.has(x.id));
};

function freeSeats(s: Seating): string[] {
  const gaps = new Set(s.gaps ?? []);
  const out: string[] = [];
  for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) {
    const k = seatKey(r, c);
    if (!gaps.has(k)) out.push(k);
  }
  return out;
}

export function saveSeating(groupId: string, s: Seating, label = 'Cambiar plano') {
  transact(label, (tx) => tx.patch('groups', groupId, { seating: s }));
}

/** Sienta a los alumnos (en orden de lista o al azar) en los pupitres libres de delante hacia atrás. */
export function fillSeats(doc: Doc, groupId: string, s: Seating, how: 'list' | 'random' | 'alpha', rnd = Math.random): Seating {
  let list = studentsIn(doc, groupId);
  if (how === 'alpha') list = [...list].sort((a, b) => a.lastName.localeCompare(b.lastName, 'es') || a.firstName.localeCompare(b.firstName, 'es'));
  if (how === 'random') list = shuffle(list, rnd);
  const seats: Record<string, string> = {};
  freeSeats(s).forEach((k, i) => { if (list[i]) seats[k] = list[i].id; });
  return { ...s, seats };
}

/** Pone a un alumno en un pupitre; si estaba ocupado, intercambia. */
export function placeStudent(s: Seating, studentId: string, key: string): Seating {
  const seats = { ...s.seats };
  const from = Object.keys(seats).find((k) => seats[k] === studentId);
  const other = seats[key];
  if (from) delete seats[from];
  seats[key] = studentId;
  if (other && other !== studentId && from) seats[from] = other;
  return { ...s, seats };
}

export function unseat(s: Seating, studentId: string): Seating {
  const seats = Object.fromEntries(Object.entries(s.seats).filter(([, id]) => id !== studentId));
  return { ...s, seats };
}

export function toggleGap(s: Seating, key: string): Seating {
  const gaps = new Set(s.gaps ?? []);
  if (gaps.has(key)) gaps.delete(key); else gaps.add(key);
  const seats = { ...s.seats };
  delete seats[key];
  return { ...s, gaps: [...gaps], seats };
}

export function shuffle<T>(a: T[], rnd = Math.random): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}

/**
 * Alumno al azar sin repetir hasta que hayan salido todos.
 * `done` son los que ya han salido en esta ronda; `skip` los que no cuentan (ausentes hoy).
 */
export function pickRandom(candidates: Student[], done: string[], skip: string[] = [], rnd = Math.random):
  { student: Student | null; done: string[]; newRound: boolean } {
  const pool = candidates.filter((s) => !skip.includes(s.id));
  if (!pool.length) return { student: null, done, newRound: false };
  let left = pool.filter((s) => !done.includes(s.id));
  let newRound = false;
  if (!left.length) { left = pool; done = []; newRound = true; }
  const student = left[Math.floor(rnd() * left.length)];
  return { student, done: [...done, student.id], newRound };
}

/** Equipos de `size` alumnos, repartiendo el resto para que no quede un equipo muy pequeño. */
export function makeTeams<T>(list: T[], size: number, rnd = Math.random): T[][] {
  if (!list.length || size < 1) return [];
  const n = Math.max(1, Math.round(list.length / size));
  const teams: T[][] = Array.from({ length: n }, () => []);
  shuffle(list, rnd).forEach((x, i) => teams[i % n].push(x));
  return teams;
}

/** Ausentes hoy (falta o falta justificada) según la asistencia. */
export function absentOn(doc: Doc, groupId: string, date: string): string[] {
  return live(doc.attendance).filter((a) => a.groupId === groupId && a.date === date && (a.status === 'F' || a.status === 'FJ')).map((a) => a.studentId);
}
