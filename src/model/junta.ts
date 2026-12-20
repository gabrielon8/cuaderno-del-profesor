// Junta de evaluación: nota de junta, calificaciones, estadísticas, medias por
// bloque, hoja de notas del grupo y borrador de la valoración.
import { childrenOf, courseValue, fmt, gradeId, live, nodeValue, roundGrade, termValue } from './grading';
import { transact } from './store';
import type { Doc, Node, Notebook, Student } from './types';

/** Nota que reciben en la junta los alumnos de compensatoria (la real se guarda en el cuaderno). */
export const COMP_GRADE = 4;

export type Cal = 'IN' | 'SU' | 'BI' | 'NT' | 'SB';
export const CALS: { k: Cal; label: string; range: string; color: string; bg: string }[] = [
  { k: 'IN', label: 'Insuficiente', range: '0-4', color: '#b71c1c', bg: '#fde2e2' },
  { k: 'SU', label: 'Suficiente', range: '5', color: '#b45309', bg: '#ffe8cc' },
  { k: 'BI', label: 'Bien', range: '6', color: '#7a5d00', bg: '#fff4b8' },
  { k: 'NT', label: 'Notable', range: '7-8', color: '#1d4f91', bg: '#dbe8fb' },
  { k: 'SB', label: 'Sobresaliente', range: '9-10', color: '#1b5e20', bg: '#d8f0da' },
];

/** Calificación de una nota entera (redondeada). */
export function calOf(n: number | null | undefined): Cal | null {
  if (n == null) return null;
  if (n < 5) return 'IN';
  if (n < 6) return 'SU';
  if (n < 7) return 'BI';
  if (n < 9) return 'NT';
  return 'SB';
}
export const calInfo = (n: number | null | undefined) => CALS.find((c) => c.k === calOf(n));

export interface Period { key: string; label: string; termId?: string }

/** Periodos de un cuaderno: sus pestañas («T1», «T2»…) y la final del curso («F»). */
export function periodsOf(doc: Doc, notebookId: string): Period[] {
  const terms = live(doc.terms).filter((t) => t.notebookId === notebookId).sort((a, b) => a.order - b.order);
  return [...terms.map((t, i) => ({ key: `T${i + 1}`, label: t.name, termId: t.id })), { key: 'F', label: 'Final del curso' }];
}

export const juntaId = (nbId: string, period: string, studentId?: string) => `nb|${nbId}|${period}${studentId ? `|${studentId}` : ''}`;
export const groupObsId = (groupId: string, period: string, studentId: string) => `group|${groupId}|${period}|${studentId}`;

const alive = <T extends { _del?: true }>(r: T | undefined) => (r && !r._del ? r : undefined);

export const studentsOfGroup = (doc: Doc, groupId: string): Student[] =>
  live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order);

export interface JuntaRow {
  s: Student;
  decimal: number | null;
  rounded: number | null;
  junta: number | null;
  comp: boolean;
  override: boolean;
  obs?: string;
  /** Comentarios de las celdas de esa pestaña («No vino y no se pudo evaluar»). */
  comments: string[];
}

function decimalFor(doc: Doc, nb: Notebook, p: Period, studentId: string) {
  return p.termId ? termValue(doc, p.termId, studentId) : courseValue(doc, nb.id, studentId);
}

export function juntaRow(doc: Doc, nb: Notebook, p: Period, s: Student): JuntaRow {
  const decimal = decimalFor(doc, nb, p, s.id);
  const rounded = roundGrade(decimal, nb.rounding);
  const note = alive(doc.juntas[juntaId(nb.id, p.key, s.id)]);
  const comp = !!s.compensatoria?.includes(nb.id);
  const override = note?.grade != null;
  const junta = override ? note!.grade! : comp && rounded !== null ? COMP_GRADE : rounded;
  const termIds = p.termId ? [p.termId] : live(doc.terms).filter((t) => t.notebookId === nb.id).map((t) => t.id);
  const comments = live(doc.nodes)
    .filter((n) => n.kind === 'column' && termIds.includes(n.termId))
    .map((n) => { const g = doc.grades[gradeId(n.id, s.id)]; return g && !g._del && g.comment ? `${n.name}: ${g.comment}` : ''; })
    .filter(Boolean);
  return { s, decimal, rounded, junta, comp, override, obs: note?.text, comments };
}

export interface JuntaStats {
  n: number;
  graded: number;
  mean: number | null;
  pass: number;
  fail: number;
  byCal: Record<Cal, number>;
}

