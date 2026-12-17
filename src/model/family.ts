// Datos de familia de los alumnos: pegar en bloque una tabla (de Excel, de Google Sheets o
// la que devuelve Claude a partir de una foto) y repartirla en la ficha de cada alumno.
import { matchStudent } from './pasteGrades';
import { transact } from './store';
import type { Contact, Student } from './types';

export const FAMILY_COLUMNS = [
  'Alumno', 'Contacto', 'Parentesco', 'Teléfono', 'Teléfono 2', 'Correo', 'Puede recoger',
  'Alergias y salud', 'Situación familiar', 'Fecha de nacimiento', 'Observaciones',
] as const;
type Col = 'student' | 'name' | 'relation' | 'phone' | 'phone2' | 'email' | 'pickup' | 'health' | 'family' | 'birth' | 'notes';

const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Qué columna es cada cabecera (admite varias formas de llamarla). */
function colOf(h: string): Col | undefined {
  const x = norm(h);
  if (!x) return undefined;
  if (/^(alumno|alumna|nombre del alumno|nino|nina|estudiante)/.test(x)) return 'student';
  if (/(telefono|movil|tlf|tel)\s*2|otro telefono|segundo telefono/.test(x)) return 'phone2';
  if (/telefono|movil|tlf|^tel/.test(x)) return 'phone';
  if (/correo|e ?mail/.test(x)) return 'email';
  if (/parentesco|relacion/.test(x)) return 'relation';
  if (/recoge|recoger|autorizad/.test(x)) return 'pickup';
  if (/alergi|salud|medic|intoleran/.test(x)) return 'health';
  if (/situacion|vive|^familia$/.test(x)) return 'family';
  if (/nacimiento|fecha nac|nacio/.test(x)) return 'birth';
  if (/observ|notas?$|comentario/.test(x)) return 'notes';
  if (/contacto|familiar|padre|madre|tutor|nombre/.test(x)) return 'name';
  return undefined;
}

const yes = (v: string) => /^(si|s|x|✓|✔|yes|1|true|autorizad[oa])$/i.test(norm(v) || v.trim());

/** Fecha «12/03/2019», «12-3-19» o «2019-03-12» → AAAA-MM-DD. */
export function parseBirth(v: string): string | undefined {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) return undefined;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/** Parte una línea en celdas: tabuladores (Excel), «|» (tabla de Claude), «;» o comas. */
function cells(line: string, sep: string): string[] {
  let l = line.trim();
  if (sep === '|') l = l.replace(/^\|/, '').replace(/\|$/, '');
  return l.split(sep).map((c) => c.trim());
}

export interface FamilyRow {
  name: string;            // el alumno tal como venía
  studentId?: string;
  contacts: Contact[];
  health?: string;
  family?: string;
  birthDate?: string;
  notes?: string;
}

/**
 * Lee la tabla pegada. La primera fila debe ser la cabecera. Puede haber varias filas por
 * alumno (una por persona de contacto); si el alumno va vacío, la fila es del alumno de arriba.
 */
