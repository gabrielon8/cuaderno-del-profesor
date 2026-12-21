import { defaultLevels, withIds } from './rubricLevels';
import { guessArea, guessLevel } from './curriculum';
import { childrenOf, gradeId, live, rubricScore } from './grading';
import { getDoc, transact, uid, type Tx } from './store';
import { defaultTopic, DEFAULT_TOPICS, putTree } from './templates';
import type { AttendanceStatus, ColumnType, Node, Notebook, Rubric, ScaleOption, TemplateNode } from './types';
import { COLLECTIONS } from './types';

/** Categorías de un tema por asignatura (los pesos están en templates.ts). */
export const DEFAULT_CATEGORIES: Record<string, string[]> = Object.fromEntries(
  Object.entries(DEFAULT_TOPICS).map(([k, v]) => [k, v.map(([n]) => n)]));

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

export function createGroup(name: string, course?: string, fixedId?: string): string {
  const id = fixedId ?? uid('g_');
  if (getDoc().groups[id]) return id;
  transact(`Crear grupo ${name}`, (tx) =>
    tx.put('groups', { id, name, course, order: nextOrder(live(getDoc().groups)) }));
  return id;
}

export function addStudents(groupId: string, list: { firstName: string; lastName: string }[]) {
  transact(`Añadir ${list.length} alumno(s)`, (tx) => {
    const mine = live(getDoc().students).filter((s) => s.groupId === groupId);
    let order = nextOrder(mine);
    let num = Math.max(0, ...mine.map((s) => s.num ?? 0)) + 1;
    for (const s of list) tx.put('students', { id: uid('s_'), groupId, ...s, order: order++, num: num++ });
  });
}

function addTermStructure(tx: Tx, termId: string, topics: number, categories: [string, number][]) {
  for (let t = 1; t <= topics; t++) {
    const folderId = uid('n_');
    tx.put('nodes', { id: folderId, termId, parentId: null, kind: 'folder', name: `Tema ${t}`, weight: 1, order: t });
    categories.forEach(([cat, weight], i) =>
      tx.put('nodes', { id: uid('n_'), termId, parentId: folderId, kind: 'category', name: cat, weight, order: i }));
  }
}

/** Crea un cuaderno con 3 trimestres y, si se pide, carpetas por tema con sus categorías. */
export function createNotebook(groupId: string, subject: string, topicsPerTerm = 0, topic?: TemplateNode, fixedId?: string): string {
  const id = fixedId ?? uid('nb_');
  if (getDoc().notebooks[id]) return id;
  const categories = defaultTopic(subject);
  transact(`Crear cuaderno ${subject}`, (tx) => {
    const g = getDoc().groups[groupId];
    tx.put('notebooks', {
      id, groupId, subject, rounding: 'half-up', order: nextOrder(live(getDoc().notebooks)),
      area: guessArea(subject), level: guessLevel(g?.name, g?.course),
    });
    ['1.º trimestre', '2.º trimestre', '3.º trimestre'].forEach((name, i) => {
      const termId = uid('t_');
      tx.put('terms', { id: termId, notebookId: id, name, order: i });
      if (topicsPerTerm > 0 && topic) {
        const base = topic.name.replace(/\s*\d+\s*$/, '') || 'Tema';
        for (let t = 1; t <= topicsPerTerm; t++) putTree(tx, termId, null, [topic], t, () => `${base} ${t}`);
      } else if (topicsPerTerm > 0) addTermStructure(tx, termId, topicsPerTerm, categories);
    });
  });
  return id;
}

export function addNode(
  termId: string,
  parentId: string | null,
  kind: Node['kind'],
  name: string,
  extra: Partial<Pick<Node, 'type' | 'max' | 'options' | 'weight' | 'date' | 'calc' | 'rubricId' | 'criteria'>> = {},
  fixedId?: string,
): string {
  const id = fixedId ?? uid('n_');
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
      ...(kind === 'column'
        ? { type, max: extra.max ?? 10, options, date: extra.date, rubricId: extra.rubricId, criteria: extra.criteria }
        : { calc: extra.calc ?? 'weighted', ...(extra.max ? { max: extra.max } : {}) }),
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
    else tx.put('grades', {
      id, columnId, studentId, value: value === '' ? null : value,
      ...(c ? { comment: c } : {}),
      // Un comentario no borra los niveles de la rúbrica.
      ...(cur?.rubric && value === cur.value ? { rubric: cur.rubric } : {}),
    });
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
  { value: 'rubric', label: 'Rúbrica' },
  { value: 'icon', label: 'Iconos' },
  { value: 'color', label: 'Colores' },
  { value: 'text', label: 'Texto' },
];

