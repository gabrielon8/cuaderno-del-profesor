import { columnsOf, listsOf, markOf } from './checklists';
import { colMax, columnsInOrder, gradeId, live, NP } from './grading';
import { addDays } from './planner';
import { isDone } from './sanctions';
import { transact } from './store';
import { watchHits } from './watch';
import type { Doc, Student } from './types';

/**
 * Avisos de «alumnos a vigilar»: la app mira lo apuntado y avisa de lo que se suele pasar por alto
 * (faltas, retrasos, negativos, notas que bajan, castigos sin cumplir, autorizaciones que faltan).
 * Cada aviso tiene una clave que cambia cuando aparece algo nuevo: «Visto» lo oculta hasta entonces.
 */

export interface AlertRules {
  /** Días hacia atrás que se miran para faltas, retrasos y negativos. */
  dias: number;
  faltas: number;
  retrasos: number;
  negativos: number;
  /** Cuántas notas seguidas por debajo de 5 en una asignatura. */
  suspensos: number;
  /** Días antes de la fecha de una lista de control para avisar de lo que falta. */
  entregas: number;
}
export const DEFAULT_RULES: AlertRules = { dias: 30, faltas: 3, retrasos: 3, negativos: 3, suspensos: 2, entregas: 7 };

export type AlertKind = 'regla' | 'faltas' | 'retrasos' | 'negativos' | 'notas' | 'castigos' | 'entregas';
export const ALERT_ICONS: Record<AlertKind, string> = { regla: '🚨', faltas: '🚫', retrasos: '⏰', negativos: '👎', notas: '📉', castigos: '⛔', entregas: '📄' };

export interface StudentAlert { key: string; kind: AlertKind; text: string; detail?: string }
export interface StudentAlerts { student: Student; groupId: string; alerts: StudentAlert[]; tutoria?: string }

export const rulesOf = (doc: Doc, groupId: string): AlertRules => ({ ...DEFAULT_RULES, ...(doc.groups[groupId]?.alertRules ?? {}) });

const fmtDay = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

