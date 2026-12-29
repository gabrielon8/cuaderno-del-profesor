// Enlaces a «Profe 2.0» (la web de aula del maestro) desde el planificador. Solo se abren direcciones: no se le manda ningún dato.
// El índice de temas (profe20.json) se rehace con scripts/indice-profe20.cjs.
import type { Doc } from './types';

export const PROFE20 = 'https://aula.profe20.workers.dev/';
export type RawTopic = [block: string, title: string, desc: string, key: string, n: number];
export interface P20Topic { block: string; title: string; desc: string; url: string; exam: string }

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Asignatura (como se llama en Profe 2.0) y curso de un cuaderno. */
export function p20Of(doc: Doc, notebookId?: string): { subject?: string; course?: number } {
  const nb = notebookId ? doc.notebooks[notebookId] : undefined;
  if (!nb) return {};
  const s = fold(nb.subject), g = doc.groups[nb.groupId];
  const subject = ([['mat', 'mates'], ['leng', 'lengua'], ['ingl', 'ingles'], ['engl', 'ingles'], ['soci', 'sociales'], ['natur', 'naturales']] as const).find(([k]) => s.includes(k))?.[1];
  const c = /[1-6]/.exec(g?.course ?? '') ?? /[1-6]/.exec(g?.name ?? '');
  return { subject, course: c ? Number(c[0]) : undefined };
}

export const p20Home = (subject?: string, course?: number) => `${PROFE20}#${subject ? `${subject}${course ? `-${course}` : ''}` : 'asignaturas'}`;

export function p20Topics(index: Record<string, RawTopic[]>, subject: string, course: number): P20Topic[] {
  return (index[`${subject}${course}`] ?? []).map(([block, title, desc, key, n]) => ({
    block, title, desc, url: `${PROFE20}#${key === 'orto' ? 'ortografia' : key}-${course}-${n}`, exam: `${PROFE20}#examenes-${subject}-${course}-${key}-${n}`,
  }));
}

const SKIP = new Set(['pagina', 'paginas', 'libro', 'ejercicio', 'ejercicios', 'repaso', 'examen', 'ficha', 'fichas', 'tema', 'clase', 'leer', 'texto', 'hacer', 'para', 'como', 'unit', 'unidad', 'usar', 'todos', 'sobre']);
/** Raíz sencilla, para que «tabla» encuentre «tablas» y «fracción», «fracciones». */
const stems = (t: string) => [...new Set(fold(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !SKIP.has(w)).map((w) => w.slice(0, 5).replace(/s$/, '')))];

/** Los temas que más se parecen a un texto (el título y el detalle de la clase), de más a menos. */
export function p20Match(topics: P20Topic[], text: string, max = 4): P20Topic[] {
  const q = stems(text);
  if (!q.length) return [];
  return topics.map((t, i) => {
    const a = stems(t.title), b = stems(t.desc);
    return { t, i, p: q.reduce((x, w) => x + (a.some((y) => y.startsWith(w)) ? 3 : b.some((y) => y.startsWith(w)) ? 1 : 0), 0) };
  }).filter((x) => x.p).sort((x, y) => y.p - x.p || x.i - y.i).slice(0, max).map((x) => x.t);
}
/** Buscar escribiendo: todas las palabras tienen que estar. */
export function p20Search(topics: P20Topic[], q: string): P20Topic[] {
  const w = fold(q).split(/\s+/).filter(Boolean);
  return topics.filter((t) => { const x = fold(`${t.title} ${t.desc} ${t.block}`); return w.every((y) => x.includes(y)); });
}