// ---------- Copiar estructura ----------

/** Copia un nodo con todo lo que contiene (sin notas) a otra pestaña o carpeta. */
export function copyNode(id: string, targetTermId: string, targetParentId: string | null): string | undefined {
  const doc = getDoc();
  const src = doc.nodes[id];
  if (!src || src._del) return;
  const newRoot = uid('n_');
  transact(`Copiar ${src.name}`, (tx) => {
    const rec = (n: Node, newId: string, parentId: string | null, order: number) => {
      const { _ts, _dev, _del, id: _old, ...rest } = n;
      tx.put('nodes', { ...rest, id: newId, termId: targetTermId, parentId, order });
      childrenOf(doc, n.termId, n.id).forEach((ch) => rec(ch, uid('n_'), newId, ch.order));
    };
    rec(src, newRoot, targetParentId, nextOrder(childrenOf(doc, targetTermId, targetParentId)));
  });
  return newRoot;
}

/** Copia toda la estructura de una pestaña (sin notas) al final de otra. */
export function copyTermStructure(fromTermId: string, toTermId: string) {
  const doc = getDoc();
  const top = childrenOf(doc, fromTermId, null);
  transact('Copiar estructura', (tx) => {
    let order = nextOrder(childrenOf(doc, toTermId, null));
    const rec = (n: Node, parentId: string | null, ord: number) => {
      const newId = uid('n_');
      const { _ts, _dev, _del, id: _old, ...rest } = n;
      tx.put('nodes', { ...rest, id: newId, termId: toTermId, parentId, order: ord });
      childrenOf(doc, n.termId, n.id).forEach((ch) => rec(ch, newId, ch.order));
    };
    for (const n of top) rec(n, null, order++);
  });
}

/** Pone `value` en las celdas vacías de una columna. */
export function fillEmpty(columnId: string, groupId: string, value: number | string) {
  const doc = getDoc();
  const students = live(doc.students).filter((s) => s.groupId === groupId);
  transact('Rellenar columna', (tx) => {
    for (const s of students) {
      const id = gradeId(columnId, s.id);
      const cur = tx.get('grades', id);
      if (cur && cur.value !== null && cur.value !== '') continue;
      tx.put('grades', { id, columnId, studentId: s.id, value, ...(cur?.comment ? { comment: cur.comment } : {}) });
    }
  });
}

// ---------- Grupos, cuadernos y pestañas ----------

export function renameGroup(id: string, name: string) {
  transact('Renombrar grupo', (tx) => tx.patch('groups', id, { name }));
}

/** Borra el grupo con sus alumnos, cuadernos y asistencia (se puede deshacer). */
export function removeGroup(id: string) {
  const doc = getDoc();
  const nbs = live(doc.notebooks).filter((n) => n.groupId === id);
  transact('Borrar grupo', (tx) => {
    for (const nb of nbs) removeNotebookTx(tx, nb.id);
    const studs = new Set(live(doc.students).filter((s) => s.groupId === id).map((s) => s.id));
    for (const sid of studs) tx.remove('students', sid);
    // Todo lo que cuelga del grupo o de sus alumnos: asistencia, castigos, listas, tutorías, anotaciones,
    // tareas y eventos del grupo, reglas de vigilancia… (los eventos borrados se quitan también de Google Calendar).
    for (const c of COLLECTIONS) {
      if (c === 'groups' || c === 'students') continue;
      for (const r of live(doc[c] as Record<string, { id: string; _del?: true; groupId?: string; studentId?: string }>)) {
        if (r.groupId === id || (r.studentId && studs.has(r.studentId))) tx.remove(c, r.id);
      }
    }
    // Tareas de castigos y de reglas de vigilancia de esos alumnos (no llevan groupId en todos los casos).
    for (const sn of live(doc.sanctions ?? {})) if (studs.has(sn.studentId)) { tx.remove('todos', `td_cs_${sn.id}`); tx.remove('events', `ev_t_td_cs_${sn.id}`); }
    tx.remove('groups', id);
  });
}