export function studentAlerts(doc: Doc, s: Student, today: string): StudentAlert[] {
  const r = rulesOf(doc, s.groupId);
  const since = addDays(today, -r.dias);
  const out: StudentAlert[] = watchHits(doc, today, s.groupId, s.id).map((h) => ({
    key: `regla:${h.rule.id}:${h.key}`, kind: 'regla' as const, text: `${h.rule.name}: ${h.text}`,
    detail: h.rule.task ? `Se ha creado la tarea «${h.rule.task}».` : undefined,
  }));
  const seen = new Set(s.alertsSeen ?? []);

  // Asistencia
  const att = live(doc.attendance).filter((a) => a.studentId === s.id && a.date > since && a.date <= today);
  const abs = att.filter((a) => a.status === 'F' || a.status === 'FJ').sort((a, b) => a.date.localeCompare(b.date));
  if (r.faltas > 0 && abs.length >= r.faltas) {
    const j = abs.filter((a) => a.status === 'FJ').length;
    out.push({ key: `faltas:${abs.at(-1)!.date}:${abs.length}`, kind: 'faltas',
      text: `${abs.length} faltas en ${r.dias} días${j ? ` (${j} justificada${j > 1 ? 's' : ''})` : ''}`,
      detail: abs.map((a) => fmtDay(a.date) + (a.status === 'FJ' ? ' J' : '')).join(', ') });
  }
  const late = att.filter((a) => a.status === 'R').sort((a, b) => a.date.localeCompare(b.date));
  if (r.retrasos > 0 && late.length >= r.retrasos)
    out.push({ key: `retrasos:${late.at(-1)!.date}:${late.length}`, kind: 'retrasos', text: `${late.length} retrasos en ${r.dias} días`, detail: late.map((a) => fmtDay(a.date)).join(', ') });

  // Negativos
  const neg = live(doc.annotations).filter((a) => a.studentId === s.id && a.kind === 'negativo' && a.date > since && a.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (r.negativos > 0 && neg.length >= r.negativos)
    out.push({ key: `negativos:${neg.at(-1)!.date}:${neg.length}`, kind: 'negativos', text: `${neg.length} negativos en ${r.dias} días`,
      detail: neg.slice(-4).map((a) => `${fmtDay(a.date)} ${a.text}`).join(' · ') });

  // Notas seguidas por debajo de 5 en cada asignatura
  if (r.suspensos > 0) {
    for (const nb of live(doc.notebooks).filter((n) => n.groupId === s.groupId)) {
      const terms = live(doc.terms).filter((t) => t.notebookId === nb.id).sort((a, b) => a.order - b.order);
      const marks: { col: string; name: string; v: number }[] = [];
      for (const t of terms) {
        for (const c of columnsInOrder(doc, t.id)) {
          if (c.type && c.type !== 'number' && c.type !== 'rubric') continue;
          const g = doc.grades[gradeId(c.id, s.id)];
          if (!g || g._del || g.value === null || g.value === '') continue;
          const v = g.value === NP ? 0 : typeof g.value === 'number' ? (g.value / colMax(c)) * 10 : NaN;
          if (!Number.isNaN(v)) marks.push({ col: c.id, name: c.name, v });
        }
      }
      const last = marks.slice(-r.suspensos);
      if (last.length === r.suspensos && last.every((m) => m.v < 5))
        out.push({ key: `notas:${nb.id}:${last.at(-1)!.col}`, kind: 'notas', text: `${nb.subject}: ${r.suspensos} notas seguidas por debajo de 5`,
          detail: last.map((m) => m.name).join(', ') });
    }
  }

  // Castigos sin cumplir
  const pend = live(doc.sanctions ?? {}).filter((x) => x.studentId === s.id && x.date < today && !isDone(doc, x));
  if (pend.length)
    out.push({ key: `castigos:${pend.map((x) => x.id).join(',')}`, kind: 'castigos', text: `${pend.length} castigo${pend.length > 1 ? 's' : ''} sin cumplir`,
      detail: pend.map((x) => `${fmtDay(x.date)} ${x.what}`).join(' · ') });

  // Listas de control con fecha próxima (excursión, autorización…)
  const doneOf = (states: { key: string; done?: boolean }[]) => new Set(states.filter((x) => x.done).map((x) => x.key));
  for (const l of listsOf(doc, s.groupId)) {
    const dk = doneOf(l.states);
    for (const it of l.items) {
      if (!it.date || it.date < today || it.date > addDays(today, r.entregas)) continue;
      const cols = columnsOf(it);
      const first = cols.findIndex((c) => !dk.has(markOf(doc, c.key, s.id)?.value ?? ''));
      if (first < 0) continue;
      const what = cols.length > 1 ? (first === 0 ? `sin ${cols[0].label.toLowerCase()}` : `sin ${cols[first].label.toLowerCase()}`) : 'pendiente';
      out.push({ key: `entregas:${it.id}:${first}`, kind: 'entregas', text: `${l.name} · ${it.name}: ${what}`, detail: `Fecha ${fmtDay(it.date)}` });
    }
  }

  return out.filter((a) => !seen.has(a.key));
}

/** Alumnos con algún aviso, del grupo o de todos. Los que tienen 2 o más y ningún contacto con la familia reciente llevan sugerencia de tutoría. */
export function alertsOverview(doc: Doc, today: string, groupId?: string): StudentAlerts[] {
  const out: StudentAlerts[] = [];
  const studs = live(doc.students).filter((s) => (!groupId || s.groupId === groupId) && doc.groups[s.groupId] && !doc.groups[s.groupId]._del)
    .sort((a, b) => a.order - b.order);
  for (const s of studs) {
    const alerts = studentAlerts(doc, s, today);
    if (!alerts.length) continue;
    let tutoria: string | undefined;
    if (alerts.length >= 2) {
      const from = addDays(today, -60);
      const contact = live(doc.tutorias ?? {}).some((t) => t.studentId === s.id && t.date >= from)
        || live(doc.annotations).some((a) => a.studentId === s.id && a.kind === 'familia' && a.date >= from);
      if (!contact) tutoria = 'Sin contacto con la familia en los últimos 2 meses: quizá convenga una tutoría.';
    }
    out.push({ student: s, groupId: s.groupId, alerts, tutoria });
  }
  return out;
}

export function markAlertsSeen(studentId: string, keys: string[]) {
  transact('Avisos vistos', (tx) => {
    const s = tx.get('students', studentId);
    if (!s) return;
    tx.patch('students', studentId, { alertsSeen: [...(s.alertsSeen ?? []), ...keys].slice(-60) });
  });
}

export function setAlertRules(groupId: string, rules: Partial<AlertRules>) {
  transact('Ajustar avisos', (tx) => tx.patch('groups', groupId, { alertRules: rules }));
}
