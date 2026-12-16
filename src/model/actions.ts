import { childrenOf, gradeId, live } from './grading';
import { getDoc, transact, uid, type Tx } from './store';
import type { AttendanceStatus, ColumnType, Node, ScaleOption } from './types';

export const DEFAULT_CATEGORIES: Record<string, string[]> = {
  'Matemáticas': ['Trabajo', 'Exámenes', 'Cálculo mental', 'Participación'],
  'Lengua': ['Trabajo', 'Exámenes', 'Lectura', 'Participación'],
  'Inglés': ['Trabajo', 'Exámenes', 'Speaking', 'Participación'],
  'Sociales': ['Trabajo', 'Exámenes', 'Participación'],
};

export const ICON_PRESET: ScaleOption[] = [
  { key: '😀', label: 'Muy bien', value: 10 },
  { key: '🙂', label: 'Bien', value: 7.5 },
  { key: '😐', label: 'Regular', value: 5 },
  { key: '🙁', label: 'Mal', value: 2.5 },
  { key: '➖', label: 'No cuenta', value: null },
];

export const COLOR_PRESET: ScaleOption[] = [
  { key: '#2e7d32', label: 'Verde', value: 10 },
  { key: '#f9a825', label: 'Amarillo', value: 6 },
  { key: '#c62828', label: 'Rojo', value: 2 },
];

const nextOrder = (items: { order: number }[]) => (items.length ? Math.max(...items.map((i) => i.order)) + 1 : 0);

export function createGroup(name: string, course?: string): string {
  const id = uid('g_');
  transact(`Crear grupo ${name}`, (tx) =>
    tx.put('groups', { id, name, course, order: nextOrder(live(getDoc().groups)) }));
  return id;
}

export function addStudents(groupId: string, list: { firstName: string; lastName: string }[]) {
  transact(`Añadir ${list.length} alumno(s)`, (tx) => {
    let order = nextOrder(live(getDoc().students).filter((s) => s.groupId === groupId));
    for (const s of list) tx.put('students', { id: uid('s_'), groupId, ...s, order: order++ });
  });
}

function addTermStructure(tx: Tx, termId: string, topics: number, categories: string[]) {
  for (let t = 1; t <= topics; t++) {
    const folderId = uid('n_');
    tx.put('nodes', { id: folderId, termId, parentId: null, kind: 'folder', name: `Tema ${t}`, weight: 1, order: t });
    categories.forEach((cat, i) =>
      tx.put('nodes', { id: uid('n_'), termId, parentId: folderId, kind: 'category', name: cat, weight: 1, order: i }));
  }
}

/** Crea un cuaderno con 3 trimestres y, si se pide, carpetas por tema con sus categorías. */
export function createNotebook(groupId: string, subject: string, topicsPerTerm = 0): string {
  const id = uid('nb_');
  const categories = DEFAULT_CATEGORIES[subject] ?? ['Trabajo', 'Exámenes', 'Participación'];
  transact(`Crear cuaderno ${subject}`, (tx) => {
    tx.put('notebooks', { id, groupId, subject, rounding: 'half-up', order: nextOrder(live(getDoc().notebooks)) });
    ['1.º trimestre', '2.º trimestre', '3.º trimestre'].forEach((name, i) => {
      const termId = uid('t_');
      tx.put('terms', { id: termId, notebookId: id, name, order: i });
      if (topicsPerTerm > 0) addTermStructure(tx, termId, topicsPerTerm, categories);
    });
  });
  return id;
}

export function addNode(
  termId: string,
  parentId: string | null,
  kind: Node['kind'],
  name: string,
  extra: Partial<Pick<Node, 'type' | 'max' | 'options' | 'weight' | 'date'>> = {},
): string {
  const id = uid('n_');
  const siblings = childrenOf(getDoc(), termId, parentId);
  let { type, options } = extra;
  if (kind === 'column') {
    type = type ?? 'number';
    if (!options && type === 'icon') options = ICON_PRESET;
    if (!options && type === 'color') options = COLOR_PRESET;
  }
  transact(`Añadir ${name}`, (tx) =>
    tx.put('nodes', {
      id, termId, parentId, kind, name, weight: extra.weight ?? 1, order: nextOrder(siblings),
      ...(kind === 'column' ? { type, max: extra.max ?? 10, options, date: extra.date } : {}),
    }));
  return id;
}

export function updateNode(id: string, partial: Partial<Node>) {
  transact('Editar', (tx) => tx.patch('nodes', id, partial));
}

/** Borra un nodo con todo lo que cuelga de él (y sus notas). Se puede deshacer. */
export function removeNode(id: string) {
  const doc = getDoc();
  const n = doc.nodes[id];
  if (!n) return;
  transact(`Borrar ${n.name}`, (tx) => {
    const rec = (node: Node) => {
      for (const ch of childrenOf(doc, node.termId, node.id)) rec(ch);
      if (node.kind === 'column') {
        for (const g of live(doc.grades)) if (g.columnId === node.id) tx.remove('grades', g.id);
      }
      tx.remove('nodes', node.id);
    };
    rec(n);
  });
}

export function moveNode(id: string, dir: -1 | 1) {
  const doc = getDoc();
  const n = doc.nodes[id];
  const sib = childrenOf(doc, n.termId, n.parentId);
  const i = sib.findIndex((s) => s.id === id);
  const j = i + dir;
  if (j < 0 || j >= sib.length) return;
  transact('Mover', (tx) => {
    tx.patch('nodes', id, { order: sib[j].order });
    tx.patch('nodes', sib[j].id, { order: n.order });
  });
}

export function setGrade(columnId: string, studentId: string, value: number | string | null, comment?: string) {
  const id = gradeId(columnId, studentId);
  transact('Poner nota', (tx) => {
    const cur = tx.get('grades', id);
    const c = comment !== undefined ? comment : cur?.comment;
    if ((value === null || value === '') && !c) tx.remove('grades', id);
    else tx.put('grades', { id, columnId, studentId, value: value === '' ? null : value, ...(c ? { comment: c } : {}) });
  });
}

export function setComment(columnId: string, studentId: string, comment: string) {
  const cur = getDoc().grades[gradeId(columnId, studentId)];
  setGrade(columnId, studentId, cur && !cur._del ? cur.value : null, comment.trim());
}

export function setAttendance(groupId: string, date: string, studentId: string, status: AttendanceStatus | null) {
  const id = `${groupId}|${date}|${studentId}`;
  transact('Asistencia', (tx) => {
    if (status === null) tx.remove('attendance', id);
    else tx.put('attendance', { id, groupId, date, studentId, status });
  });
}

export function allPresent(groupId: string, date: string) {
  const students = live(getDoc().students).filter((s) => s.groupId === groupId);
  transact('Todos presentes', (tx) => {
    for (const s of students) {
      const id = `${groupId}|${date}|${s.id}`;
      if (!tx.get('attendance', id)) tx.put('attendance', { id, groupId, date, studentId: s.id, status: 'P' });
    }
  });
}

export const COLUMN_TYPES: { value: ColumnType; label: string }[] = [
  { value: 'number', label: 'Número' },
  { value: 'icon', label: 'Iconos' },
  { value: 'color', label: 'Colores' },
  { value: 'text', label: 'Texto' },
];