function removeNotebookTx(tx: Tx, id: string) {
  const doc = getDoc();
  for (const t of live(doc.terms)) {
    if (t.notebookId !== id) continue;
    for (const n of live(doc.nodes)) {
      if (n.termId !== t.id) continue;
      if (n.kind === 'column') for (const g of live(doc.grades)) if (g.columnId === n.id) tx.remove('grades', g.id);
      tx.remove('nodes', n.id);
    }
    tx.remove('terms', t.id);
  }
  // Horario y cuaderno de clase de esa asignatura.
  for (const s of live(doc.slots)) if (s.notebookId === id) tx.remove('slots', s.id);
  for (const s of live(doc.sessions)) if (s.notebookId === id) tx.remove('sessions', s.id);
  tx.remove('notebooks', id);
}

export function removeNotebook(id: string) {
  transact('Borrar cuaderno', (tx) => removeNotebookTx(tx, id));
}

export function updateNotebook(id: string, partial: Partial<Pick<Notebook, 'subject' | 'rounding' | 'area' | 'level' | 'color' | 'gradeColors'>>) {
  transact('Editar cuaderno', (tx) => tx.patch('notebooks', id, partial));
}

export function addTerm(notebookId: string, name: string): string {
  const id = uid('t_');
  const terms = live(getDoc().terms).filter((t) => t.notebookId === notebookId);
  transact(`Añadir ${name}`, (tx) => tx.put('terms', { id, notebookId, name, order: nextOrder(terms) }));
  return id;
}

export function updateTerm(id: string, partial: { name?: string; weight?: number }) {
  transact('Editar pestaña', (tx) => tx.patch('terms', id, partial));
}

export function removeTerm(id: string) {
  const doc = getDoc();
  transact('Borrar pestaña', (tx) => {
    for (const n of live(doc.nodes)) {
      if (n.termId !== id) continue;
      if (n.kind === 'column') for (const g of live(doc.grades)) if (g.columnId === n.id) tx.remove('grades', g.id);
      tx.remove('nodes', n.id);
    }
    tx.remove('terms', id);
  });
}

// ---------- Rúbricas ----------

export function newRubricTemplate(name = 'Nueva rúbrica'): Omit<Rubric, '_ts' | '_dev' | '_del'> {
  const levels = withIds(defaultLevels(getDoc()));
  const crit = (n: string) => ({ id: uid('c_'), name: n, weight: 1, descriptors: {} as Record<string, string> });
  return { id: uid('r_'), name, levels, criteria: [crit('Criterio 1'), crit('Criterio 2')], order: nextOrder(live(getDoc().rubrics)) };
}

export function saveRubric(r: Omit<Rubric, '_ts' | '_dev' | '_del'>) {
  transact(`Guardar rúbrica ${r.name}`, (tx) => tx.put('rubrics', r));
}

export function duplicateRubric(id: string): string | undefined {
  const r = getDoc().rubrics[id];
  if (!r || r._del) return;
  const { _ts, _dev, _del, ...rest } = r;
  const copy = { ...structuredClone(rest), id: uid('r_'), name: `${r.name} (copia)`, order: nextOrder(live(getDoc().rubrics)) };
  transact('Duplicar rúbrica', (tx) => tx.put('rubrics', copy));
  return copy.id;
}

export function removeRubric(id: string) {
  transact('Borrar rúbrica', (tx) => tx.remove('rubrics', id));
}

/** Evalúa a un alumno con la rúbrica de la columna. Guarda los niveles y la nota resultante. */
export function setRubricGrade(columnId: string, studentId: string, sel: Record<string, string>) {
  const doc = getDoc();
  const col = doc.nodes[columnId];
  const r = col?.rubricId ? doc.rubrics[col.rubricId] : undefined;
  if (!r) return;
  const id = gradeId(columnId, studentId);
  const clean = Object.fromEntries(Object.entries(sel).filter(([, v]) => v));
  const value = rubricScore(r, clean);
  transact('Evaluar con rúbrica', (tx) => {
    const cur = tx.get('grades', id);
    if (value === null && !cur?.comment) tx.remove('grades', id);
    else tx.put('grades', { id, columnId, studentId, value, rubric: clean, ...(cur?.comment ? { comment: cur.comment } : {}) });
  });
}

/** Cambia de una vez los pesos de varios nodos (p. ej. el reparto de porcentajes de una carpeta). */
export function setWeights(weights: Record<string, number>, label = 'Cambiar porcentajes') {
  transact(label, (tx) => { for (const [id, w] of Object.entries(weights)) if (tx.get('nodes', id)) tx.patch('nodes', id, { weight: w }); });
}

