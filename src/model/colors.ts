// Colores de las notas en el cuaderno: tramos que elige el maestro por cuaderno.
// (La junta de evaluación sigue usando siempre IN/SU/BI/NT/SB.)
import { transact } from './store';
import type { ColorBand, Notebook } from './types';
import { live } from './grading';
import { getDoc } from './store';

export const DEFAULT_BANDS: ColorBand[] = [
  { from: 0, bg: '#fde2e2', label: 'Insuficiente' },
  { from: 5, bg: '#ffe8cc', label: 'Suficiente' },
  { from: 6, bg: '#fff4b8', label: 'Bien' },
  { from: 7, bg: '#dbe8fb', label: 'Notable' },
  { from: 9, bg: '#d8f0da', label: 'Sobresaliente' },
];

export const BAND_PRESETS: { name: string; bands: ColorBand[] }[] = [
  { name: 'Cinco colores (Insuficiente → Sobresaliente)', bands: DEFAULT_BANDS },
  { name: 'Aprobado / suspenso', bands: [{ from: 0, bg: '#fde2e2', label: 'Suspenso' }, { from: 5, bg: '#d8f0da', label: 'Aprobado' }] },
  { name: 'Suspenso, 5-8 verde, 8-10 azul', bands: [
    { from: 0, bg: '#fde2e2', label: 'Suspenso' }, { from: 5, bg: '#d8f0da', label: 'De 5 a 8' }, { from: 8, bg: '#dbe8fb', label: 'De 8 a 10' },
  ] },
  { name: 'Solo marcar los suspensos', bands: [{ from: 0, bg: '#fde2e2', label: 'Suspenso' }, { from: 5, bg: '', label: 'Sin color' }] },
];

/** Tramos de un cuaderno (null si tiene los colores apagados). */
export function bandsOf(nb: Notebook | undefined): ColorBand[] | null {
  if (!nb || nb.gradeColors === false) return null;
  return nb.colorBands?.length ? nb.colorBands : DEFAULT_BANDS;
}

/** Tramo en el que cae una nota sobre 10: el último cuyo «desde» es ≤ la nota. */
export function bandFor(bands: ColorBand[] | null | undefined, v: number | null | undefined): ColorBand | undefined {
  if (!bands || v == null || !Number.isFinite(v)) return undefined;
  const sorted = [...bands].sort((a, b) => a.from - b.from);
  let hit: ColorBand | undefined;
  for (const b of sorted) if (v >= b.from - 1e-9) hit = b;
  return hit ?? sorted[0];
}

/** Ordena, quita repetidos y obliga a que el primer tramo empiece en 0. */
export function normalizeBands(bands: ColorBand[]): ColorBand[] {
  const out = [...bands].filter((b) => Number.isFinite(b.from)).sort((a, b) => a.from - b.from)
    .filter((b, i, arr) => i === 0 || b.from !== arr[i - 1].from);
  if (out.length) out[0] = { ...out[0], from: 0 };
  return out;
}

export function setBands(notebookIds: string[], bands: ColorBand[] | undefined) {
  transact('Colores de las notas', (tx) => {
    for (const id of notebookIds) if (tx.get('notebooks', id)) tx.patch('notebooks', id, { colorBands: bands, gradeColors: true });
  });
}

export const allNotebookIds = () => live(getDoc().notebooks).map((n) => n.id);
