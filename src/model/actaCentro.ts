// Acta de la junta en el Word del centro: la app cuenta los resultados por área (IN, SU, BI, NT, SB)
// y las características del alumnado (ACNEE, refuerzos, compensatoria, absentismo), y rellena
// la tabla del Word que manda el centro (el maestro lo sube; no se guarda ningún modelo en la app).
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { live } from './grading';
import { juntaRow, periodsOf, studentsOfGroup } from './junta';
import type { Doc, Student } from './types';

export type Counts = (number | null)[]; // IN, SU, BI, NT, SB, SB-M
export const COUNT_LABELS = ['IN', 'SU', 'BI', 'NT', 'SB', 'SB-M'];

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[:.]$/, '').trim();

/** Áreas de Primaria, en el orden en que se buscan (las más concretas primero). */
export const AREAS: { k: string; label: string; re: RegExp }[] = [
  { k: 'mus', label: 'Música y danza', re: /musica|^musd?$/ },
  { k: 'plas', label: 'Plástica y visual', re: /plastica|^plav$/ },
  { k: 'in', label: 'Inglés', re: /ingles|^lex|lengua extranjera/ },
  { k: 'lc', label: 'Lengua Castellana', re: /lengua castellana|^lengua$|^lc$|^lengua y literatura$/ },
  { k: 'cn', label: 'Ciencias de la Naturaleza', re: /naturaleza|^cna?$/ },
  { k: 'cs', label: 'Ciencias Sociales', re: /sociales|^cso?$/ },
  { k: 'ef', label: 'Educación Física', re: /fisica|^ef$/ },
  { k: 'ma', label: 'Matemáticas', re: /matematicas|^ma$|^mat$/ },
  { k: 'rel', label: 'Religión', re: /religion|^rel$/ },
  { k: 'val', label: 'Atención educativa / Valores', re: /valores|atencion educativa/ },
  { k: 'art', label: 'Educación Artística', re: /^(educacion )?artistica$|^art$/ },
];
export const areaKey = (label: string): string | undefined => { const n = norm(label); return AREAS.find((a) => a.re.test(n))?.k; };

/** Posición en IN, SU, BI, NT, SB de una nota. */
export function calIndex(n: number): number { const r = Math.round(n); return r < 5 ? 0 : r === 5 ? 1 : r === 6 ? 2 : r <= 8 ? 3 : 4; }
const CAL_TXT: Record<string, number> = { in: 0, insuficiente: 0, su: 1, suficiente: 1, bi: 2, bien: 2, nt: 3, notable: 3, sb: 4, sobresaliente: 4 };

const empty = (): Counts => [0, 0, 0, 0, 0, 0];

/** Recuento por área con las notas de junta del cuaderno (solo las áreas que tiene el maestro). */
export function countsFromCuaderno(doc: Doc, groupId: string, period: string): Record<string, Counts> {
  const out: Record<string, Counts> = {};
  const students = studentsOfGroup(doc, groupId);
  for (const nb of live(doc.notebooks).filter((n) => n.groupId === groupId)) {
    const k = areaKey(nb.subject); if (!k) continue;
    const p = periodsOf(doc, nb.id).find((x) => x.key === period); if (!p) continue;
    const c = empty(); let any = false;
    for (const s of students) { const j = juntaRow(doc, nb, p, s).junta; if (j !== null) { c[calIndex(j)]!++; any = true; } }
    if (any) out[k] = c;
  }
  return out;
}

/**
 * Notas copiadas de Raíces (la tabla de calificaciones: una fila por alumno y una columna por área,
 * con cabecera CNA, CSO, ART, MUSD, PLAV, EF, LC, LEX(IN), MA…). Devuelve el recuento por área.
 */
