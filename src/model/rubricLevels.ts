// Escalas de niveles de rúbrica: las del maestro (editables) y la de serie.
// Se guardan como plantillas con scope 'levels'; la marcada isDefault se usa en las rúbricas nuevas.
import { live } from './grading';
import { getDoc, transact, uid } from './store';
import type { Doc, Rubric, RubricLevel, Template } from './types';

export type LevelSpec = { label: string; score: number; color?: string };

/** La escala del maestro, de menor a mayor. */
export const BUILTIN_LEVELS: LevelSpec[] = [
  { label: 'Necesita mejora', score: 2, color: '#e57373' },
  { label: 'En proceso', score: 5, color: '#ffb74d' },
  { label: 'Satisfactorio', score: 7, color: '#aed581' },
  { label: 'Excelente', score: 10, color: '#4caf50' },
];

export function levelSets(doc: Doc): Template[] {
  return live(doc.templates).filter((t) => t.scope === 'levels' && t.levels?.length).sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault) || a.name.localeCompare(b.name, 'es'));
}

export function defaultLevels(doc: Doc): LevelSpec[] {
  return levelSets(doc).find((t) => t.isDefault)?.levels ?? BUILTIN_LEVELS;
}

export const withIds = (ls: LevelSpec[]): RubricLevel[] =>
  [...ls].sort((a, b) => a.score - b.score).map((l) => ({ id: uid('l_'), label: l.label, score: l.score, ...(l.color ? { color: l.color } : {}) }));

export function saveLevelSet(t: { id?: string; name: string; levels: LevelSpec[]; isDefault?: boolean }) {
  const id = t.id ?? uid('tl_');
  transact('Escala de niveles', (tx) => {
    if (t.isDefault) for (const o of levelSets(getDoc())) if (o.id !== id && o.isDefault) tx.patch('templates', o.id, { isDefault: undefined });
    tx.put('templates', { id, name: t.name.trim() || 'Mis niveles', scope: 'levels', nodes: [], levels: [...t.levels].sort((a, b) => a.score - b.score), ...(t.isDefault ? { isDefault: true } : {}) } as unknown as Template);
  });
  return id;
}

export function setDefaultSet(id: string | null) {
  transact('Escala por defecto', (tx) => {
    for (const o of levelSets(getDoc())) {
      if (o.id === id && !o.isDefault) tx.patch('templates', o.id, { isDefault: true });
      else if (o.id !== id && o.isDefault) tx.patch('templates', o.id, { isDefault: undefined });
    }
  });
}

export function removeLevelSet(id: string) { transact('Borrar escala', (tx) => tx.remove('templates', id)); }

// Rojo → naranja → amarillo → verde según la posición del nivel.
const RAMP = ['#e57373', '#ffb74d', '#fff176', '#aed581', '#4caf50'];
function ramp(t: number) {
  const x = Math.max(0, Math.min(1, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const f = x - i;
  const h = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
  const [a, b] = [h(RAMP[i]), h(RAMP[i + 1])];
  return '#' + a.map((v, k) => Math.round(v + (b[k] - v) * f).toString(16).padStart(2, '0')).join('');
}

/** Color de un nivel: el suyo o, si no tiene, según su puntuación entre el más bajo y el más alto. */
export function levelColor(levels: { score: number; color?: string }[], l: { score: number; color?: string }): string {
  if (l.color) return l.color;
  const s = levels.map((x) => x.score);
  const lo = Math.min(...s), hi = Math.max(...s);
  return ramp(hi > lo ? (l.score - lo) / (hi - lo) : 1);
}

/**
 * Cambia los niveles de una rúbrica por los de una escala. Los descriptores se conservan
 * alineando desde arriba (el más alto con el más alto…); los niveles que sobran quedan vacíos.
 */
export function applyLevelSet(r: Pick<Rubric, 'levels' | 'criteria'>, set: LevelSpec[]): Pick<Rubric, 'levels' | 'criteria'> {
  const old = [...r.levels].sort((a, b) => b.score - a.score);
  const lv = withIds(set);
  const top = [...lv].reverse();
  return {
    levels: lv,
    criteria: r.criteria.map((c) => ({
      ...c,
      descriptors: Object.fromEntries(top.map((l, i) => [l.id, old[i] ? c.descriptors[old[i].id] ?? '' : ''])),
    })),
  };
}

/** Pone a los niveles el color de la escala por defecto cuando el nombre coincide (rúbricas importadas o de Claude). */
export function colorFromSets(doc: Doc, levels: RubricLevel[]): RubricLevel[] {
  const known = [...defaultLevels(doc), ...levelSets(doc).flatMap((t) => t.levels ?? [])];
  return levels.map((l) => l.color ? l : { ...l, ...(known.find((k) => k.label.toLowerCase() === l.label.trim().toLowerCase() && k.color)?.color ? { color: known.find((k) => k.label.toLowerCase() === l.label.trim().toLowerCase())!.color } : {}) });
}

/** Carpetas que salen siempre, como en Recursos. */
export const RUBRIC_FOLDERS = ['Matemáticas', 'Lengua', 'Inglés', 'Sociales', 'Naturales'];
export const NO_FOLDER = 'Otras';
/** Carpeta de una rúbrica: la que se le puso; si no, su asignatura; si no, «Otras». */
export const rubricFolder = (r: Pick<Rubric, 'folder' | 'subject'>) => r.folder?.trim() || r.subject?.trim() || NO_FOLDER;
/** Todas las carpetas: las de siempre, las que se usan y «Otras» al final. */
export function rubricFolders(doc: Doc, extra: string[] = []): string[] {
  const used = live(doc.rubrics).map(rubricFolder).sort((a, b) => a.localeCompare(b, 'es'));
  return [...new Set([...RUBRIC_FOLDERS, ...used, ...extra])].filter((f) => f !== NO_FOLDER).concat(NO_FOLDER);
}
/** Rúbricas agrupadas por carpeta (solo las que tienen alguna), por orden alfabético dentro. */
export function rubricsByFolder(doc: Doc, list: Rubric[] = live(doc.rubrics)): { folder: string; rubrics: Rubric[] }[] {
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return rubricFolders(doc).map((folder) => ({ folder, rubrics: sorted.filter((r) => rubricFolder(r) === folder) })).filter((g) => g.rubrics.length);
}
