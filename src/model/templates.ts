// Plantillas de estructura (temas, categorías, columnas y pesos, sin notas) y
// comprobación de que los pesos sumen 100 %.
import { childrenOf, live } from './grading';
import { getDoc, transact, uid, type Tx } from './store';
import type { Doc, Node, Template, TemplateNode } from './types';

// ---------- Plantillas de serie ----------

/** Categorías de un tema por asignatura, con pesos en % que suman 100. */
export const DEFAULT_TOPICS: Record<string, [string, number][]> = {
  'Matemáticas': [['Trabajo', 10], ['Exámenes', 50], ['Cálculo mental', 10], ['Participación', 30]],
  'Lengua': [['Trabajo', 10], ['Exámenes', 50], ['Lectura', 10], ['Participación', 30]],
  'Inglés': [['Trabajo', 10], ['Exámenes', 50], ['Speaking', 10], ['Participación', 30]],
  'Sociales': [['Exámenes', 70], ['Participación', 30]],
  'Naturales': [['Exámenes', 70], ['Participación', 30]],
};
const GENERIC: [string, number][] = [['Trabajo', 20], ['Exámenes', 50], ['Participación', 30]];

export const defaultTopic = (subject?: string): [string, number][] => (subject && DEFAULT_TOPICS[subject]) || GENERIC;

/** Plantilla de serie de un tema para una asignatura (no se guarda en el cuaderno). */
export function builtinTopic(subject: string): Template {
  return {
    id: `builtin:${subject}`, name: `${subject} (de serie)`, scope: 'topic', subject, _ts: 0, _dev: 'builtin',
    nodes: [{ kind: 'folder', name: 'Tema', weight: 1, children: defaultTopic(subject).map(([name, weight]) => ({ kind: 'category', name, weight })) }],
  };
}

// ---------- Leer una estructura como plantilla ----------

const strip = (n: Node, children?: TemplateNode[]): TemplateNode => {
  const t: TemplateNode = { kind: n.kind, name: n.name, weight: n.weight };
  for (const k of ['calc', 'type', 'max', 'rubricId', 'options', 'description', 'criteria', 'round'] as const) {
    if (n[k] !== undefined) (t as any)[k] = n[k];
  }
  if (children?.length) t.children = children;
  return t;
};

/**
 * Árbol de una pestaña (o de una carpeta) sin notas, ids ni fechas.
 * Con `clean`, se quitan las carpetas y categorías que han quedado vacías (sin columnas debajo),
 * que es la «basura» que arrastra copiar en Additio; con `columns: false`, solo temas y categorías.
 */
export function treeOf(doc: Doc, termId: string, parentId: string | null, opts: { clean?: boolean; columns?: boolean } = {}): TemplateNode[] {
  const columns = opts.columns ?? true;
  const out: TemplateNode[] = [];
  for (const n of childrenOf(doc, termId, parentId)) {
    if (n.kind === 'column') { if (columns) out.push(strip(n)); continue; }
    const ch = treeOf(doc, termId, n.id, opts);
    const hasCols = ch.some(function has(c: TemplateNode): boolean { return c.kind === 'column' || !!c.children?.some(has); });
    if (opts.clean && columns && !hasCols) continue;
    out.push(strip(n, ch));
  }
  return out;
}

export function templateFromTerm(doc: Doc, termId: string, opts: { clean?: boolean; columns?: boolean } = {}): TemplateNode[] {
  return treeOf(doc, termId, null, opts);
}

export function templateFromFolder(doc: Doc, folderId: string, opts: { clean?: boolean; columns?: boolean } = {}): TemplateNode[] {
  const f = doc.nodes[folderId];
  return [strip(f, treeOf(doc, f.termId, f.id, opts))];
}

export const countNodes = (ns: TemplateNode[]): { folders: number; categories: number; columns: number } => {
  const c = { folders: 0, categories: 0, columns: 0 };
  const walk = (n: TemplateNode) => { c[n.kind === 'folder' ? 'folders' : n.kind === 'category' ? 'categories' : 'columns']++; n.children?.forEach(walk); };
  ns.forEach(walk);
  return c;
};

// ---------- Guardar y aplicar ----------

export function saveTemplate(t: { id?: string; name: string; scope: Template['scope']; subject?: string; nodes: TemplateNode[]; bands?: Template['bands'] }): string {
  const id = t.id ?? uid('tpl_');
  transact(t.id ? 'Editar plantilla' : 'Guardar plantilla', (tx) => tx.put('templates', { id, name: t.name.trim(), scope: t.scope, subject: t.subject, nodes: t.nodes, ...(t.bands ? { bands: t.bands } : {}) }));
  return id;
}
export function renameTemplate(id: string, name: string) { transact('Renombrar plantilla', (tx) => tx.patch('templates', id, { name: name.trim() })); }
export function removeTemplate(id: string) { transact('Borrar plantilla', (tx) => tx.remove('templates', id)); }

