import { familyHistory } from './familyLog';
import { centroLines, firmaLine, profileOf } from './profile';
import { live } from './grading';
import { addDays, isDayOff, notebookAt, periodsOf, sessionAt, weekday } from './planner';
import { prepareTutoria } from './tutoriaPrep';
import type { Doc } from './types';

/**
 * Documentos de un alumno que se pueden pedir en cualquier momento (desde «🖨 Imprimir», desde el chat o,
 * más adelante, desde un correo): informe de absentismo, lo que pasó un día concreto y seguimiento.
 * Devuelven texto que el maestro revisa y cambia antes de imprimir.
 */

export type StudentDocKind = 'absentismo' | 'dia' | 'seguimiento' | 'libre';
export const STUDENT_DOCS: { kind: StudentDocKind; icon: string; name: string; range: boolean }[] = [
  { kind: 'libre', icon: '📝', name: 'Lo que te pidan (documento libre)', range: true },
  { kind: 'absentismo', icon: '📅', name: 'Informe de absentismo', range: true },
  { kind: 'dia', icon: '📆', name: 'Lo que pasó un día', range: false },
  { kind: 'seguimiento', icon: '📈', name: 'Informe de seguimiento del alumno', range: true },
];

const dmy = (d: string) => d.split('-').reverse().join('/');
const dmyShort = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
const pct = (a: number, b: number) => (b ? `${(Math.round((a / b) * 1000) / 10).toString().replace('.', ',')} %` : '—');
const KIND: Record<string, string> = { positivo: '👍 Positivo', negativo: '👎 Negativo', familia: '👪 Familia', nota: '📝 Nota', fuerte: '💪 Punto fuerte', mejora: '🎯 A mejorar' };
const STATUS: Record<string, string> = { P: 'Presente', F: 'Falta sin justificar', FJ: 'Falta justificada', R: 'Retraso' };

function head(doc: Doc, studentId: string) {
  const s = doc.students[studentId];
  return { s, name: s ? `${s.firstName} ${s.lastName}` : '', group: s ? doc.groups[s.groupId]?.name ?? '' : '' };
}

export function schoolDays(doc: Doc, from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (weekday(d) <= 5 && !isDayOff(doc, d)) out.push(d);
  return out;
}

function attendanceOf(doc: Doc, studentId: string, from: string, to: string) {
  const a = live(doc.attendance).filter((x) => x.studentId === studentId && x.date >= from && x.date <= to).sort((x, y) => x.date.localeCompare(y.date));
  const by = (st: string) => a.filter((x) => x.status === st);
  return { F: by('F'), FJ: by('FJ'), R: by('R'), listed: new Set(a.map((x) => x.date)).size };
}

const datesList = (xs: { date: string; comment?: string }[]) => xs.map((x) => `${dmyShort(x.date)}${x.comment ? ` (${x.comment})` : ''}`).join(', ');

export function absentismoText(doc: Doc, studentId: string, from: string, to: string): string {
  const { name, group } = head(doc, studentId);
  const days = schoolDays(doc, from, to).length;
  const a = attendanceOf(doc, studentId, from, to);
  const fam = familyHistory(doc, studentId, to).filter((e) => e.date >= from && e.date <= to && e.status !== 'programada').reverse();
  return [
    'INFORME DE ABSENTISMO ESCOLAR', '',
    `Alumno/a: ${name}`, `Grupo: ${group}`, ...centroLines(doc), `Periodo: del ${dmy(from)} al ${dmy(to)}`, '',
    `Días lectivos en el periodo: ${days}${a.listed < days ? ` (con lista pasada: ${a.listed})` : ''}`,
    `Faltas sin justificar: ${a.F.length}${a.F.length ? ` — ${datesList(a.F)}` : ''}`,
    `Faltas justificadas: ${a.FJ.length}${a.FJ.length ? ` — ${datesList(a.FJ)}` : ''}`,
    `Retrasos: ${a.R.length}${a.R.length ? ` — ${datesList(a.R)}` : ''}`,
    `Porcentaje de ausencia: ${pct(a.F.length + a.FJ.length, days)} (sin justificar: ${pct(a.F.length, days)})`, '',
    'Actuaciones con la familia:',
    ...(fam.length ? fam.map((e) => `• ${dmy(e.date)} · ${e.via}${e.with ? ` con ${e.with}` : ''}${e.noShow ? ' — no acudió' : ''}${e.summary ? `: ${e.summary.replace(/\s+/g, ' ').slice(0, 200)}` : ''}`) : ['• No hay contactos apuntados en este periodo.']),
    '', 'Observaciones:', '…', '', `Fecha: ${dmy(to)}`, '', firmaLine(doc),
  ].join('\n');
}

