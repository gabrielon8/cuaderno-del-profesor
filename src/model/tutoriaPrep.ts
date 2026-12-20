import { todayISO } from './familyLog';
import { familyHistory } from './familyLog';
import { live, termValue } from './grading';
import { listsOf, columnsOf, itemSummary } from './checklists';
import { studentFile } from './student';
import { clusterItems, itemsOf } from './informe';
import { gameSummary, topicText } from './game';
import type { Doc } from './types';

/**
 * Guion para una tutoría con la familia: lo importante del alumno, en palabras y sin notas numéricas.
 * Sale de lo que hay apuntado: puntos fuertes y a mejorar, anotaciones, comentarios de las notas,
 * observaciones de la junta, asistencia, acuerdos de la última tutoría y lo que falta por entregar.
 */
export interface TutoriaPrep {
  name: string;
  good: string[];          // lo que va bien
  work: string[];          // lo que hay que trabajar
  repeated: string[];      // fallos que se repiten (2 veces o más), para el informe
  subjects: { subject: string; how: string; comp?: boolean }[]; // cómo va en cada área, en palabras
  attendance?: string;
  behaviour?: string;
  pending: string[];       // listas de control sin entregar o devolver
  lastAgreements?: { date: string; text: string };
  questions: string[];     // preguntas o propuestas para la familia
  private: string[];       // solo para el maestro (salud, situación, otros profesores)
  other: string[];         // más datos de la ficha y observaciones
}

const dmy = (d: string) => d.split('-').reverse().join('/');

/** Cómo va en una asignatura, sin decir la nota. */
export function howItGoes(v: number | null): string | null {
  if (v === null) return null;
  if (v >= 8.5) return 'va muy bien';
  if (v >= 7) return 'va bien';
  if (v >= 5.5) return 'va aprobando, puede dar más';
  if (v >= 5) return 'aprueba muy justo';
  return 'le está costando';
}

