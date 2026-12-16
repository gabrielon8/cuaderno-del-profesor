import type { Doc, Grade, Node, RoundingMode } from './types';

export const live = <T extends { _del?: true }>(m: Record<string, T>): T[] =>
  Object.values(m).filter((r) => !r._del);

export const gradeId = (columnId: string, studentId: string) => `${columnId}|${studentId}`;

/** Hijos vivos de un nodo (o de la pestaña si parentId = null), ordenados. */
export function childrenOf(doc: Doc, termId: string, parentId: string | null): Node[] {
  return live(doc.nodes)
    .filter((n) => n.termId === termId && n.parentId === parentId)
    .sort((a, b) => a.order - b.order);
}

/** Valor numérico 0-10 de una nota, o null si no cuenta para la media. */
export function numericValue(col: Node, g: Grade | undefined): number | null {
  if (!g || g._del || g.value === null || g.value === '') return null;
  switch (col.type ?? 'number') {
    case 'number': {
      const v = typeof g.value === 'number' ? g.value : parseFloat(String(g.value).replace(',', '.'));
      if (!Number.isFinite(v)) return null;
      const max = col.max && col.max > 0 ? col.max : 10;
      return (v / max) * 10;
    }
    case 'icon':
    case 'color': {
      const opt = col.options?.find((o) => o.key === g.value);
      return opt?.value ?? null;
    }
    case 'text':
      return null;
  }
}

/**
 * Media ponderada de un nodo para un alumno. Los hijos sin valor (celda en
 * blanco, columnas de texto, carpetas vacías) se ignoran y los pesos de los
 * demás se reparten: una celda vacía NO es un 0.
 */
export function nodeValue(doc: Doc, node: Node, studentId: string): number | null {
  if (node.kind === 'column') {
    return numericValue(node, doc.grades[gradeId(node.id, studentId)]);
  }
  return weightedAverage(doc, childrenOf(doc, node.termId, node.id), studentId);
}

function weightedAverage(doc: Doc, nodes: Node[], studentId: string): number | null {
  let sum = 0;
  let wsum = 0;
  for (const n of nodes) {
    if (!(n.weight > 0)) continue;
    const v = nodeValue(doc, n, studentId);
    if (v === null) continue;
    sum += v * n.weight;
    wsum += n.weight;
  }
  return wsum > 0 ? sum / wsum : null;
}

/** Nota final de una pestaña (trimestre), en decimal. */
export function termValue(doc: Doc, termId: string, studentId: string): number | null {
  return weightedAverage(doc, childrenOf(doc, termId, null), studentId);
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
