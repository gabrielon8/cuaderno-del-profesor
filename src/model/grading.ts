import type { CalcMode, Doc, Grade, Node, NodeRound, RoundingMode, Rubric } from './types';

export const live = <T extends { _del?: true }>(m: Record<string, T>): T[] =>
  Object.values(m).filter((r) => !r._del);

export const gradeId = (columnId: string, studentId: string) => `${columnId}|${studentId}`;

/** Hijos vivos de un nodo (o de la pestaña si parentId = null), ordenados. */
export function childrenOf(doc: Doc, termId: string, parentId: string | null): Node[] {
  return live(doc.nodes)
    .filter((n) => n.termId === termId && n.parentId === parentId)
    .sort((a, b) => a.order - b.order);
}

/** Valor de la nota en la escala propia de la columna (p. ej. 15 sobre 20), o null si no cuenta. */
export function rawValue(col: Node, g: Grade | undefined): number | null {
  if (!g || g._del || g.value === null || g.value === '') return null;
  switch (col.type ?? 'number') {
    case 'number':
    case 'rubric': {
      if (g.value === NP) return 0;
      const v = typeof g.value === 'number' ? g.value : parseFloat(String(g.value).replace(',', '.'));
      return Number.isFinite(v) ? v : null;
    }
    case 'icon':
    case 'color':
      return col.options?.find((o) => o.key === g.value)?.value ?? null;
    case 'text':
      return null;
  }
}

/** «No presentado»: se escribe NP en una columna de número y cuenta como un 0 (la celda vacía no cuenta). */
export const NP = 'NP';

/** Nota máxima de una columna de número (sobre cuánto se puntúa). */
export const colMax = (col: Node) => (col.max && col.max > 0 ? col.max : 10);

/**
 * Interpreta lo que se escribe en una celda de número:
 *  «4» → 4 · «4,5» → 4,5 · «4/8» → 4 aciertos de 8, pasado a la escala de la columna
 *  · «50%» → la mitad de la nota máxima · «NP» → no presentado (cuenta 0) · vacío → null.
 * Devuelve { error } si no es válido.
 */
export function parseGradeInput(text: string, max = 10): { value: number | typeof NP | null } | { error: string } {
  const t = text.trim().replace(/\s+/g, '');
  if (!t) return { value: null };
  if (/^np$/i.test(t)) return { value: NP };
  const num = (x: string) => parseFloat(x.replace(',', '.'));
  let v: number;
  const frac = /^([\d.,]+)\/([\d.,]+)$/.exec(t);
  const pct = /^([\d.,]+)%$/.exec(t);
  if (frac) {
    const a = num(frac[1]), b = num(frac[2]);
    if (!(b > 0) || !(a >= 0) || a > b) return { error: `«${text.trim()}»: los aciertos no pueden ser más que el total.` };
    v = (a / b) * max;
  } else if (pct) {
    const p = num(pct[1]);
    if (!(p >= 0 && p <= 100)) return { error: `«${text.trim()}» no es un porcentaje válido.` };
    v = (p / 100) * max;
  } else {
    v = num(t);
    if (!/^[\d.,]+$/.test(t) || !Number.isFinite(v)) return { error: `«${text.trim()}» no es una nota. Escribe un número de 0 a ${fmt(max)}, «aciertos/total» (4/8) o NP (no presentado).` };
  }
  if (v < 0 || v > max + 1e-9) return { error: `«${text.trim()}» se sale de la escala: el máximo es ${fmt(max)}.` };
  return { value: Math.round(v * 1000) / 1000 };
}

/** Valor numérico 0-10 de una nota, o null si no cuenta para la media. */
export function numericValue(col: Node, g: Grade | undefined): number | null {
  const v = rawValue(col, g);
  if (v === null) return null;
  if ((col.type ?? 'number') !== 'number') return v;
  const max = col.max && col.max > 0 ? col.max : 10;
  return (v / max) * 10;
}

export const CALC_MODES: { value: CalcMode; label: string; help: string }[] = [
  { value: 'weighted', label: 'Media ponderada', help: 'Cada elemento cuenta según su peso.' },
  { value: 'mean', label: 'Media aritmética', help: 'Todos cuentan igual; se ignoran los pesos.' },
  { value: 'sum', label: 'Suma', help: 'Suma las notas tal cual (puntos: 2 + 3 + 1,5 = 6,5). Puedes poner un tope.' },
  { value: 'max', label: 'Nota más alta', help: 'Se queda con la mejor nota (p. ej. examen y recuperación).' },
  { value: 'min', label: 'Nota más baja', help: 'Se queda con la peor nota.' },
];

/**
 * Nota de un nodo para un alumno, en escala 0-10 (en modo suma, puntos).
 * Lo que está vacío (celda en blanco, columna de texto, carpeta sin notas)
 * no cuenta: una celda vacía NO es un 0.
 */
export function nodeValue(doc: Doc, node: Node, studentId: string): number | null {
  const v = node.kind === 'column'
    ? numericValue(node, doc.grades[gradeId(node.id, studentId)])
    : combine(doc, childrenOf(doc, node.termId, node.id), studentId, node.calc ?? 'weighted', node.max);
  return node.round?.useInCalc ? roundTo(v, node.round) : v;
}