export function parseRaices(text: string): { counts: Record<string, Counts>; students: number } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const split = (l: string) => (l.includes('\t') ? l.split('\t') : l.split(/\s{2,}/)).map((x) => x.trim());
  let head: (string | undefined)[] = [], hi = -1;
  for (let i = 0; i < lines.length; i++) {
    const keys = split(lines[i]).map((c) => (c ? areaKey(c.replace(/\(.*\)/, '').trim()) ?? areaKey(c) : undefined));
    if (keys.filter(Boolean).length >= 3) { head = keys; hi = i; break; }
  }
  const counts: Record<string, Counts> = {};
  if (hi < 0) return { counts, students: 0 };
  // Las columnas de áreas son las últimas de la cabecera: se alinean por la derecha.
  const first = head.findIndex(Boolean);
  const cols = head.slice(first);
  let students = 0;
  for (const l of lines.slice(hi + 1)) {
    const cells = split(l);
    if (cells.length < cols.length) continue;
    const vals = cells.slice(cells.length - cols.length);
    let n = 0;
    const row: [string, number][] = [];
    vals.forEach((v, i) => {
      const k = cols[i]; if (!k || !v) return;
      const num = Number(v.replace(',', '.'));
      const idx = Number.isFinite(num) && num >= 0 && num <= 10 ? calIndex(num) : CAL_TXT[norm(v)];
      if (idx !== undefined) { row.push([k, idx]); n++; }
    });
    if (n < 2) continue;
    students++;
    for (const [k, idx] of row) (counts[k] ??= empty())[idx]!++;
  }
  return { counts, students };
}

/** Apoyos del alumnado para la tabla de características. */
export const CARACT: { k: string; label: string; re: RegExp; of: (s: Student) => boolean }[] = [
  { k: 'acnee', label: 'ACNEE', re: /acnee/, of: (s) => !!s.apoyos?.acnee },
  { k: 'dea', label: 'DEA', re: /\bdea\b/, of: (s) => !!s.dea },
  { k: 'refLengua', label: 'Refuerzo de Lengua', re: /refuerzo.*lengua/, of: (s) => !!s.apoyos?.refLengua },
  { k: 'refMate', label: 'Refuerzo de Matemáticas', re: /refuerzo.*matematicas/, of: (s) => !!s.apoyos?.refMate },
  { k: 'comp', label: 'Compensatoria', re: /compensatoria/, of: (s) => !!s.apoyos?.comp || !!s.compensatoria?.length },
  { k: 'absent', label: 'Absentista', re: /absentis/, of: (s) => !!s.apoyos?.absentismo },
];
export function caractOf(doc: Doc, groupId: string): Record<string, number> {
  const st = studentsOfGroup(doc, groupId);
  return Object.fromEntries(CARACT.map((c) => [c.k, st.filter(c.of).length]));
}

// ---------- Rellenar el Word ----------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const T_RE = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:t\s*\/>/g;
export const cellText = (tc: string) => unesc([...tc.matchAll(T_RE)].map((m) => m[1] ?? '').join(''));