export function dayText(doc: Doc, studentId: string, date: string): string {
  const { s, name, group } = head(doc, studentId);
  const att = live(doc.attendance).find((x) => x.studentId === studentId && x.date === date);
  const periods = periodsOf(doc).filter((p) => !p.label);
  const classes = periods.map((p) => {
    const nb = notebookAt(doc, date, p.id);
    if (!nb || doc.notebooks[nb]?.groupId !== s?.groupId) return '';
    const ses = sessionAt(doc, date, p.id);
    const what = [ses?.title, ses?.diary || ses?.plan].filter(Boolean).join(' — ');
    return `• ${p.start}–${p.end} · ${doc.notebooks[nb].subject}${what ? `: ${what.replace(/\s+/g, ' ')}` : ''}`;
  }).filter(Boolean);
  const notes = live(doc.annotations).filter((a) => a.studentId === studentId && a.date === date)
    .map((a) => `• ${KIND[a.kind] ?? a.kind}${a.notebookId ? ` (${doc.notebooks[a.notebookId]?.subject})` : ''}: ${a.text}`);
  const sanc = live(doc.sanctions ?? {}).filter((x) => x.studentId === studentId && x.date === date).map((x) => `• ${x.what}${x.reason ? ` — ${x.reason}` : ''}`);
  const fam = familyHistory(doc, studentId, date).filter((e) => e.date === date).map((e) => `• ${e.via}${e.with ? ` con ${e.with}` : ''}${e.noShow ? ' — no acudió' : ''}${e.summary ? `: ${e.summary.replace(/\s+/g, ' ')}` : ''}`);
  const cols = live(doc.nodes).filter((n) => n.kind === 'column' && n.date === date);
  const grades = cols.map((c) => {
    const g = doc.grades[`${c.id}|${studentId}`] ?? live(doc.grades).find((x) => x.columnId === c.id && x.studentId === studentId);
    if (!g || g._del || (g.value == null && !g.comment)) return '';
    const nb = doc.notebooks[doc.terms[c.termId]?.notebookId]?.subject;
    return `• ${nb ? `${nb} · ` : ''}${c.name}: ${g.value ?? ''}${typeof g.value === 'number' && c.max ? ` / ${c.max}` : ''}${g.comment ? ` (${g.comment})` : ''}`;
  }).filter(Boolean);
  const events = live(doc.events).filter((e) => e.date <= date && (e.end ?? e.date) >= date && !e.title.startsWith('✅')
    && (e.studentId === studentId || e.groupId === s?.groupId || (e.notebookId && doc.notebooks[e.notebookId]?.groupId === s?.groupId)))
    .map((e) => `• ${e.start ? `${e.start} · ` : ''}${e.title}`);
  const sec = (t: string, xs: string[], none: string) => [t, ...(xs.length ? xs : [`• ${none}`]), ''];
  const wd = new Date(date + 'T12:00:00Z').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return [
    `INFORME DEL DÍA ${wd.toUpperCase()}`, '', `Alumno/a: ${name}`, `Grupo: ${group}`, ...centroLines(doc), '',
    `Asistencia: ${att ? STATUS[att.status] : 'sin lista pasada ese día'}${att?.comment ? ` (${att.comment})` : ''}`, '',
    ...sec('Clases de ese día (lo que se hizo):', classes, 'No hay clases de este grupo en el horario ese día.'),
    ...sec('Lo que se apuntó del alumno:', [...notes, ...grades], 'No hay nada apuntado ese día.'),
    ...(sanc.length ? sec('Castigos o medidas:', sanc, '') : []),
    ...(fam.length ? sec('Contacto con la familia:', fam, '') : []),
    ...(events.length ? sec('En el calendario:', events, '') : []),
    'Lo que pasó (descríbelo aquí):', '…', '', `Fecha: ${dmy(date)}`, '', firmaLine(doc),
  ].join('\n');
}