/** Lo que se ve de un nodo en la tabla: con su redondeo propio si lo tiene. */
export function shownValue(doc: Doc, node: Node, studentId: string): number | null {
  return roundTo(nodeValue(doc, node, studentId), node.round);
}

/** Redondea a un paso (1, 0,5…) al más cercano, hacia arriba o hacia abajo. */
export function roundTo(v: number | null, r?: NodeRound): number | null {
  if (v === null || !r || !(r.step > 0)) return v;
  const x = v / r.step;
  const k = r.mode === 'up' ? Math.ceil(x - 1e-9) : r.mode === 'down' ? Math.floor(x + 1e-9) : Math.floor(x + 0.5 + 1e-9);
  return Math.round(k * r.step * 1000) / 1000 || 0; // sin «-0»
}

export const ROUND_STEPS = [1, 0.5, 0.25, 0.1];
export const roundLabel = (r?: NodeRound) => !r ? '' :
  `${r.mode === 'up' ? '↑' : r.mode === 'down' ? '↓' : '≈'}${String(r.step).replace('.', ',')}`;

function combine(doc: Doc, nodes: Node[], studentId: string, mode: CalcMode, cap?: number): number | null {
  const vals: { v: number; w: number }[] = [];
  for (const n of nodes) {
    if (!(n.weight > 0)) continue;
    // En la suma, las columnas aportan su nota en su propia escala (puntos).
    const v = mode === 'sum' && n.kind === 'column'
      ? rawValue(n, doc.grades[gradeId(n.id, studentId)])
      : nodeValue(doc, n, studentId);
    if (v !== null) vals.push({ v, w: n.weight });
  }
  if (!vals.length) return null;
  switch (mode) {
    case 'mean': return vals.reduce((s, x) => s + x.v, 0) / vals.length;
    case 'max': return Math.max(...vals.map((x) => x.v));
    case 'min': return Math.min(...vals.map((x) => x.v));
    case 'sum': {
      const t = vals.reduce((s, x) => s + x.v, 0);
      return cap && cap > 0 ? Math.min(t, cap) : t;
    }
    default: {
      const ws = vals.reduce((s, x) => s + x.w, 0);
      return vals.reduce((s, x) => s + x.v * x.w, 0) / ws;
    }
  }
}

/** Nota final de una pestaña (trimestre), en decimal: media ponderada de lo que cuelga de ella. */
export function termValue(doc: Doc, termId: string, studentId: string): number | null {
  return combine(doc, childrenOf(doc, termId, null), studentId, 'weighted');
}

/** Nota final del curso: media ponderada de los trimestres con nota (peso del trimestre, por defecto 1). */
export function courseValue(doc: Doc, notebookId: string, studentId: string): number | null {
  let sum = 0, ws = 0;
  for (const t of live(doc.terms).filter((t) => t.notebookId === notebookId)) {
    const w = t.weight ?? 1;
    if (!(w > 0)) continue;
    const v = termValue(doc, t.id, studentId);
    if (v === null) continue;
    sum += v * w; ws += w;
  }
  return ws > 0 ? sum / ws : null;
}

/** Nota 0-10 de una rúbrica según los niveles elegidos. Criterios sin elegir no cuentan. */
export function rubricScore(r: Rubric, sel: Record<string, string> | undefined): number | null {
  if (!sel || !r.levels.length) return null;
  const top = Math.max(...r.levels.map((l) => l.score));
  if (!(top > 0)) return null;
  let sum = 0, ws = 0;
  for (const c of r.criteria) {
    const lv = r.levels.find((l) => l.id === sel[c.id]);
    if (!lv || !(c.weight > 0)) continue;
    sum += (lv.score / top) * 10 * c.weight;
    ws += c.weight;
  }
  return ws > 0 ? Math.round((sum / ws) * 100) / 100 : null;
}

/** Redondeo de la nota final. Se limpia el error de coma flotante antes (4,4999999 -> 4,5). */
export function roundGrade(v: number | null, mode: RoundingMode = 'half-up'): number | null {
  if (v === null) return null;
  const clean = Math.round(v * 1000) / 1000;
  return mode === 'floor' ? Math.floor(clean) : Math.floor(clean + 0.5);
}

/** Formato español con 2 decimales: 6,75 */
export function fmt(v: number | null, decimals = 2): string {
  if (v === null) return '';
  return v.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
}

/** Peso efectivo (%) de cada hijo dentro de su padre, para mostrarlo en la cabecera. */
export function weightPercent(doc: Doc, node: Node): number {
  const siblings = childrenOf(doc, node.termId, node.parentId).filter((n) => n.weight > 0);
  const total = siblings.reduce((s, n) => s + n.weight, 0);
  return total > 0 && node.weight > 0 ? (node.weight / total) * 100 : 0;
}

/** Columnas (hojas) de una pestaña en orden de lectura (profundidad primero). */
export function columnsInOrder(doc: Doc, termId: string, parentId: string | null = null): Node[] {
  const out: Node[] = [];
  for (const n of childrenOf(doc, termId, parentId)) {
    if (n.kind === 'column') out.push(n);
    else out.push(...columnsInOrder(doc, termId, n.id));
  }
  return out;
}