export function statsOf(grades: (number | null)[]): JuntaStats {
  const g = grades.filter((x): x is number => x !== null);
  const byCal = { IN: 0, SU: 0, BI: 0, NT: 0, SB: 0 } as Record<Cal, number>;
  for (const x of g) byCal[calOf(x)!]++;
  return {
    n: grades.length, graded: g.length, mean: g.length ? g.reduce((a, b) => a + b, 0) / g.length : null,
    pass: g.filter((x) => x >= 5).length, fail: g.filter((x) => x < 5).length, byCal,
  };
}

export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '—');

export interface Block { node: Node; label: string; mean: number | null; graded: number; depth: number }

/** Media del grupo en cada tema y en sus categorías (para ver puntos fuertes y débiles). */
export function blockMeans(doc: Doc, nb: Notebook, p: Period): Block[] {
  const students = studentsOfGroup(doc, nb.groupId);
  const termIds = p.termId ? [p.termId] : live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order).map((t) => t.id);
  const out: Block[] = [];
  const add = (n: Node, label: string, depth: number) => {
    const vals = students.map((s) => nodeValue(doc, n, s.id)).filter((v): v is number => v !== null);
    out.push({ node: n, label, depth, graded: vals.length, mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null });
  };
  for (const t of termIds) {
    const prefix = termIds.length > 1 ? `${doc.terms[t].name} › ` : '';
    for (const top of childrenOf(doc, t, null)) {
      add(top, prefix + top.name, 0);
      if (top.kind !== 'column') for (const ch of childrenOf(doc, t, top.id)) if (ch.kind !== 'column') add(ch, `${prefix}${top.name} › ${ch.name}`, 1);
    }
  }
  return out.filter((b) => b.graded > 0);
}

// ---------- Escribir ----------

function patchJunta(id: string, base: { scope: 'nb' | 'group'; ref: string; period: string; studentId?: string }, partial: { grade?: number | null; text?: string | null }, label: string) {
  transact(label, (tx) => {
    const cur = tx.get('juntas', id);
    const next = {
      ...base, ...(cur ?? {}),
      ...('grade' in partial ? { grade: partial.grade ?? undefined } : {}),
      ...('text' in partial ? { text: partial.text?.trim() || undefined } : {}),
    };
    const { _ts, _dev, _del, ...rest } = next as any;
    if (rest.grade == null && !rest.text && !rest.report && !rest.family && !rest.measures?.length && !rest.profiles && !rest.acta) { if (cur) tx.remove('juntas', id); return; }
    if (!rest.text) delete rest.text;
    tx.put('juntas', { id, ...rest });
  });
}

/** Nota de junta puesta a mano (null = la calculada). */
export function setJuntaGrade(nbId: string, period: string, studentId: string, grade: number | null) {
  patchJunta(juntaId(nbId, period, studentId), { scope: 'nb', ref: nbId, period, studentId }, { grade }, 'Nota de junta');
}
export function setJuntaObs(nbId: string, period: string, studentId: string, text: string) {
  patchJunta(juntaId(nbId, period, studentId), { scope: 'nb', ref: nbId, period, studentId }, { text }, 'Observación de junta');
}
export function setValoracion(nbId: string, period: string, text: string) {
  patchJunta(juntaId(nbId, period), { scope: 'nb', ref: nbId, period }, { text }, 'Valoración de la junta');
}
export function setGroupObs(groupId: string, period: string, studentId: string, text: string) {
  patchJunta(groupObsId(groupId, period, studentId), { scope: 'group', ref: groupId, period, studentId }, { text }, 'Observación del grupo');
}

// ---------- Valoración automática (borrador) ----------

