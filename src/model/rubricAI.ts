import { uid } from './store';
import type { Rubric } from './types';

export type RubricDraft = Omit<Rubric, '_ts' | '_dev' | '_del'>;

export interface RubricAsk {
  description: string; // lo que quiere el maestro
  subject?: string;
  course?: string; // «3.º de Primaria»
  levels: number; // 3, 4 o 5
  /** Niveles propios (los del maestro); si están, mandan sobre `levels`. */
  scale?: { label: string; score: number }[];
}

const LEVEL_NAMES: Record<number, string[]> = {
  3: ['En proceso', 'Conseguido', 'Excelente'],
  4: ['Insuficiente', 'Suficiente', 'Bien', 'Excelente'],
  5: ['Insuficiente', 'Suficiente', 'Bien', 'Notable', 'Sobresaliente'],
};

/** Texto que se envía a Claude. No lleva datos de alumnos. */
export function buildRubricPrompt(a: RubricAsk): string {
  const scale = a.scale?.length ? [...a.scale].sort((x, y) => x.score - y.score) : null;
  const names = scale ? scale.map((l) => l.label) : LEVEL_NAMES[a.levels] ?? LEVEL_NAMES[4];
  const example = {
    name: 'Nombre corto de la rúbrica',
    subject: a.subject ?? '',
    description: 'Para qué sirve y criterios del currículo relacionados',
    levels: scale ? scale.map((l) => ({ label: l.label, score: l.score })) : names.map((label, i) => ({ label, score: i + 1 })),
    criteria: [{ name: 'Criterio', weight: 1, descriptors: names.map((n) => `Descriptor de ${n.toLowerCase()}`) }],
  };
  const lines = [
    'Soy maestro de Primaria en la Comunidad de Madrid (LOMLOE). Créame una rúbrica de evaluación para mi cuaderno de notas.',
    '',
    `Qué quiero evaluar: ${a.description.trim()}`,
    ...(a.subject ? [`Asignatura: ${a.subject}`] : []),
    ...(a.course ? [`Curso: ${a.course}`] : []),
    scale ? `Niveles (de menor a mayor, con sus puntos; usa exactamente estos): ${scale.map((l) => `${l.label} (${l.score})`).join(', ')}.` : `Niveles (de menor a mayor): ${names.join(', ')}.`,
    '',
    'Condiciones:',
    '- Entre 3 y 6 criterios, observables y redactados para alumnos de esa edad.',
    '- Un descriptor breve (máximo 15 palabras) por criterio y nivel.',
    '- Peso de cada criterio según su importancia (números enteros, p. ej. 1, 2, 3).',
    '- Si encaja, menciona en "description" los criterios de evaluación o competencias del currículo de Madrid relacionados.',
    '',
    'Respóndeme SOLO con un bloque de código JSON con exactamente esta forma (el array "descriptors" va en el mismo orden que "levels"):',
    '```json',
    JSON.stringify(example, null, 2),
    '```',
  ];
  return lines.join('\n');
}

/** Enlace que abre un chat nuevo de Claude con la petición ya escrita. */
export const claudeLink = (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;

/** Saca el primer objeto JSON de la respuesta de Claude (venga o no en un bloque ```json). */
function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const src = fenced ? fenced[1] : text;
  const start = src.indexOf('{');
  const end = src.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No encuentro la rúbrica en el texto pegado. Copia la respuesta entera de Claude.');
  const raw = src.slice(start, end + 1)
    .replace(/[“”]/g, '"') // comillas «tipográficas» que a veces se cuelan al copiar
    .replace(/,\s*([}\]])/g, '$1'); // comas finales
  try { return JSON.parse(raw); } catch { throw new Error('El texto pegado no es una rúbrica válida (JSON incompleto). Copia de nuevo toda la respuesta.'); }
}

const str = (v: unknown, d = '') => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : d);
const num = (v: unknown, d: number) => { const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };

/** Convierte la respuesta de Claude en una rúbrica lista para revisar y guardar. */
export function parseRubricReply(text: string, order = 0): RubricDraft {
  const j = extractJson(text) as any;
  if (!j || typeof j !== 'object') throw new Error('La respuesta no tiene forma de rúbrica.');
  const levelsIn: any[] = Array.isArray(j.levels) ? j.levels : [];
  if (levelsIn.length < 2) throw new Error('La rúbrica necesita al menos 2 niveles.');
  const levels = levelsIn.map((l, i) => ({
    id: uid('l_'),
    label: str(typeof l === 'string' ? l : l?.label, `Nivel ${i + 1}`),
    score: num(typeof l === 'object' ? l?.score : undefined, i + 1),
  }));
  const critIn: any[] = Array.isArray(j.criteria) ? j.criteria : [];
  if (!critIn.length) throw new Error('La rúbrica no tiene criterios.');
  const criteria = critIn.map((c, i) => {
    const d = c?.descriptors;
    const descriptors: Record<string, string> = {};
    levels.forEach((l, k) => {
      const v = Array.isArray(d) ? d[k] : d && typeof d === 'object' ? d[l.label] ?? d[levelsIn[k]?.label] : undefined;
      if (str(v)) descriptors[l.id] = str(v);
    });
    return { id: uid('c_'), name: str(c?.name, `Criterio ${i + 1}`), weight: num(c?.weight, 1), descriptors };
  });
  return {
    id: uid('r_'),
    name: str(j.name, 'Rúbrica de Claude'),
    subject: str(j.subject) || undefined,
    description: str(j.description) || undefined,
    levels, criteria, order,
  };
}