export function templatesFor(doc: Doc, subject?: string): Template[] {
  const saved = live(doc.templates).filter((t) => t.scope !== 'colors').sort((a, b) =>
    Number(b.subject === subject) - Number(a.subject === subject) || a.name.localeCompare(b.name, 'es'));
  const builtins = Object.keys(DEFAULT_TOPICS).map(builtinTopic);
  if (subject && !DEFAULT_TOPICS[subject]) builtins.unshift({ ...builtinTopic(subject), nodes: builtinTopic(subject).nodes });
  builtins.sort((a, b) => Number(b.subject === subject) - Number(a.subject === subject));
  return [...saved, ...builtins];
}

/** Siguiente número de tema en la pestaña («Tema 3» si ya hay Tema 1 y Tema 2). */
export function nextTopicNumber(doc: Doc, termId: string): number {
  const nums = childrenOf(doc, termId, null).map((n) => /(\d+)\s*$/.exec(n.name)?.[1]).filter(Boolean).map(Number);
  return nums.length ? Math.max(...nums) + 1 : childrenOf(doc, termId, null).length + 1;
}

export function putTree(tx: Tx, termId: string, parentId: string | null, nodes: TemplateNode[], firstOrder: number, rename?: (n: TemplateNode, i: number) => string) {
  nodes.forEach((n, i) => {
    const id = uid('n_');
    const { children, ...rest } = n;
    tx.put('nodes', { ...rest, id, termId, parentId, order: firstOrder + i, name: rename ? rename(n, i) : n.name });
    if (children?.length) putTree(tx, termId, id, children, 0);
  });
}

/**
 * Aplica una plantilla a una pestaña.
 *  - scope «topic»: añade `count` temas numerados a continuación de los que hay.
 *  - scope «term»: añade su estructura; con `replace`, antes borra lo que haya (y sus notas).
 */
export function applyTemplate(tpl: Pick<Template, 'scope' | 'nodes' | 'name'>, termId: string, opts: { count?: number; replace?: boolean } = {}): number {
  const doc = getDoc();
  let added = 0;
  transact(`Aplicar plantilla ${tpl.name}`, (tx) => {
    if (opts.replace) {
      const rec = (n: Node) => {
        for (const ch of childrenOf(doc, termId, n.id)) rec(ch);
        if (n.kind === 'column') for (const g of live(doc.grades)) if (g.columnId === n.id) tx.remove('grades', g.id);
        tx.remove('nodes', n.id);
      };
      childrenOf(doc, termId, null).forEach(rec);
    }
    const existing = opts.replace ? [] : childrenOf(doc, termId, null);
    let order = existing.length ? Math.max(...existing.map((n) => n.order)) + 1 : 0;
    if (tpl.scope === 'topic') {
      let num = opts.replace ? 1 : nextTopicNumber(doc, termId);
      for (let k = 0; k < (opts.count ?? 1); k++) {
        const base = tpl.nodes[0]?.name.replace(/\s*\d+\s*$/, '') || 'Tema';
        putTree(tx, termId, null, tpl.nodes.slice(0, 1), order++, () => `${base} ${num++}`);
        added++;
      }
    } else {
      putTree(tx, termId, null, tpl.nodes, order);
      added = tpl.nodes.length;
    }
  });
  return added;
}

/** ¿La pestaña tiene notas puestas? (para avisar antes de sustituir) */
export function termHasGrades(doc: Doc, termId: string): number {
  const cols = new Set(live(doc.nodes).filter((n) => n.termId === termId && n.kind === 'column').map((n) => n.id));
  return live(doc.grades).filter((g) => cols.has(g.columnId) && g.value !== null && g.value !== '').length;
}

// ---------- Pesos que suman 100 ----------

export interface WeightIssue { parentId: string | null; termId: string; label: string; sum: number; children: Node[] }

/**
 * Hermanos cuyos pesos parecen porcentajes pero no suman 100 (p. ej. 10+50+10+20 = 90).
 * Pesos pequeños e iguales (1, 1, 1) son pesos relativos a propósito y no se avisan.
 * Solo cuenta donde se hace media ponderada.
 */