/** Pone `text` como único texto de la celda (con el formato que ya tuviera). */
export function setCellText(tc: string, text: string): string {
  if (/<w:t[\s>/]/.test(tc)) {
    let first = true;
    return tc.replace(T_RE, () => { const r = first ? `<w:t xml:space="preserve">${esc(text)}</w:t>` : '<w:t></w:t>'; first = false; return r; });
  }
  const pm = tc.match(/<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/);
  if (!pm) return tc;
  const p = pm[0];
  const rpr = p.match(/<w:pPr>[\s\S]*?<w:rPr>([\s\S]*?)<\/w:rPr>[\s\S]*?<\/w:pPr>/)?.[1]?.replace(/<w:(ins|del)\b[^>]*\/>/g, '') ?? '';
  const run = `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  const np = p.endsWith('/>') ? p.replace(/\/>$/, `>${run}</w:p>`) : p.replace(/<\/w:p>$/, `${run}</w:p>`);
  return tc.replace(p, np);
}
/** Añade texto al final de la celda (para «GRUPO:» → «GRUPO: 3.º»). */
export function appendCellText(tc: string, text: string): string {
  const all = [...tc.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)];
  const last = all[all.length - 1];
  if (!last) return setCellText(tc, text);
  const i = last.index! , rep = `<w:t xml:space="preserve">${last[1]}${esc(text)}</w:t>`;
  return tc.slice(0, i) + rep + tc.slice(i + last[0].length);
}

export interface ActaFill {
  group?: string; date?: string; students?: number;
  caract: Record<string, number>;
  areas: Record<string, Counts>;
}

/** Rellena document.xml. Devuelve el XML y qué ha rellenado. */
export function fillActaXml(xml: string, d: ActaFill): { xml: string; areas: string[]; caract: string[] } {
  const filledAreas: string[] = [], filledCaract: string[] = [];
  const out = xml.replace(/<w:tr[\s>][\s\S]*?<\/w:tr>/g, (tr) => {
    const found = [...tr.matchAll(/<w:tc>[\s\S]*?<\/w:tc>|<w:tc\s[^>]*>[\s\S]*?<\/w:tc>/g)];
    const cells = found.map((m) => m[0]);
    if (!cells.length) return tr;
    const next = [...cells];
    for (let i = 0; i < cells.length; i++) {
      const raw = cellText(cells[i]); const t = norm(raw);
      if (!t) continue;
      // Cabecera: «GRUPO:», «FECHA:», «Nº DE ALUMNOS:».
      const head = ([['grupo', d.group], ['fecha', d.date], ['n de alumnos', d.students != null ? String(d.students) : undefined], ['no de alumnos', d.students != null ? String(d.students) : undefined]] as [string, string | undefined][])
        .find(([k]) => t.replace(/[º°]/g, '') === k || t.replace(/[º°]/g, '').replace(/\s/g, '') === k.replace(/\s/g, ''));
      if (head && head[1] && /:\s*$/.test(raw.trim())) { next[i] = appendCellText(cells[i], ' ' + head[1]); continue; }
      // Características del alumnado: el número va en la celda de al lado.
      const c = t.startsWith('alumnado') ? CARACT.find((x) => x.re.test(t)) : undefined;
      if (c && i + 1 < cells.length && d.caract[c.k] !== undefined && /^\d*$/.test(cellText(cells[i + 1]).trim())) {
        next[i + 1] = setCellText(cells[i + 1], String(d.caract[c.k])); filledCaract.push(c.k); i++; continue;
      }
      // Resultados por área: las 5 o 6 celdas siguientes son IN, SU, BI, NT, SB (y SB-M).
      const k = areaKey(raw);
      const counts = k ? d.areas[k] : undefined;
      if (k && counts && cells.length - i - 1 >= 5) {
        const n = Math.min(6, cells.length - i - 1);
        for (let j = 0; j < n; j++) { const v = counts[j]; next[i + 1 + j] = setCellText(cells[i + 1 + j], v == null ? '' : String(v)); }
        filledAreas.push(k);
        i += n;
      }
    }
    // Se rehace la fila por posiciones (hay celdas vacías idénticas).
    let r = '', at = 0;
    found.forEach((m, i) => { r += tr.slice(at, m.index!) + next[i]; at = m.index! + m[0].length; });
    return r + tr.slice(at);
  });
  return { xml: out, areas: filledAreas, caract: filledCaract };
}

/** Rellena el Word (.docx) del centro. */
export function fillActaDocx(bytes: Uint8Array, d: ActaFill): { bytes: Uint8Array; areas: string[]; caract: string[] } {
  const files = unzipSync(bytes);
  const doc = files['word/document.xml'];
  if (!doc) throw new Error('No parece un documento de Word (.docx)');
  const r = fillActaXml(strFromU8(doc), d);
  files['word/document.xml'] = strToU8(r.xml);
  return { bytes: zipSync(files, { level: 6 }), areas: r.areas, caract: r.caract };
}