const shortName = (s: Student) => `${s.firstName} ${s.lastName.split(' ')[0]}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/** Borrador de la valoración para la junta, con datos; el maestro lo revisa y lo completa. */
export function draftValoracion(doc: Doc, nb: Notebook, p: Period): string {
  const rows = studentsOfGroup(doc, nb.groupId).map((s) => juntaRow(doc, nb, p, s));
  const st = statsOf(rows.map((r) => r.junta));
  if (!st.graded) return '';
  const lines: string[] = [];
  const plural: Record<Cal, string> = { IN: 'insuficientes', SU: 'suficientes', BI: 'bienes', NT: 'notables', SB: 'sobresalientes' };
  const dist = CALS.filter((c) => st.byCal[c.k]).map((c) => `${st.byCal[c.k]} ${st.byCal[c.k] === 1 ? c.label.toLowerCase() : plural[c.k]}`);
  const tone = st.pass / st.graded >= 0.8 ? 'bueno' : st.pass / st.graded >= 0.6 ? 'aceptable' : 'flojo';
  lines.push(`• Resultado general ${tone}: aprueban ${st.pass} de ${st.graded} (${pct(st.pass, st.graded)}), con una media de ${fmt(st.mean, 2)}. Reparto: ${list(dist)}.`);

  const top = rows.filter((r) => r.junta !== null && r.junta >= 9).map((r) => `${shortName(r.s)} (${r.junta})`);
  if (top.length) lines.push(`• Sobresalientes: ${list(top)}.`);

  const blocks = blockMeans(doc, nb, p).filter((b) => b.depth === 1 && b.graded >= Math.max(1, st.graded / 2));
  const cand = blocks.length >= 2 ? blocks : blockMeans(doc, nb, p).filter((b) => b.graded >= Math.max(1, st.graded / 2));
  if (cand.length >= 2) {
    const sorted = [...cand].sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0));
    const best = sorted[0], worst = sorted.at(-1)!;
    lines.push(`• Punto fuerte: ${best.label} (media ${fmt(best.mean, 2)}).`);
    if (worst !== best && (worst.mean ?? 10) < (best.mean ?? 0)) lines.push(`• Punto débil: ${worst.label} (media ${fmt(worst.mean, 2)}). Conviene reforzarlo el próximo trimestre.`);
  }

  const fails = rows.filter((r) => r.junta !== null && r.junta < 5 && !r.comp).sort((a, b) => (a.junta ?? 0) - (b.junta ?? 0));
  if (fails.length) {
    const compFails = rows.filter((r) => r.comp && r.junta !== null && r.junta < 5).length;
    lines.push(`• Suspensos (${fails.length}${compFails ? `, sin contar ${compFails} de compensatoria` : ''}):`);
    for (const r of fails) {
      const why = [r.obs, ...r.comments].filter(Boolean).join('; ');
      lines.push(`  – ${shortName(r.s)} (${r.junta})${why ? `: ${why}` : ''}${r.decimal !== null && r.decimal >= 4.5 ? '. Está cerca del aprobado' : ''}.`);
    }
  }
  const comp = rows.filter((r) => r.comp && r.junta !== null);
  if (comp.length) lines.push(`• Compensatoria (${comp.length}, con un ${COMP_GRADE} en la junta): ${list(comp.map((r) => `${shortName(r.s)} (${fmt(r.rounded)})`))}.`);
  const just = rows.filter((r) => !r.comp && r.decimal !== null && r.decimal >= 4.5 && r.decimal < 5.5 && (r.junta ?? 0) >= 5);
  if (just.length) lines.push(`• Aprobados justos: ${list(just.map((r) => `${shortName(r.s)} (${fmt(r.decimal, 2)})`))}. Conviene seguirlos.`);
  return lines.join('\n');
}

// ---------- Hoja de notas del grupo ----------

/** Periodos comunes a los cuadernos de un grupo, por posición: T1, T2, T3… y F. */
export function groupPeriods(doc: Doc, groupId: string): Period[] {
  const nbs = live(doc.notebooks).filter((n) => n.groupId === groupId);
  const max = Math.max(0, ...nbs.map((nb) => live(doc.terms).filter((t) => t.notebookId === nb.id).length));
  const first = nbs.sort((a, b) => a.order - b.order)[0];
  const names = first ? periodsOf(doc, first.id) : [];
  return [...Array.from({ length: max }, (_, i) => ({ key: `T${i + 1}`, label: names[i]?.termId ? names[i].label : `${i + 1}.ª evaluación` })), { key: 'F', label: 'Final del curso' }];
}

export interface SheetRow { s: Student; grades: (JuntaRow | null)[]; mean: number | null; fails: number; obs?: string }

export function groupSheet(doc: Doc, groupId: string, period: string) {
  const nbs = live(doc.notebooks).filter((n) => n.groupId === groupId).sort((a, b) => a.order - b.order);
  const per = (nb: Notebook) => periodsOf(doc, nb.id).find((p) => p.key === period);
  const rows: SheetRow[] = studentsOfGroup(doc, groupId).map((s) => {
    const grades = nbs.map((nb) => { const p = per(nb); return p ? juntaRow(doc, nb, p, s) : null; });
    const vals = grades.map((g) => g?.junta ?? null).filter((v): v is number => v !== null);
    return {
      s, grades, mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
      fails: vals.filter((v) => v < 5).length, obs: alive(doc.juntas[groupObsId(groupId, period, s.id)])?.text,
    };
  });
  const bySubject = nbs.map((_, i) => statsOf(rows.map((r) => r.grades[i]?.junta ?? null)));
  const graded = rows.filter((r) => r.grades.some((g) => g?.junta != null));
  const byFails = [0, 1, 2, 3].map((k) => graded.filter((r) => (k < 3 ? r.fails === k : r.fails >= 3)).length);
  return { nbs, rows, bySubject, byFails };
}