export function seguimientoText(doc: Doc, studentId: string, from: string, to: string): string {
  const { name, group } = head(doc, studentId);
  const p = prepareTutoria(doc, studentId, to);
  const a = attendanceOf(doc, studentId, from, to);
  const days = schoolDays(doc, from, to).length;
  const anns = live(doc.annotations).filter((x) => x.studentId === studentId && x.date >= from && x.date <= to);
  const count = (k: string) => anns.filter((x) => x.kind === k).length;
  const sec = (t: string, xs: string[]) => (xs.length ? [t, ...xs.map((x) => `• ${x}`), ''] : []);
  return [
    'INFORME DE SEGUIMIENTO', '', `Alumno/a: ${name}`, `Grupo: ${group}`, ...centroLines(doc), `Periodo: del ${dmy(from)} al ${dmy(to)}`, '',
    ...sec('Cómo va en cada área:', p.subjects.map((x) => `${x.subject}: ${x.how}${x.comp ? ' (compensatoria)' : ''}`)),
    ...sec('Puntos fuertes:', p.good),
    ...sec('Lo que hay que trabajar:', p.work),
    ...sec('Lo que se repite:', p.repeated ?? []),
    'Asistencia y conducta:',
    `• ${days} días lectivos · faltas sin justificar: ${a.F.length} · justificadas: ${a.FJ.length} · retrasos: ${a.R.length}`,
    `• Anotaciones positivas: ${count('positivo')} · negativas: ${count('negativo')}`, '',
    'Observaciones:', '…', '', `Fecha: ${dmy(to)}`, '', firmaLine(doc),
  ].join('\n');
}

/**
 * Todo lo apuntado de un alumno entre dos fechas, por apartados. Son también los huecos de las plantillas propias:
 * {nombre} {apellidos} {alumno} {grupo} {desde} {hasta} {hoy} {dias_lectivos} {faltas} {faltas_justificadas} {retrasos}
 * {porcentaje_ausencia} {anotaciones} {positivas} {negativas} {notas} {castigos} {familia} {areas} {fuertes} {trabajar} {se_repite}
 * {centro} {maestro}
 */