export function prepareTutoria(doc: Doc, studentId: string, today = todayISO()): TutoriaPrep {
  const s = doc.students[studentId];
  const f = studentFile(doc, studentId);
  const since = (() => { const d = new Date(today); d.setMonth(d.getMonth() - 4); return d.toISOString().slice(0, 10); })();
  const recent = f.annotations.filter((a) => a.date >= since);
  const sub = (id?: string) => (id ? doc.notebooks[id]?.subject : undefined);
  const tag = (t: string, nb?: string) => (sub(nb) ? `${t} (${sub(nb)})` : t);

  const good = [
    ...recent.filter((a) => a.kind === 'fuerte').map((a) => tag(a.text, a.notebookId)),
    ...recent.filter((a) => a.kind === 'positivo').map((a) => tag(a.text, a.notebookId)),
  ];
  const work = [
    ...recent.filter((a) => a.kind === 'mejora').map((a) => tag(a.text, a.notebookId)),
    ...recent.filter((a) => a.kind === 'negativo').map((a) => tag(a.text, a.notebookId)),
  ];
  // Comentarios de las celdas (fallos 🎯 y puntos fuertes 💪 de los exámenes, observaciones).
  // (sin repetir lo que ya está como anotación 💪/🎯, que es lo que se guarda al dictar las notas de un examen).
  const already = new Set(f.annotations.filter((a) => a.kind === 'fuerte' || a.kind === 'mejora').map((a) => a.text.split(': ').slice(1).join(': ').trim()));
  for (const x of f.subjects) for (const c of x.comments) {
    for (const part of c.text.split(' · ')) {
      if (already.has(part.slice(2).trim())) continue;
      if (part.startsWith('💪')) good.push(`${part.slice(2).trim()} (${x.nb.subject}, ${c.column})`);
      else if (part.startsWith('🎯')) work.push(`${part.slice(2).trim()} (${x.nb.subject}, ${c.column})`);
    }
  }

  // Fallos que se repiten en el curso (exámenes, anotaciones 🎯).
  const repeated = clusterItems(itemsOf(doc, studentId)).filter((c) => c.kind === 'mejora' && c.times >= 2)
    .map((c) => `${c.text}${c.subject ? ` (${c.subject})` : ''}: ${c.times} veces`);

  // «Aventura en el Cole»: temas flojos y fuertes (con 10 preguntas o más).
  const gs = gameSummary(s);
  if (gs) {
    for (const t of gs.weak.slice(0, 3)) work.push(`En el juego le cuesta ${topicText(t, false)}`);
    for (const t of gs.strong.slice(0, 2)) good.push(`En el juego se le da muy bien ${topicText(t, false)}`);
  }

  // Cómo va en cada área: el trimestre más reciente con notas, en palabras.
  const subjects: TutoriaPrep['subjects'] = [];
  for (const x of f.subjects) {
    const terms = live(doc.terms).filter((t) => t.notebookId === x.nb.id).sort((a, b) => a.order - b.order);
    let how: string | null = null, prev: number | null = null, cur: number | null = null;
    for (const t of terms) { const v = termValue(doc, t.id, studentId); if (v !== null) { prev = cur; cur = v; } }
    how = howItGoes(cur);
    if (!how) continue;
    if (prev !== null && cur !== null && Math.abs(cur - prev) >= 1) how += cur > prev ? ', y ha mejorado respecto al trimestre anterior' : ', y ha bajado respecto al trimestre anterior';
    subjects.push({ subject: x.nb.subject, how, ...(x.comp ? { comp: true } : {}) });
  }

  // Asistencia del trimestre (sep–dic, ene–mar, abr–jun).
  const m = Number(today.slice(5, 7)), y = Number(today.slice(0, 4));
  const from = m >= 9 ? `${y}-09-01` : m <= 3 ? `${y}-01-01` : `${y}-04-01`;
  const abs = f.absences.filter((a) => a.date >= from);
  const F = abs.filter((a) => a.status === 'F').length, FJ = abs.filter((a) => a.status === 'FJ').length, R = abs.filter((a) => a.status === 'R').length;
  const attendance = F + FJ + R === 0 ? 'Asistencia y puntualidad sin incidencias este trimestre.'
    : [F && `${F} falta${F > 1 ? 's' : ''} sin justificar`, FJ && `${FJ} justificada${FJ > 1 ? 's' : ''}`, R && `${R} retraso${R > 1 ? 's' : ''}`].filter(Boolean).join(', ') + ' este trimestre.';

  const pos = recent.filter((a) => a.kind === 'positivo').length, neg = recent.filter((a) => a.kind === 'negativo').length;
  const behaviour = pos + neg === 0 ? undefined
    : neg === 0 ? 'Comportamiento positivo: solo hay anotaciones buenas.'
    : pos >= neg * 2 ? 'Comportamiento en general bueno, con algún aviso puntual.'
    : neg > pos ? 'Hay más llamadas de atención que anotaciones positivas: conviene hablarlo.'
    : 'Comportamiento irregular: alterna días buenos y avisos.';

  // Listas de control pendientes.
  const pending: string[] = [];
  for (const l of listsOf(doc, s.groupId)) for (const it of l.items) for (const c of columnsOf(it)) {
    const sum = itemSummary(doc, l, c.key, [s]);
    if (sum.total && sum.missing.length) pending.push(`${l.name}: ${it.name}${c.label ? ` (${c.label.toLowerCase()})` : ''}`);
  }

  const hist = familyHistory(doc, studentId, today).filter((e) => e.date < today && e.summary?.trim());
  const last = hist[0];

  const questions: string[] = [];
  if (repeated.length) questions.push(`Contar lo que se repite (${repeated.length === 1 ? 'un punto' : `${repeated.length} puntos`}) y acordar cómo trabajarlo en casa.`);
  if (work.length) questions.push('¿Cómo lo veis en casa? ¿Le cuesta lo mismo con los deberes?');
  if (last) questions.push('Repasar si se han cumplido los acuerdos de la última tutoría.');
  if (F + R >= 3) questions.push('Preguntar por las faltas o los retrasos.');
  if (pending.length) questions.push('Recordar lo que falta por entregar.');
  questions.push('¿Hay algo en casa que debamos saber para ayudarle?');

  const priv: string[] = [];
  if (s.health?.trim()) priv.push(`Salud: ${s.health.trim()}`);
  if (s.family?.trim()) priv.push(`Situación familiar: ${s.family.trim()}`);
  for (const h of s.history ?? []) priv.push(`${h.author ? `${h.author}: ` : ''}${h.text}`);
  if (s.dea) priv.push('Alumno con DEA.');

  const other = [
    ...(s.extra ?? []).filter((e) => e.value?.trim()).map((e) => `${e.label}: ${e.value}`),
    ...f.subjects.flatMap((x) => x.periods.filter((p) => p.obs?.trim()).map((p) => `${x.nb.subject} (${p.label}): ${p.obs}`)),
    ...f.groupObs.map((g) => `Observación general (${g.period}): ${g.text}`),
    ...recent.filter((a) => a.kind === 'nota').map((a) => `${dmy(a.date)}: ${tag(a.text, a.notebookId)}`),
  ];

  return {
    name: `${s.firstName} ${s.lastName}`, good: [...new Set(good)], work: [...new Set(work)], repeated, subjects, attendance, behaviour, pending,
    ...(last ? { lastAgreements: { date: last.date, text: last.summary!.trim() } } : {}), questions, private: priv, other,
  };
}

/** El guion como texto (para copiar o pasárselo a Claude). */
export function prepText(p: TutoriaPrep): string {
  const sec = (t: string, xs: string[]) => (xs.length ? `${t}\n${xs.map((x) => `• ${x}`).join('\n')}\n` : '');
  return [
    `Tutoría con la familia de ${p.name}\n`,
    sec('1. Empezar por lo que va bien', p.good.length ? p.good : ['(no hay puntos fuertes apuntados: piensa uno antes de la reunión)']),
    sec('2. Cómo va en cada área', p.subjects.map((x) => `${x.subject}: ${x.how}${x.comp ? ' (compensatoria)' : ''}`)),
    sec('3. Lo que se repite (lo más importante)', p.repeated),
    sec(p.repeated.length ? 'Otras cosas a trabajar' : '3. Lo que hay que trabajar', p.work),
    sec('4. Actitud y asistencia', [p.behaviour, p.attendance].filter(Boolean) as string[]),
    p.lastAgreements ? sec(`5. Acuerdos de la última tutoría (${dmy(p.lastAgreements.date)})`, [p.lastAgreements.text]) : '',
    sec('Pendiente de entregar', p.pending),
    sec('Preguntas y propuestas para la familia', p.questions),
    sec('Otros datos', p.other),
    sec('Solo para ti (no leer tal cual)', p.private),
  ].filter(Boolean).join('\n');
}