/** Porcentaje que se propone para algo nuevo: lo que falta hasta 100, o 100 si no hay nada. */
export function suggestedPercent(siblingWeights: number[]): number {
  const pos = siblingWeights.filter((w) => w > 0);
  if (!pos.length) return 100;
  const sum = pos.reduce((a, b) => a + b, 0);
  const looksPct = sum >= 20 || pos.some((w) => w >= 5);
  if (!looksPct) return 1;
  // Si ya suman 100, se propone una parte igual (con uno al 100 % → 50 %) y los demás se reajustan al añadir.
  return sum < 100 - 0.01 ? Math.round((100 - sum) * 100) / 100 : Math.round(100 / (pos.length + 1));
}

/** Reparte «total» en proporción a los pesos, con enteros que suman exactamente «total» (si total es entero). */
function distribute(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights;
  const raw = weights.map((w) => (w / sum) * total);
  const out = raw.map(Math.floor);
  let rest = Math.round(total - out.reduce((a, b) => a + b, 0));
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0) { out[i]++; rest--; } });
  return out;
}

/**
 * Tras añadir algo con su % dentro de una carpeta cuyos pesos son porcentajes:
 * si ahora pasan de 100, los demás se ajustan en proporción para que todo sume 100.
 * Devuelve el reparto resultante («A 50 %, B 50 %») o null si no se ha tocado nada.
 */
export function fitSiblingsTo100(newId: string): string | null {
  const doc = getDoc();
  const n = doc.nodes[newId];
  if (!n || !(n.weight > 0) || n.weight >= 100) return null;
  const parent = n.parentId ? doc.nodes[n.parentId] : undefined;
  if (parent && (parent.calc ?? 'weighted') !== 'weighted') return null;
  const others = childrenOf(doc, n.termId, n.parentId).filter((x) => x.id !== newId && x.weight > 0);
  const sum = others.reduce((a, x) => a + x.weight, 0);
  const looksPct = Math.abs(sum - 100) < 0.01 || sum >= 20 || others.some((x) => x.weight >= 5);
  if (!others.length || !looksPct || sum + n.weight <= 100 + 0.01) return null;
  const w = distribute(others.map((x) => x.weight), 100 - n.weight);
  transact('Ajustar porcentajes a 100', (tx) => others.forEach((x, i) => tx.patch('nodes', x.id, { weight: w[i] })));
  return [...others.map((x, i) => `${x.name} ${w[i]} %`), `${n.name} ${n.weight} %`].join(', ');
}

/** Da número de lista a los alumnos que no lo tienen (por el orden de la lista, a continuación del último). No entra en «deshacer». */
export function ensureListNumbers(doc = getDoc()): number {
  const byGroup = new Map<string, typeof doc.students[string][]>();
  for (const s of live(doc.students)) byGroup.set(s.groupId, [...(byGroup.get(s.groupId) ?? []), s]);
  const todo: [string, number][] = [];
  for (const list of byGroup.values()) {
    if (list.every((s) => s.num)) continue;
    let next = Math.max(0, ...list.map((s) => s.num ?? 0)) + 1;
    for (const s of [...list].sort((a, b) => a.order - b.order)) if (!s.num) todo.push([s.id, next++]);
  }
  if (todo.length) transact('Números de lista', (tx) => { for (const [id, num] of todo) tx.patch('students', id, { num }); }, { auto: true });
  return todo.length;
}

/** Ordena la lista por apellidos y nombre (como Raíces) y la numera 1, 2, 3… */
export function sortGroupAlpha(groupId: string): number {
  const coll = new Intl.Collator('es', { sensitivity: 'base' });
  const list = live(getDoc().students).filter((s) => s.groupId === groupId)
    .sort((a, b) => coll.compare(a.lastName.trim(), b.lastName.trim()) || coll.compare(a.firstName.trim(), b.firstName.trim()));
  transact('Ordenar la lista por apellidos', (tx) => list.forEach((s, i) => tx.patch('students', s.id, { order: i, num: i + 1 })));
  return list.length;
}

/** Vuelve a numerar 1, 2, 3… siguiendo el orden actual de la lista. */
export function renumberGroup(groupId: string) {
  const list = live(getDoc().students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);
  transact('Renumerar la lista', (tx) => list.forEach((s, i) => tx.patch('students', s.id, { num: i + 1 })));
}
