// Currículo LOMLOE de Primaria de la Comunidad de Madrid (Decreto 61/2022):
// competencias específicas y criterios de evaluación de 1.º a 6.º.
// Los textos están en src/data/curriculo-madrid-primaria.json (generado con
// scripts/build-curriculo.py) y se cargan solo cuando hacen falta.
import { useEffect, useState } from 'react';
import { live, numericValue, gradeId } from './grading';
import type { Doc, Node, Notebook } from './types';

export interface Criterion { code: string; text: string }
export interface Competencia { n: string; text: string; note?: string }
export interface Area {
  id: string;
  name: string;
  short: string;
  competencias: Competencia[];
  /** Curso ("1".."6") → criterios de evaluación. */
  courses: Record<string, Criterion[]>;
}
export interface Curriculum { source: string; areas: Area[] }

let cache: Curriculum | null = null;
let loading: Promise<Curriculum> | null = null;

export function loadCurriculum(): Promise<Curriculum> {
  if (cache) return Promise.resolve(cache);
  loading ??= import('../data/curriculo-madrid-primaria.json').then((m) => (cache = (m.default ?? m) as Curriculum));
  return loading;
}

/** El currículo, o null mientras se carga. */
export function useCurriculum(): Curriculum | null {
  const [cur, setCur] = useState<Curriculum | null>(cache);
  useEffect(() => { if (!cur) void loadCurriculum().then(setCur); }, [cur]);
  return cur;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Área del currículo que corresponde a una asignatura escrita a mano. */
export function guessArea(subject: string): string | undefined {
  const s = norm(subject);
  if (/matem|mates/.test(s)) return 'matematicas';
  if (/ingl|english|extranjera/.test(s) && !/segunda/.test(s)) return 'lengua-extranjera';
  if (/franc|aleman|segunda/.test(s)) return 'segunda-lengua-extranjera';
  if (/lengua|castellan|literat/.test(s)) return 'lengua-castellana-y-literatura';
  if (/social/.test(s)) return 'ciencias-sociales';
  if (/natur|ciencia|science/.test(s)) return 'ciencias-de-la-naturaleza';
  if (/artist|plast|music|arts?\b/.test(s)) return 'educacion-artistica';
  if (/fisica|e\.?f\.?$|pe\b/.test(s)) return 'educacion-fisica';
  if (/tecno|robot/.test(s)) return 'tecnologia-y-robotica';
  if (/valores|civic|etic/.test(s)) return 'educacion-en-valores-civicos-y-eticos';
  return undefined;
}

/** Curso (1-6) a partir de «3.º A», «3º Primaria», «4B»… */
export function guessLevel(...texts: (string | undefined)[]): number | undefined {
  for (const t of texts) {
    const m = t && /(?:^|\D)([1-6])\s*(?:\.?\s*[ºo°]|\s*[a-e]\b|$)/i.exec(t.trim());
    if (m) return Number(m[1]);
  }
  return undefined;
}

/** Área y curso del cuaderno: los guardados o, si faltan, los deducidos. */
export function curriculumOf(doc: Doc, nb: Notebook): { area?: string; level?: number } {
  const g = doc.groups[nb.groupId];
  return { area: nb.area ?? guessArea(nb.subject), level: nb.level ?? guessLevel(g?.name, g?.course) };
}

export function areaById(cur: Curriculum, id?: string) {
  return cur.areas.find((a) => a.id === id);
}

export function criteriaFor(cur: Curriculum, area?: string, level?: number): Criterion[] {
  const a = areaById(cur, area);
  return (a && level && a.courses[String(level)]) || [];
}

/** «2.3» → «2» */
export const competenciaOf = (code: string) => code.split('.')[0];

/** Columnas del cuaderno (en una pestaña o en todas) que evalúan algún criterio. */
export function linkedColumns(doc: Doc, notebookId: string, termId: string | 'all'): Node[] {
  const terms = new Set(
    live(doc.terms).filter((t) => t.notebookId === notebookId && (termId === 'all' || t.id === termId)).map((t) => t.id),
  );
  return live(doc.nodes).filter((n) => n.kind === 'column' && terms.has(n.termId) && n.criteria?.length);
}

/**
 * Nota de cada criterio para un alumno: media de las columnas que lo evalúan
 * (en escala 0-10). Las celdas vacías y las columnas de texto no cuentan.
 */
export function criteriaGrades(doc: Doc, cols: Node[], studentId: string): Map<string, number> {
  const acc = new Map<string, { s: number; n: number }>();
  for (const c of cols) {
    const v = numericValue(c, doc.grades[gradeId(c.id, studentId)]);
    if (v === null) continue;
    for (const code of c.criteria ?? []) {
      const a = acc.get(code) ?? { s: 0, n: 0 };
      a.s += v; a.n += 1;
      acc.set(code, a);
    }
  }
  return new Map([...acc].map(([k, a]) => [k, a.s / a.n]));
}

/** Nota de cada competencia específica: media de sus criterios con nota. */
export function competenciaGrades(byCriterion: Map<string, number>): Map<string, number> {
  const acc = new Map<string, { s: number; n: number }>();
  for (const [code, v] of byCriterion) {
    const k = competenciaOf(code);
    const a = acc.get(k) ?? { s: 0, n: 0 };
    a.s += v; a.n += 1;
    acc.set(k, a);
  }
  return new Map([...acc].map(([k, a]) => [k, a.s / a.n]));
}

/** Nivel de logro habitual en los informes LOMLOE a partir de una nota 0-10. */
export function achievement(v: number | null | undefined): string {
  if (v == null) return '';
  if (v < 5) return 'Insuficiente';
  if (v < 6) return 'Suficiente';
  if (v < 7) return 'Bien';
  if (v < 9) return 'Notable';
  return 'Sobresaliente';
}

/** IN, SU, BI, NT, SB */
export function achievementShort(v: number | null | undefined): string {
  return ({ Insuficiente: 'IN', Suficiente: 'SU', Bien: 'BI', Notable: 'NT', Sobresaliente: 'SB' } as Record<string, string>)[achievement(v)] ?? '';
}
