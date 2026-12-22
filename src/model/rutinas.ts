// Rutinas de gimnasio (Full body A, B, A2…) y los pesos de cada día. Van en «settings», un registro por rutina y otro
// por ejercicio y día.
import { live } from './grading';
import { getDoc, transact } from './store';
import type { Doc, Workout } from './types';

export interface Exercise { n: string; series: number; reps: string; rir?: number }
export interface Routine { id: string; name: string; ex: Exercise[] }

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const all = <T>(doc: Doc, prefix: string): T[] => live(doc.settings as any).filter((r: any) => r.id.startsWith(prefix)) as any;

export const routines = (doc: Doc): Routine[] => all<Routine>(doc, 'rutina_').sort((a, b) => a.name.localeCompare(b.name));
export const routineId = (name: string) => `rutina_${slug(name)}`;

/** La rutina que toca en un entreno de gym: la que se nombra en su título («Full body A2» no es «Full body A»). */
export function routineFor(doc: Doc, w: Pick<Workout, 'sport' | 'title' | 'detail'>): Routine | undefined {
  if (w.sport !== 'gym') return undefined;
  const text = `-${slug(w.title ?? '')}-`;
  return routines(doc).filter((r) => text.includes(`-${slug(r.name)}-`)).sort((a, b) => b.name.length - a.name.length)[0];
}

/** «Jalón neutro 2x6-8 RIR1» → ejercicio. Las líneas sin series se quedan como una serie. */
export function parseExercises(text: string): Exercise[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const rir = line.match(/\brir\s*(\d)\b/i);
    const rest = rir ? line.replace(rir[0], '').trim() : line;
    const m = rest.match(/^(.*?)[\s:,·-]+(\d{1,2})\s*[x×]\s*([\d]+(?:\s*-\s*\d+)?)\s*$/i);
    const ex: Exercise = m ? { n: m[1].trim(), series: Number(m[2]), reps: m[3].replace(/\s+/g, '') } : { n: rest, series: 1, reps: '' };
    if (rir) ex.rir = Number(rir[1]);
    return ex;
  });
}
export const exercisesText = (ex: Exercise[]) => ex.map((e) => `${e.n}${e.reps ? ` ${e.series}x${e.reps}` : ''}${e.rir !== undefined ? ` RIR${e.rir}` : ''}`).join('\n');

export function saveRoutine(name: string, ex: Exercise[]) {
  const n = name.trim();
  if (!n || !ex.length) return;
  transact(`Rutina ${n}`, (tx) => tx.put('settings', { id: routineId(n), name: n, ex } as any));
}
export const removeRoutine = (id: string) => transact('Borrar rutina', (tx) => tx.remove('settings', id));

const weightId = (date: string, exercise: string) => `peso_${date}_${slug(exercise)}`;
export const weightOn = (doc: Doc, date: string, exercise: string): string => {
  const r = doc.settings?.[weightId(date, exercise)] as any;
  return r && !r._del ? r.text : '';
};
/** La última vez que apuntaste ese ejercicio antes de «date» (da igual en qué rutina). */
export function lastWeight(doc: Doc, exercise: string, date: string): { date: string; text: string } | undefined {
  const k = slug(exercise);
  return all<{ date: string; ex: string; text: string }>(doc, 'peso_')
    .filter((r) => r.date < date && slug(r.ex) === k && r.text)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}
export function setWeight(date: string, exercise: string, text: string) {
  const t = text.trim();
  if (t === weightOn(getDoc(), date, exercise)) return;
  transact(`Peso de ${exercise}`, (tx) => tx.put('settings', { id: weightId(date, exercise), date, ex: exercise, text: t } as any));
}
