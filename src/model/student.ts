import { gradeId, live } from './grading';
import { groupObsId, juntaRow, periodsOf } from './junta';
import { transact, uid } from './store';
import type { Annotation, AttendanceStatus, Doc, Notebook } from './types';

// Ficha del alumno: todo lo que la app sabe de un alumno, junto.

export interface SubjectLine {
  nb: Notebook;
  comp: boolean;
  /** Una entrada por trimestre y la final: nota decimal, de junta y observación de junta. */
  periods: { key: string; label: string; decimal: number | null; junta: number | null; obs?: string }[];
  /** Comentarios de celdas, con el trimestre y la columna. */
  comments: { term: string; column: string; text: string }[];
}

export interface StudentFile {
  subjects: SubjectLine[];
  attendance: Record<AttendanceStatus, number>;
  /** Faltas, faltas justificadas y retrasos con su fecha, de la más reciente a la más antigua. */
  absences: { date: string; status: AttendanceStatus; comment?: string }[];
  groupObs: { period: string; text: string }[];
  annotations: Annotation[];
}

export function studentFile(doc: Doc, studentId: string): StudentFile {
  const s = doc.students[studentId];
  const nbs = live(doc.notebooks).filter((n) => n.groupId === s.groupId).sort((a, b) => a.subject.localeCompare(b.subject, 'es'));
  const subjects = nbs.map((nb): SubjectLine => {
    const ps = periodsOf(doc, nb.id);
    const periods = ps.map((p) => {
      const r = juntaRow(doc, nb, p, s);
      return { key: p.key, label: p.label, decimal: r.decimal, junta: r.junta, obs: r.obs };
    });
    const comments: SubjectLine['comments'] = [];
    for (const t of live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order)) {
      for (const n of live(doc.nodes).filter((n) => n.kind === 'column' && n.termId === t.id).sort((a, b) => a.order - b.order)) {
        const g = doc.grades[gradeId(n.id, studentId)];
        if (g && !g._del && g.comment) comments.push({ term: t.name, column: n.name, text: g.comment });
      }
    }
    return { nb, comp: !!s.compensatoria?.includes(nb.id), periods, comments };
  });
  const attendance = { P: 0, F: 0, FJ: 0, R: 0 } as Record<AttendanceStatus, number>;
  const absences: StudentFile['absences'] = [];
  for (const a of live(doc.attendance).filter((a) => a.studentId === studentId)) {
    attendance[a.status]++;
    if (a.status !== 'P') absences.push({ date: a.date, status: a.status, comment: a.comment });
  }
  absences.sort((a, b) => b.date.localeCompare(a.date));
  const keys = new Set(subjects.flatMap((x) => x.periods.map((p) => p.key)));
  const groupObs = [...keys].map((k) => {
    const r = doc.juntas[groupObsId(s.groupId, k, studentId)];
    return r && !r._del && r.text ? { period: k, text: r.text } : null;
  }).filter((x): x is { period: string; text: string } => !!x);
  const annotations = live(doc.annotations).filter((a) => a.studentId === studentId)
    .sort((a, b) => b.date.localeCompare(a.date) || b._ts - a._ts);
  return { subjects, attendance, absences, groupObs, annotations };
}

export function addAnnotation(a: Omit<Annotation, 'id' | '_ts' | '_dev' | '_del'>): string {
  const id = uid('a_');
  transact('Añadir anotación', (tx) => tx.put('annotations', { ...a, text: a.text.trim(), id }));
  return id;
}
export function updateAnnotation(id: string, partial: Partial<Pick<Annotation, 'date' | 'kind' | 'text' | 'notebookId'>>) {
  transact('Editar anotación', (tx) => tx.patch('annotations', id, partial));
}
export function removeAnnotation(id: string) {
  transact('Borrar anotación', (tx) => tx.remove('annotations', id));
}

/** Recuento de anotaciones positivas y negativas por alumno (para el grupo). */
export function annotationCounts(doc: Doc, groupId: string): Record<string, { pos: number; neg: number }> {
  const out: Record<string, { pos: number; neg: number }> = {};
  const ids = new Set(live(doc.students).filter((s) => s.groupId === groupId).map((s) => s.id));
  for (const a of live(doc.annotations)) {
    if (!ids.has(a.studentId)) continue;
    const c = (out[a.studentId] ??= { pos: 0, neg: 0 });
    if (a.kind === 'positivo') c.pos++;
    if (a.kind === 'negativo') c.neg++;
  }
  return out;
}

export const ANNOTATION_KINDS: Record<Annotation['kind'], { label: string; icon: string }> = {
  positivo: { label: 'Positivo', icon: '👍' },
  negativo: { label: 'Negativo', icon: '👎' },
  familia: { label: 'Familia / tutoría', icon: '👪' },
  nota: { label: 'Nota', icon: '📝' },
  fuerte: { label: 'Punto fuerte', icon: '💪' },
  mejora: { label: 'A mejorar', icon: '🎯' },
};
