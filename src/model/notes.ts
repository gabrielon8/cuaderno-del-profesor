// Anotaciones del maestro: carpetas, etiquetas y buscador. También junta lo que hay del alumnado
// (anotaciones de la ficha, tutorías y lo que cuentan otros profesores) para buscarlo todo a la vez.
import { live } from './grading';
import { transact, uid } from './store';
import type { Doc, Note } from './types';

export const DEFAULT_FOLDERS = ['Tutoría', 'Reuniones de ciclo', 'Claustro', 'CCP', 'Formación', 'Familias', 'Ideas para clase', 'Otros'];
/** Carpeta «virtual» con lo que está en las fichas del alumnado. */
export const STUDENTS_FOLDER = 'Del alumnado';

export function noteFolders(doc: Doc): string[] {
  const own = live(doc.noteFolders ?? {}).sort((a, b) => a.order - b.order).map((f) => f.name);
  const used = live(doc.notes ?? {}).map((n) => n.folder);
  return [...new Set([...DEFAULT_FOLDERS, ...own, ...used])];
}

export function addFolder(name: string) {
  const n = name.trim();
  if (!n) return;
  transact('Nueva carpeta', (tx) => tx.put('noteFolders', { id: uid('nf_'), name: n, order: Date.now() } as any));
}

export function removeFolder(doc: Doc, name: string) {
  const f = live(doc.noteFolders ?? {}).find((x) => x.name === name);
  if (f) transact('Borrar carpeta', (tx) => tx.remove('noteFolders', f.id));
}

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** «tutoría, Lectura , #mates» → ['tutoría', 'lectura', 'mates'] */
export function parseTags(s: string): string[] {
  return [...new Set(s.split(/[,;\n]/).map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean))];
}

export function saveNote(n: Omit<Note, '_ts' | '_dev'>) {
  transact('Anotación', (tx) => tx.put('notes', n as Note));
}
export function removeNote(id: string) { transact('Borrar anotación', (tx) => tx.remove('notes', id)); }
export function newNote(p: Partial<Note> & { folder: string; date: string }): Omit<Note, '_ts' | '_dev'> {
  return { id: uid('n_'), text: '', ...p };
}

/** Una línea del buscador: una anotación propia o algo de la ficha de un alumno. */
export interface Hit {
  id: string;
  kind: 'note' | 'annotation' | 'tutoria' | 'history';
  folder: string;
  date: string;
  title: string;
  text: string;
  tags: string[];
  studentIds: string[];
  pinned?: boolean;
}

export function allHits(doc: Doc): Hit[] {
  const name = (id: string) => { const s = doc.students[id]; return s ? `${s.firstName} ${s.lastName}` : ''; };
  const hits: Hit[] = live(doc.notes ?? {}).map((n) => ({
    id: n.id, kind: 'note', folder: n.folder, date: n.date, title: n.title ?? '', text: n.text, tags: n.tags ?? [],
    studentIds: n.studentIds ?? [], pinned: n.pinned,
  }));
  const LABEL: Record<string, string> = { positivo: 'Positivo', negativo: 'Negativo', familia: 'Familia', nota: 'Nota' };
  for (const a of live(doc.annotations)) {
    if (!doc.students[a.studentId] || doc.students[a.studentId]._del) continue;
    hits.push({ id: a.id, kind: 'annotation', folder: STUDENTS_FOLDER, date: a.date, title: `${name(a.studentId)} · ${LABEL[a.kind]}`, text: a.text, tags: [], studentIds: [a.studentId] });
  }
  for (const t of live(doc.tutorias ?? {})) {
    if (!doc.students[t.studentId] || doc.students[t.studentId]._del) continue;
    hits.push({ id: t.id, kind: 'tutoria', folder: STUDENTS_FOLDER, date: t.date, title: `${name(t.studentId)} · Tutoría${t.with ? ` con ${t.with}` : ''}`, text: t.summary ?? (t.photos?.length ? '(foto de la hoja)' : ''), tags: ['tutoría'], studentIds: [t.studentId] });
  }
  for (const s of live(doc.students)) {
    (s.history ?? []).forEach((h, i) => hits.push({
      id: `${s.id}#h${i}`, kind: 'history', folder: STUDENTS_FOLDER, date: h.date ?? '', title: `${s.firstName} ${s.lastName} · ${h.author ?? 'Otro profesor'}${h.course ? ` (${h.course})` : ''}`,
      text: h.text, tags: [], studentIds: [s.id],
    }));
  }
  return hits;
}

/** Busca en título, texto, etiquetas y nombres de alumnos, sin tildes ni mayúsculas. Todas las palabras deben salir. */
export function searchHits(doc: Doc, hits: Hit[], q: string, folder?: string, tag?: string): Hit[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const names = (ids: string[]) => ids.map((id) => { const s = doc.students[id]; return s ? `${s.firstName} ${s.lastName}` : ''; }).join(' ');
  return hits.filter((h) => (!folder || h.folder === folder) && (!tag || h.tags.includes(tag)))
    .filter((h) => { const hay = norm(`${h.title} ${h.text} ${h.tags.join(' ')} ${h.folder} ${names(h.studentIds)}`); return words.every((w) => hay.includes(w)); })
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.date.localeCompare(a.date));
}

export function tagCounts(hits: Hit[]): [string, number][] {
  const m = new Map<string, number>();
  for (const h of hits) for (const t of h.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
}

/** Apartados de ficha que se proponen. */
export const FICHA_SUGGESTIONS = ['Información inicial (septiembre)', 'Nivel de lectura', 'Nivel de escritura', 'Cálculo', 'Apoyos y refuerzos',
  'Intereses y gustos', 'Comportamiento', 'Relación con los compañeros', 'Medicación', 'Comedor', 'Transporte', 'Actividades extraescolares', 'A tener en cuenta'];

/** Guarda un dato de la ficha (lo cambia si ya hay uno con ese nombre; si el valor está vacío, lo quita). */
export function setExtra(studentId: string, label: string, value: string) {
  transact('Dato de la ficha', (tx) => {
    const s = tx.get('students', studentId);
    if (!s) return;
    const l = label.trim();
    const rest = (s.extra ?? []).filter((e) => norm(e.label) !== norm(l));
    const extra = value.trim() ? [...(s.extra ?? []).map((e) => (norm(e.label) === norm(l) ? { label: l, value: value.trim() } : e)), ...(rest.length === (s.extra ?? []).length ? [{ label: l, value: value.trim() }] : [])] : rest;
    tx.patch('students', studentId, { extra: extra.length ? extra : undefined });
  });
}
