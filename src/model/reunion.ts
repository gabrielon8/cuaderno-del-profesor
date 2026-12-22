import { live } from './grading';
import { familyHistory } from './familyLog';
import { prepareTutoria } from './tutoriaPrep';
import type { CalEvent, Doc, Student } from './types';

/**
 * Reuniones para hablar de alumnos concretos (orientación, fundaciones, servicios sociales, otro profesor…):
 * la app reconoce de quién se habla por el evento y deja un borrador de lo que se puede contar.
 * Las reuniones generales (claustro, ciclo, juntas) no llevan borrador.
 */

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
const words = (s: string) => norm(s).split(' ').filter((w) => w && !PARTICLES.has(w));

/** Alumnos de los que trata un evento: el que tenga puesto y los nombrados en el título o la nota. */
export function meetingStudents(doc: Doc, e: CalEvent): Student[] {
  if (e.personal || e.id.startsWith('ev_dg_') || !['reunion', 'otro'].includes(e.kind)) return [];
  if (/^[✅📋]/u.test(e.title) || /\bjunta\b|sesi[oó]n de evaluaci[oó]n/i.test(e.title)) return [];
  const all = live(doc.students);
  const title = ` ${words(e.title).join(' ')} `;
  const text = ` ${words(`${e.title} . ${e.notes ?? ''}`).join(' ')} `;
  const has = (hay: string, needle: string) => hay.includes(` ${needle} `);
  const firstNames = new Map<string, number>();
  for (const s of all) { const f = words(s.firstName)[0]; if (f) firstNames.set(f, (firstNames.get(f) ?? 0) + 1); }
  return all.filter((s) => {
    if (s.id === e.studentId) return true;
    const first = words(s.firstName), last = words(s.lastName);
    if (!first.length) return false;
    // Nombre y primer apellido (o nombre completo y primer apellido) en cualquier parte.
    if (last.length && (has(text, `${first[0]} ${last[0]}`) || has(text, `${first.join(' ')} ${last[0]}`))) return true;
    // Solo el nombre: únicamente en el título y si no hay otro alumno que se llame igual.
    return first[0].length >= 3 && firstNames.get(first[0]) === 1 && has(title, first[0]);
  }).sort((a, b) => a.lastName.localeCompare(b.lastName, 'es'));
}

const dmy = (d: string) => d.split('-').reverse().join('/');

/** El borrador: qué se puede contar de cada alumno, con lo que hay apuntado. */
export function meetingText(doc: Doc, e: CalEvent, today: string): string {
  const out: string[] = [`${e.title}`, `${dmy(e.date)}${e.start ? ` a las ${e.start}` : ''}${e.place ? ` · ${e.place}` : ''}`, ''];
  const sec = (t: string, xs: string[]) => { if (xs.length) out.push(t, ...xs.map((x) => `• ${x}`), ''); };
  for (const s of meetingStudents(doc, e)) {
    const p = prepareTutoria(doc, s.id, today);
    out.push(`——— ${p.name}${doc.groups[s.groupId] ? ` (${doc.groups[s.groupId].name})` : ''} ———`, '');
    const a = s.apoyos ?? {};
    const supports = [a.acnee && 'ACNEE', (a.comp || s.compensatoria?.length) && 'va a compensatoria', a.refLengua && 'refuerzo de Lengua', a.refMate && 'refuerzo de Matemáticas',
      a.absentismo && 'protocolo de absentismo'].filter(Boolean) as string[];
    sec('Apoyos:', supports.length ? [supports.join(', ')] : []);
    sec('Para empezar, lo que va bien:', p.good.length ? p.good : ['(sin puntos fuertes apuntados: piensa uno)']);
    sec('Cómo va en cada área:', p.subjects.map((x) => `${x.subject}: ${x.how}`));
    sec('Lo que le cuesta:', [...p.repeated, ...p.work]);
    sec('Actitud y asistencia:', [p.behaviour, p.attendance].filter(Boolean) as string[]);
    sec('Material y entregas pendientes:', p.pending);
    const fam = familyHistory(doc, s.id, today).filter((h) => h.date <= today && h.summary?.trim()).slice(0, 3)
      .map((h) => `${dmy(h.date)} · ${h.via}: ${h.summary!.replace(/\s+/g, ' ').trim().slice(0, 200)}`);
    sec('Últimos contactos con la familia:', fam);
    sec('Otras notas:', p.other);
    sec('Solo para ti (no leer tal cual):', p.private);
  }
  sec('Para preguntar o proponer:', ['¿Qué veis vosotros fuera del aula?', '¿Cómo podemos coordinarnos y cada cuánto?', 'Acordar uno o dos objetivos y cuándo revisarlos.']);
  out.push('Acuerdos:', '', '');
  return out.join('\n');
}
