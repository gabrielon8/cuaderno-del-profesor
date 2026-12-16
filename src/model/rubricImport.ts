import Papa from 'papaparse';
import { uid } from './store';
import type { RubricDraft } from './rubricAI';

/**
 * Importar rúbricas desde Excel o CSV. Una hoja = una rúbrica. Formato flexible:
 *
 *   (opcional) Título en una celda suelta     → nombre de la rúbrica
 *   Criterio | Peso | Insuficiente (1) | Suficiente (2) | Bien (3) | Excelente (4)
 *   Pronunciación | 2 | Cuesta entenderle | …
 *
 * - La columna «Peso» (o «%», «Ponderación») es opcional; admite «40 %».
 * - Los puntos de cada nivel pueden ir en la cabecera («Bien (3)», «Bien - 3 pt»)
 *   o en una fila que empiece por «Puntos». Si no hay, se ponen 1, 2, 3…
 * - Los niveles pueden ir de mayor a menor: se ordenan solos.
 */

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const HEAD = /^(criterios?|indicador(es)?|aspectos?( a evaluar)?|items?|dimension(es)?|elementos?)$/;
const WEIGHT = /^(peso|%|ponderacion|porcentaje|valor)$/;
const POINTS = /^(puntos|puntuacion|pt|pts|valor)$/;
const TOP_WORDS = /excelente|sobresaliente|experto|avanzado|muy bien|logrado plenamente/;
const parseNum = (v: string) => { const n = parseFloat(v.replace('%', '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

export function rowsToRubric(rowsIn: unknown[][], fallbackName: string, order = 0): RubricDraft {
  const rows = rowsIn.map((r) => (r ?? []).map((c) => (c == null ? '' : String(c).trim())));
  const nonEmpty = (r: string[]) => r.filter(Boolean).length;

  // Cabecera: la fila cuyo primer texto parece «Criterio»; si no, la primera con 3 o más celdas.
  let h = rows.findIndex((r) => HEAD.test(norm(r.find(Boolean) ?? '')));
  if (h < 0) h = rows.findIndex((r) => nonEmpty(r) >= 3);
  if (h < 0) throw new Error(`«${fallbackName}»: no encuentro la tabla (una fila de cabecera con los niveles).`);
  const head = rows[h];
  const c0 = head.findIndex(Boolean);
  const wCol = head.findIndex((c, i) => i > c0 && WEIGHT.test(norm(c)));

  // Título: una celda suelta por encima de la cabecera.
  const title = rows.slice(0, h).map((r) => r.filter(Boolean)).find((r) => r.length === 1)?.[0];
  const description = rows.slice(0, h).map((r) => r.filter(Boolean)).filter((r) => r.length === 1).slice(1).map((r) => r[0]).join(' ') || undefined;

  // Niveles: el resto de celdas de la cabecera.
  let levels = head.map((c, i) => ({ i, c })).filter(({ i, c }) => i > c0 && i !== wCol && c)
    .map(({ i, c }) => {
      const m = c.match(/^(.*?)[\s:–-]*\(?\s*(\d+(?:[.,]\d+)?)\s*(?:pt|pts|puntos?|p)?\s*\)?$/i);
      const label = m && m[1].trim() ? m[1].trim() : c;
      return { col: i, label, score: m && m[1].trim() ? parseNum(m[2]) : NaN };
    });
  if (levels.length < 2) throw new Error(`«${fallbackName}»: hacen falta al menos 2 niveles en la cabecera.`);

  // Fila «Puntos» opcional.
  const body = rows.slice(h + 1);
  const pIdx = body.findIndex((r) => POINTS.test(norm(r[c0] ?? '')));
  if (pIdx >= 0) levels = levels.map((l) => ({ ...l, score: isNaN(parseNum(body[pIdx][l.col] ?? '')) ? l.score : parseNum(body[pIdx][l.col]) }));

  // Sin puntos: 1, 2, 3… según el orden (al revés si empieza por «Excelente»).
  if (levels.some((l) => isNaN(l.score))) {
    const desc = TOP_WORDS.test(norm(levels[0].label)) && !TOP_WORDS.test(norm(levels.at(-1)!.label));
    levels = levels.map((l, k) => ({ ...l, score: desc ? levels.length - k : k + 1 }));
  }
  levels.sort((a, b) => a.score - b.score);
  const withIds = levels.map((l) => ({ ...l, id: uid('l_') }));

  const criteria = body
    .filter((r, k) => k !== pIdx && (r[c0] ?? '').trim())
    .map((r) => {
      const w = wCol >= 0 ? parseNum(r[wCol] ?? '') : NaN;
      const descriptors: Record<string, string> = {};
      for (const l of withIds) if (r[l.col]) descriptors[l.id] = r[l.col];
      return { id: uid('c_'), name: r[c0], weight: w > 0 ? w : 1, descriptors };
    });
  if (!criteria.length) throw new Error(`«${fallbackName}»: no hay criterios debajo de la cabecera.`);

  return {
    id: uid('r_'),
    name: title || fallbackName,
    description,
    levels: withIds.map(({ id, label, score }) => ({ id, label, score })),
    criteria,
    order,
  };
}

/** Lee un .xlsx (todas las hojas con tabla) o un .csv. Devuelve las rúbricas y los avisos de hojas que no se entendieron. */
export async function parseRubricFile(file: File, order = 0): Promise<{ rubrics: RubricDraft[]; warnings: string[] }> {
  const base = file.name.replace(/\.[^.]+$/, '');
  const sheets: { name: string; rows: unknown[][] }[] = [];
  if (/\.xlsx$/i.test(file.name)) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    for (const s of await readXlsxFile(file)) sheets.push({ name: s.sheet, rows: s.data as unknown[][] });
  } else {
    sheets.push({ name: base, rows: Papa.parse<string[]>(await file.text(), { skipEmptyLines: true }).data });
  }
  const rubrics: RubricDraft[] = [];
  const warnings: string[] = [];
  for (const s of sheets) {
    if (!s.rows.some((r) => (r ?? []).some((c) => c != null && String(c).trim()))) continue;
    try {
      rubrics.push(rowsToRubric(s.rows, sheets.length === 1 && /^(hoja|sheet)\s*\d*$/i.test(s.name) ? base : s.name, order + rubrics.length));
    } catch (e) { warnings.push((e as Error).message); }
  }
  return { rubrics, warnings };
}

/** Plantilla de Excel para rellenar a mano. */
export async function rubricTemplateXlsx(): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const b = (v: string) => ({ value: v, fontWeight: 'bold' as const });
  const data = [
    [b('Speaking: verb to be')],
    [{ value: 'Presentarse y describir a un compañero.' }],
    [],
    [b('Criterio'), b('Peso'), b('Insuficiente (1)'), b('Suficiente (2)'), b('Bien (3)'), b('Excelente (4)')],
    ['Uso de am / is / are', 2, 'No lo usa', 'Con muchos errores', 'Pocos errores', 'Siempre correcto'].map((v) => ({ value: v })),
    ['Pronunciación', 1, 'Cuesta entenderle', 'Se le entiende con esfuerzo', 'Se le entiende bien', 'Pronuncia con claridad'].map((v) => ({ value: v })),
    ['Fluidez', 1, 'Se bloquea', 'Muchas pausas', 'Pocas pausas', 'Habla con soltura'].map((v) => ({ value: v })),
  ];
  return writeXlsxFile(data as any, { sheet: 'Speaking', columns: [{ width: 26 }, { width: 8 }, { width: 26 }, { width: 26 }, { width: 26 }, { width: 26 }] } as any).toBlob();
}