export function weightIssue(doc: Doc, termId: string, parentId: string | null): WeightIssue | null {
  const parent = parentId ? doc.nodes[parentId] : undefined;
  if (parent && (parent.calc ?? 'weighted') !== 'weighted') return null;
  const ch = childrenOf(doc, termId, parentId).filter((n) => n.weight > 0);
  if (ch.length < 2) return null;
  const sum = Math.round(ch.reduce((s, n) => s + n.weight, 0) * 100) / 100;
  const looksPct = ch.some((n) => n.weight >= 5) || sum >= 20;
  const allEqual = ch.every((n) => n.weight === ch[0].weight);
  if (!looksPct || Math.abs(sum - 100) < 0.01) return null;
  if (allEqual && ch[0].weight <= 10) return null;
  const label = parent ? parent.name : (doc.terms[termId]?.name ?? 'Pestaña');
  return { parentId, termId, label, sum, children: ch };
}

export function weightIssues(doc: Doc, termId: string): WeightIssue[] {
  const out: WeightIssue[] = [];
  const walk = (parentId: string | null) => {
    const w = weightIssue(doc, termId, parentId);
    if (w) out.push(w);
    for (const n of childrenOf(doc, termId, parentId)) if (n.kind !== 'column') walk(n.id);
  };
  walk(null);
  return out;
}

/** Reparte los pesos en proporción para que sumen exactamente 100 (enteros). */
export function scaleTo100(weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights;
  const raw = weights.map((w) => (w / sum) * 100);
  const out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rest > 0 && weights[i] > 0) { out[i]++; rest--; } });
  return out;
}

export function fixWeights(issue: WeightIssue) {
  const w = scaleTo100(issue.children.map((n) => n.weight));
  transact(`Pesos de ${issue.label} al 100 %`, (tx) => issue.children.forEach((n, i) => tx.patch('nodes', n.id, { weight: w[i] })));
}

/**
 * Añade el siguiente tema («Tema 3») a una pestaña: con la misma estructura que el
 * último tema (sus categorías y porcentajes, sin columnas ni notas) o, si no hay,
 * la de serie de la asignatura. El nuevo tema entra en la nota final a partes
 * iguales y los demás se reajustan en proporción para seguir sumando 100.
 */
export function addNextTopic(termId: string, subject: string): { id: string; name: string } | null {
  const doc = getDoc();
  const top = childrenOf(doc, termId, null);
  const lastFolder = [...top].reverse().find((n) => n.kind === 'folder');
  const nodes = lastFolder ? templateFromFolder(doc, lastFolder.id, { clean: false, columns: false }) : builtinTopic(subject).nodes;
  const before = new Set(top.map((n) => n.id));
  applyTemplate({ name: 'Tema', scope: 'topic', nodes }, termId, { count: 1 });
  const after = childrenOf(getDoc(), termId, null);
  const added = after.find((n) => !before.has(n.id));
  if (!added) return null;
  const others = after.filter((n) => n.id !== added.id && n.weight > 0);
  const sum = others.reduce((a, n) => a + n.weight, 0);
  const looksPct = Math.abs(sum - 100) < 0.5 || others.some((n) => n.weight >= 5);
  transact('Peso del tema nuevo', (tx) => {
    if (!others.length) { tx.patch('nodes', added.id, { weight: 100 }); return; }
    if (!looksPct) { tx.patch('nodes', added.id, { weight: sum / others.length }); return; }
    const share = 100 / (others.length + 1);
    const w = scaleTo100([...others.map((n) => (n.weight / sum) * (100 - share)), share]);
    others.forEach((n, i) => tx.patch('nodes', n.id, { weight: w[i] }));
    tx.patch('nodes', added.id, { weight: w[w.length - 1] });
  });
  return { id: added.id, name: added.name };
}

/** Plantillas de colores guardadas por el maestro. */
export function colorTemplates(doc: Doc): Template[] {
  return live(doc.templates).filter((t) => t.scope === 'colors' && t.bands?.length).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Copia la estructura (carpetas, categorías, columnas y %; sin notas) de un cuaderno a otro, trimestre a trimestre. */
export function copyNotebookStructure(fromNb: string, toNb: string): number {
  const doc = getDoc();
  const terms = (nb: string) => live(doc.terms).filter((t) => t.notebookId === nb).sort((a, b) => a.order - b.order);
  const src = terms(fromNb), dst = terms(toNb);
  let n = 0;
  src.forEach((t, i) => {
    if (!dst[i]) return;
    const nodes = templateFromTerm(doc, t.id, { clean: false, columns: true });
    if (nodes.length) n += applyTemplate({ name: 'Copia', scope: 'term', nodes }, dst[i].id);
  });
  return n;
}
