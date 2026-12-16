// Pegar una columna de notas copiada de Excel, Google Sheets, Additio o una lista.
import { gradeId, NP, parseGradeInput } from './grading';
import { transact } from './store';
import type { Student } from './types';

export interface PastedRow {
  line: string;
  name?: string;
  studentId?: string;
  value?: number | typeof NP | string | null;
  error?: string;
}

const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-zñ0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (x: string) => new Set(norm(x).split(' ').filter(Boolean));

/** Busca el alumno por nombre: igual exacto, o todas las palabras del texto en su nombre completo. */
export function matchStudent(name: string, list: Student[]): Student | undefined {
  const n = norm(name.replace(',', ' '));
  if (!n) return undefined;
  const exact = list.find((s) => norm(`${s.firstName} ${s.lastName}`) === n || norm(`${s.lastName} ${s.firstName}`) === n);
  if (exact) return exact;
  const t = tokens(n);
  const hits = list.filter((s) => { const all = tokens(`${s.firstName} ${s.lastName}`); return [...t].every((w) => all.has(w)); });
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * Interpreta el texto pegado. Cada línea puede ser:
 *  - solo la nota («7,5», «6/8», «NP»): se asigna por orden a `list`;
 *  - nombre y nota separados por tabulador o «;» (lo que sale al copiar dos columnas de Excel),
 *    o con la nota al final («Lucía Alonso 7,5»): se busca al alumno por su nombre.
 * Las líneas vacías al final se ignoran; en medio cuentan como celda vacía si van por orden.
 */
export function parsePasted(text: string, list: Student[], opts: { max: number; type: 'number' | 'text' }): PastedRow[] {
  const lines = text.replace(/\r/g, '').split('\n');
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const parseVal = (raw: string): Pick<PastedRow, 'value' | 'error'> => {
    if (opts.type === 'text') return { value: raw.trim() || null };
    const r = parseGradeInput(raw, opts.max);
    return 'error' in r ? { error: r.error } : { value: r.value };
  };
  const split = (l: string): [string, string] | null => {
    const sep = l.includes('\t') ? '\t' : l.includes(';') ? ';' : null;
    if (sep) {
      const parts = l.split(sep).map((x) => x.trim());
      const val = parts.pop() ?? '';
      const name = parts.filter(Boolean).join(' ');
      return name ? [name, val] : null;
    }
    if (opts.type === 'text') return null;
    const m = /^(.*\D)\s+(\S+)$/.exec(l.trim());
    if (m && !('error' in parseGradeInput(m[2], opts.max))) return [m[1].trim(), m[2]];
    return null;
  };
  const named = lines.some((l) => l.trim() && split(l));
  if (!named) {
    return lines.map((line, i) => {
      const s = list[i];
      if (!s) return { line, error: 'Sobra: hay más notas que alumnos.' };
      return { line, studentId: s.id, name: `${s.lastName}, ${s.firstName}`, ...parseVal(line) };
    });
  }
  const used = new Set<string>();
  return lines.filter((l) => l.trim()).map((line) => {
    const sp = split(line);
    if (!sp) return { line, error: 'No encuentro el nombre y la nota en esta línea.' };
    const [name, raw] = sp;
    // Cabecera tipo «Alumno <tab> Nota»: se salta.
    if (/^(alumn[oa]s?|nombre|apellidos)/i.test(name) && 'error' in parseVal(raw)) return { line, name, value: undefined };
    const s = matchStudent(name, list);
    if (!s) return { line, name, ...parseVal(raw), error: `No encuentro a «${name}» en el grupo.` };
    if (used.has(s.id)) return { line, name, error: `«${name}» aparece dos veces.` };
    used.add(s.id);
    return { line, name: `${s.lastName}, ${s.firstName}`, studentId: s.id, ...parseVal(raw) };
  });
}

/** Aplica las filas válidas. Con `overwrite` falso, no toca las celdas que ya tienen nota. Devuelve cuántas cambió. */
export function applyPasted(columnId: string, rows: PastedRow[], overwrite: boolean): number {
  let n = 0;
  transact('Pegar notas', (tx) => {
    for (const r of rows) {
      if (!r.studentId || r.error || r.value === undefined) continue;
      const id = gradeId(columnId, r.studentId);
      const cur = tx.get('grades', id);
      const has = cur && cur.value !== null && cur.value !== '';
      if (has && !overwrite) continue;
      if (r.value === null) { if (cur && !cur.comment) { tx.remove('grades', id); n++; } continue; }
      tx.put('grades', { id, columnId, studentId: r.studentId, value: r.value, ...(cur?.comment ? { comment: cur.comment } : {}) });
      n++;
    }
  });
  return n;
}
