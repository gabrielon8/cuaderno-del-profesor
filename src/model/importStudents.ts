import Papa from 'papaparse';

export interface ParsedStudent { firstName: string; lastName: string }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/**
 * Convierte filas de una hoja en alumnos. Acepta:
 *  - columnas «Nombre» y «Apellidos» (en cualquier orden, con o sin tildes),
 *  - una sola columna «Apellidos, Nombre» o «Nombre Apellidos».
 */
export function rowsToStudents(rows: string[][]): ParsedStudent[] {
  const clean = rows.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return [];
  const head = clean[0].map(norm);
  let iName = head.findIndex((h) => h === 'nombre' || h === 'name' || h === 'first name');
  let iLast = head.findIndex((h) => h.startsWith('apellido') || h === 'last name' || h === 'surname');
  const hasHeader = iName >= 0 || iLast >= 0 || head.some((h) => h.includes('alumno'));
  const body = hasHeader ? clean.slice(1) : clean;
  if (iName >= 0 && iLast >= 0) {
    return body.map((r) => ({ firstName: r[iName] ?? '', lastName: r[iLast] ?? '' })).filter((s) => s.firstName || s.lastName);
  }
  const col = iName >= 0 ? iName : Math.max(0, head.findIndex((h) => h.includes('alumno')));
  return body.map((r) => splitFull(r[col] ?? '')).filter((s) => s.firstName || s.lastName);
}

export function splitFull(full: string): ParsedStudent {
  const s = full.trim().replace(/\s+/g, ' ');
  if (s.includes(',')) {
    const [last, first] = s.split(',', 2).map((x) => x.trim());
    return { firstName: first, lastName: last };
  }
  const parts = s.split(' ');
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
}

export async function parseStudentFile(file: File): Promise<ParsedStudent[]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    const rows = await readSheet(file);
    return rowsToStudents(rows.map((r) => r.map((c) => (c == null ? '' : String(c)))));
  }
  const text = await file.text();
  const res = Papa.parse<string[]>(text, { skipEmptyLines: true });
  return rowsToStudents(res.data);
}