export function studentData(doc: Doc, studentId: string, from: string, to: string, today = to): Record<string, string> {
  const { s, name, group } = head(doc, studentId);
  const a = attendanceOf(doc, studentId, from, to);
  const days = schoolDays(doc, from, to).length;
  const anns = live(doc.annotations).filter((x) => x.studentId === studentId && x.date >= from && x.date <= to).sort((x, y) => x.date.localeCompare(y.date));
  const line = (x: typeof anns[number]) => `• ${dmyShort(x.date)} · ${KIND[x.kind] ?? x.kind}${x.notebookId ? ` (${doc.notebooks[x.notebookId]?.subject})` : ''}: ${x.text}`;
  const list = (xs: string[]) => (xs.length ? xs.join('\n') : '• Nada apuntado.');
  const cols = live(doc.nodes).filter((n) => n.kind === 'column' && n.date && n.date >= from && n.date <= to).sort((x, y) => (x.date ?? '').localeCompare(y.date ?? ''));
  const grades = cols.map((c) => {
    const g = doc.grades[`${c.id}|${studentId}`];
    if (!g || g._del || (g.value == null && !g.comment)) return '';
    const nb = doc.notebooks[doc.terms[c.termId]?.notebookId]?.subject;
    return `• ${dmyShort(c.date!)} · ${nb ? `${nb} · ` : ''}${c.name}: ${g.value ?? ''}${typeof g.value === 'number' && c.max ? ` / ${c.max}` : ''}${g.comment ? ` (${g.comment})` : ''}`;
  }).filter(Boolean);
  const sanc = live(doc.sanctions ?? {}).filter((x) => x.studentId === studentId && x.date >= from && x.date <= to).sort((x, y) => x.date.localeCompare(y.date))
    .map((x) => `• ${dmyShort(x.date)} · ${x.what}${x.reason ? ` — ${x.reason}` : ''}`);
  const fam = familyHistory(doc, studentId, today).filter((e) => e.date >= from && e.date <= to && e.status !== 'programada').reverse()
    .map((e) => `• ${dmyShort(e.date)} · ${e.via}${e.with ? ` con ${e.with}` : ''}${e.noShow ? ' — no acudió' : ''}${e.summary ? `: ${e.summary.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`);
  const p = s ? prepareTutoria(doc, studentId, to) : null;
  return {
    centro: profileOf(doc).school ?? '', maestro: profileOf(doc).name ?? '',
    nombre: s?.firstName ?? '', apellidos: s?.lastName ?? '', alumno: name, grupo: group, desde: dmy(from), hasta: dmy(to), hoy: dmy(today),
    dias_lectivos: String(days),
    faltas: `${a.F.length}${a.F.length ? ` (${datesList(a.F)})` : ''}`,
    faltas_justificadas: `${a.FJ.length}${a.FJ.length ? ` (${datesList(a.FJ)})` : ''}`,
    retrasos: `${a.R.length}${a.R.length ? ` (${datesList(a.R)})` : ''}`,
    porcentaje_ausencia: pct(a.F.length + a.FJ.length, days),
    anotaciones: list(anns.map(line)),
    positivas: list(anns.filter((x) => x.kind === 'positivo' || x.kind === 'fuerte').map(line)),
    negativas: list(anns.filter((x) => x.kind === 'negativo' || x.kind === 'mejora').map(line)),
    notas: list(grades), castigos: list(sanc), familia: list(fam),
    areas: list((p?.subjects ?? []).map((x) => `• ${x.subject}: ${x.how}`)),
    fuertes: list((p?.good ?? []).map((x) => `• ${x}`)), trabajar: list((p?.work ?? []).map((x) => `• ${x}`)),
    se_repite: list((p?.repeated ?? []).map((x) => `• ${x}`)),
  };
}

export const MARKERS_DOC = ['nombre', 'apellidos', 'alumno', 'grupo', 'desde', 'hasta', 'hoy', 'dias_lectivos', 'faltas', 'faltas_justificadas', 'retrasos',
  'porcentaje_ausencia', 'anotaciones', 'positivas', 'negativas', 'notas', 'castigos', 'familia', 'areas', 'fuertes', 'trabajar', 'se_repite', 'centro', 'maestro'];

/** Rellena una plantilla propia con los datos del alumno. */
export function fillDocTemplate(tpl: string, data: Record<string, string>) {
  return tpl.replace(/\{([a-z_]+)\}/g, (m, k) => (k in data ? data[k] : m));
}

/**
 * Convierte un documento ya hecho en plantilla: el nombre, el grupo y las fechas de ese alumno pasan a ser huecos,
 * para que la próxima vez salga con los del alumno que toque.
 */
export function toTemplate(text: string, data: Record<string, string>) {
  let t = text;
  for (const k of ['alumno', 'apellidos', 'grupo', 'desde', 'hasta', 'hoy', 'nombre'] as const) {
    const v = data[k];
    if (v && v.length >= 3) t = t.split(v).join(`{${k}}`);
  }
  return t;
}

function libreText(doc: Doc, studentId: string, from: string, to: string, title: string): string {
  const d = studentData(doc, studentId, from, to);
  return [
    (title || 'INFORME').toUpperCase(), '', `Alumno/a: ${d.alumno}`, `Grupo: ${d.grupo}`, ...centroLines(doc), `Periodo: del ${d.desde} al ${d.hasta}`, '',
    '(Borrador con todo lo apuntado en la app en esas fechas: deja lo que te pidan y borra el resto.)', '',
    `Asistencia: ${d.dias_lectivos} días lectivos · faltas sin justificar: ${d.faltas} · justificadas: ${d.faltas_justificadas} · retrasos: ${d.retrasos} · ausencia: ${d.porcentaje_ausencia}`, '',
    'Cómo va en cada área:', d.areas, '', 'Anotaciones:', d.anotaciones, '', 'Notas puestas en esas fechas:', d.notas, '',
    'Castigos o medidas:', d.castigos, '', 'Contactos con la familia:', d.familia, '', 'Lo que se repite:', d.se_repite, '',
    'Observaciones:', '…', '', `Fecha: ${d.hoy}`, '', firmaLine(doc),
  ].join('\n');
}

export function studentDocText(doc: Doc, kind: StudentDocKind, studentId: string, from: string, to: string, title = ''): string {
  if (kind === 'libre') return libreText(doc, studentId, from, to, title);
  return kind === 'absentismo' ? absentismoText(doc, studentId, from, to) : kind === 'dia' ? dayText(doc, studentId, from) : seguimientoText(doc, studentId, from, to);
}
