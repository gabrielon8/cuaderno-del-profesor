import { live } from './grading';
import { addDays } from './planner';
import { getDoc, transact, uid } from './store';
import { syncPhoneEvent } from './todos';
import type { Doc, Student, Todo, WatchRule } from './types';

/**
 * Reglas de vigilancia del maestro: «5 faltas injustificadas en un mes → aviso + tarea "Llamar a la familia"».
 * La app las comprueba sola cada vez que cambian los datos; cada vez que una salta crea su tarea una sola vez
 * (id fijo), aunque haya varios dispositivos.
 */

export const WHAT_LABEL: Record<WatchRule['what'], string> = {
  faltas: 'faltas', injustificadas: 'faltas injustificadas', justificadas: 'faltas justificadas', retrasos: 'retrasos', negativos: 'negativos',
};
const STATUS: Partial<Record<WatchRule['what'], string[]>> = { faltas: ['F', 'FJ'], injustificadas: ['F'], justificadas: ['FJ'], retrasos: ['R'] };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fmtDay = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;
const fullName = (s: Student) => `${s.firstName} ${s.lastName.split(' ')[0] ?? ''}`.trim();

export function describeRule(r: WatchRule): string {
  const per = r.period === 'mes' ? 'en un mes' : r.period === 'seguidas' ? (r.what === 'negativos' ? 'en días seguidos' : 'seguidas') : `en ${r.days ?? 30} días`;
  return `${r.count} ${WHAT_LABEL[r.what]} ${per}${r.task ? ` → tarea «${r.task}»` : ' → solo aviso'}`;
}

export interface WatchHit { rule: WatchRule; student: Student; key: string; text: string }

const rulesFor = (doc: Doc, s: Student) => live(doc.watchRules ?? {}).filter((r) =>
  !r.off && (!r.groupId || r.groupId === s.groupId) && (!r.studentId || r.studentId === s.id));

/** Días en los que se pasó lista en el grupo (hasta hoy). */
function listDays(doc: Doc, groupId: string, today: string): string[] {
  const set = new Set<string>();
  for (const a of live(doc.attendance)) if (a.groupId === groupId && a.date <= today) set.add(a.date);
  return [...set].sort();
}

function eventDates(doc: Doc, s: Student, what: WatchRule['what'], today: string): string[] {
  if (what === 'negativos')
    return live(doc.annotations).filter((a) => a.studentId === s.id && a.kind === 'negativo' && a.date <= today).map((a) => a.date).sort();
  const st = STATUS[what]!;
  return live(doc.attendance).filter((a) => a.studentId === s.id && a.date <= today && st.includes(a.status)).map((a) => a.date).sort();
}

export function hitFor(doc: Doc, r: WatchRule, s: Student, today: string): WatchHit | null {
  const dates = eventDates(doc, s, r.what, today);
  const label = WHAT_LABEL[r.what];
  if (r.period === 'mes') {
    const m = today.slice(0, 7);
    const n = dates.filter((d) => d.startsWith(m)).length;
    return n >= r.count ? { rule: r, student: s, key: m, text: `${n} ${label} en ${MONTHS[Number(m.slice(5, 7)) - 1]}` } : null;
  }
  if (r.period === 'dias') {
    const win = dates.filter((d) => d > addDays(today, -(r.days ?? 30)));
    return win.length >= r.count ? { rule: r, student: s, key: win[r.count - 1], text: `${win.length} ${label} en ${r.days ?? 30} días` } : null;
  }
  // Seguidas: los últimos días en que se pasó lista (o, para negativos, los mismos días) sin cortar.
  const has = new Set(dates);
  const days = listDays(doc, s.groupId, today);
  if (r.what === 'negativos') for (const d of dates) if (!days.includes(d)) days.push(d);
  days.sort();
  let run = 0; let start = '';
  for (let i = days.length - 1; i >= 0 && has.has(days[i]); i--) { run++; start = days[i]; }
  return run >= r.count ? { rule: r, student: s, key: `desde-${start}`, text: `${run} ${label} seguidas (desde el ${fmtDay(start)})` } : null;
}

export function watchHits(doc: Doc, today: string, groupId?: string, studentId?: string): WatchHit[] {
  const out: WatchHit[] = [];
  for (const s of live(doc.students)) {
    if ((groupId && s.groupId !== groupId) || (studentId && s.id !== studentId) || !doc.groups[s.groupId] || doc.groups[s.groupId]._del) continue;
    for (const r of rulesFor(doc, s)) { const h = hitFor(doc, r, s, today); if (h) out.push(h); }
  }
  return out;
}

export const watchTodoId = (h: WatchHit) => `td_w_${h.rule.id}_${h.student.id}_${h.key.replace(/[^0-9A-Za-z-]/g, '')}`;

/** Crea las tareas de las reglas que han saltado y aún no la tienen (ni la tuvieron: si se borró, no vuelve). */
export function applyWatchRules(today: string, doc: Doc = getDoc()): number {
  const todo = watchHits(doc, today).filter((h) => h.rule.task && !doc.todos[watchTodoId(h)]);
  if (!todo.length) return 0;
  transact('Reglas de vigilancia', (tx) => {
    for (const h of todo) {
      const t: Todo = {
        id: watchTodoId(h), text: `${h.rule.task} · ${fullName(h.student)} (${h.rule.name}: ${h.text})`,
        due: today, important: h.rule.important !== false, groupId: h.student.groupId,
        ...(h.rule.phone ? { phone: true, time: '09:00' } : {}),
      } as Todo;
      tx.put('todos', t);
      if (t.phone) syncPhoneEvent(tx, t);
    }
  }, { auto: true });
  return todo.length;
}

export function saveWatchRule(r: Omit<WatchRule, 'id' | '_ts' | '_dev' | '_del'> & { id?: string }): string {
  const id = r.id ?? uid('wr_');
  transact(r.id ? `Editar regla «${r.name}»` : `Nueva regla «${r.name}»`, (tx) => tx.put('watchRules', { ...r, id } as WatchRule));
  return id;
}
export function removeWatchRule(id: string) {
  transact('Borrar regla de vigilancia', (tx) => tx.remove('watchRules', id));
}