export function parseFamilyTable(text: string, students: Student[]): { rows: FamilyRow[]; error?: string } {
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() && !/^\s*\|?\s*:?-{2,}/.test(l));
  if (!lines.length) return { rows: [], error: 'No hay nada pegado.' };
  const head = lines[0];
  const sep = head.includes('\t') ? '\t' : head.includes('|') ? '|' : head.includes(';') ? ';' : ',';
  const cols = cells(head, sep).map(colOf);
  if (!cols.includes('student')) return { rows: [], error: 'No encuentro la columna «Alumno» en la primera fila. Copia también la fila de los títulos.' };
  const rows: FamilyRow[] = [];
  let cur: FamilyRow | undefined;
  for (const line of lines.slice(1)) {
    const c = cells(line, sep);
    const get = (k: Col) => { const i = cols.indexOf(k); const v = i >= 0 ? (c[i] ?? '').trim() : ''; return /^[?¿-]+$/.test(v) ? '' : v; };
    const st = get('student');
    if (st) {
      const byName = rows.find((r) => norm(r.name) === norm(st));
      cur = byName ?? { name: st, studentId: matchStudent(st, students)?.id, contacts: [] };
      if (!byName) rows.push(cur);
    }
    if (!cur) continue;
    const contact: Contact = {
      name: get('name'), ...(get('relation') ? { relation: get('relation') } : {}),
      ...(get('phone') ? { phone: get('phone') } : {}), ...(get('phone2') ? { phone2: get('phone2') } : {}),
      ...(get('email') ? { email: get('email') } : {}), ...(get('pickup') && yes(get('pickup')) ? { canPickUp: true } : {}),
    };
    if (contact.name || contact.phone || contact.email) {
      if (!contact.name) contact.name = contact.relation ?? 'Contacto';
      cur.contacts.push(contact);
    }
    const add = (k: 'health' | 'family' | 'notes', v: string) => {
      if (v && !(cur![k] ?? '').includes(v)) cur![k] = cur![k] ? `${cur![k]}. ${v}` : v;
    };
    add('health', get('health')); add('family', get('family')); add('notes', get('notes'));
    const b = parseBirth(get('birth'));
    if (b) cur.birthDate = b;
  }
  return { rows };
}

const sameContact = (a: Contact, b: Contact) => norm(a.name) === norm(b.name) && norm(a.relation ?? '') === norm(b.relation ?? '');

/**
 * Guarda los datos en la ficha de cada alumno (un solo paso de deshacer).
 * Los contactos con el mismo nombre y parentesco se actualizan; los nuevos se añaden.
 * Salud y situación familiar se sustituyen solo si vienen en la tabla.
 */
export function applyFamily(rows: FamilyRow[], students: Record<string, Student>): number {
  const ok = rows.filter((r) => r.studentId && students[r.studentId]);
  if (!ok.length) return 0;
  transact(`Datos de familia de ${ok.length} alumno${ok.length > 1 ? 's' : ''}`, (tx) => {
    for (const r of ok) {
      const s = tx.get('students', r.studentId!) as Student;
      const contacts = [...(s.contacts ?? [])];
      for (const c of r.contacts) {
        const i = contacts.findIndex((x) => sameContact(x, c));
        if (i >= 0) contacts[i] = { ...contacts[i], ...c }; else contacts.push(c);
      }
      tx.patch('students', s.id, {
        ...(contacts.length ? { contacts } : {}),
        ...(r.health ? { health: r.health } : {}), ...(r.family ? { family: r.family } : {}),
        ...(r.birthDate ? { birthDate: r.birthDate } : {}),
        ...(r.notes ? { notes: s.notes && !s.notes.includes(r.notes) ? `${s.notes}. ${r.notes}` : r.notes } : {}),
      });
    }
  });
  return ok.length;
}

/** Petición para Claude: sacar de una foto o un documento la tabla que entiende la app. */
export function familyPrompt(groupName: string, students: Student[]): string {
  return [
    `Soy maestro de Primaria. Te adjunto una foto (o documento) con los datos de familia de mi grupo ${groupName}.`,
    'Sácame SOLO una tabla en Markdown con exactamente estas columnas, en este orden:',
    `| ${FAMILY_COLUMNS.join(' | ')} |`,
    'Reglas:',
    '- Una fila por cada persona de contacto (madre, padre, abuela…). Si un alumno tiene varias, repite su nombre en cada fila.',
    '- «Puede recoger»: «sí» si esa persona está autorizada a recogerle; si no, vacío.',
    '- Alergias, situación familiar y fecha de nacimiento basta con ponerlas en una de las filas del alumno.',
    '- Si un dato no aparece o no se lee bien, déjalo vacío o pon «?». No inventes nada.',
    '- Sin texto antes ni después de la tabla.',
    students.length ? `Alumnos de la clase (para escribir bien los nombres): ${students.map((s) => `${s.firstName} ${s.lastName}`).join('; ')}.` : '',
  ].filter(Boolean).join('\n');
}
