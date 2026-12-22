import { live } from './grading';
import { meetingStudents } from './reunion';
import { compose, factsOf, patchReport, suggestProfiles } from './informe';
import { addDays } from './planner';
import { getDoc, transact, uid } from './store';
import { fillDocTemplate, STUDENT_DOCS, studentData, studentDocText, toTemplate, type StudentDocKind } from './studentDocs';
import { syncPhoneEvent } from './todos';
import { saveFile, shrinkImage } from './files';
import { applyClassReports } from './classReport';
import type { CalEvent, Doc, DocTpl, PrintItem, PrintSettings, Todo } from './types';

/**
 * «🖨 Imprimir»: unos días antes de cada tutoría con un alumno y de cada junta de evaluación del calendario,
 * la app deja preparado lo que hay que llevar en papel y crea la tarea «Revisar e imprimir» con aviso en el
 * móvil la víspera (por defecto a las 20:00). Lo hace al abrir la app: una página web no puede trabajar cerrada,
 * pero el aviso sí llega con la app cerrada (va por Google Calendar).
 */

export const DEFAULT_PRINTS: PrintSettings = { tutoria: true, junta: true, days: 2, remindAt: '20:00', clases: true, clasesAt: '14:00' };
export const printSettings = (doc: Doc): PrintSettings => ({ ...DEFAULT_PRINTS, ...(doc.settings?.imprimir?.prints ?? {}) });
export function savePrintSettings(p: PrintSettings) {
  transact('Ajustes de Imprimir', (tx) => tx.put('settings', { ...(getDoc().settings.imprimir ?? {}), id: 'imprimir', prints: p } as any));
}

/** Días antes en que se crea la tarea con el aviso (aunque el documento se prepare más tarde). */
const TODO_AHEAD = 14;

// Los avisos de tareas pendientes (ev_dg_…, «📋 N pendientes…») no son juntas aunque citen una evaluación.
const isDigest = (id: string) => id.startsWith('ev_dg_');
export const isJunta = (e: CalEvent) => (e.kind === 'reunion' || e.kind === 'otro') && !isDigest(e.id) && !e.title.startsWith('✅') && !e.title.startsWith('📋')
  && /\bjunta\b|sesi[oó]n de evaluaci[oó]n|\bevaluaci[oó]n\b/i.test(e.title);
const wants = (e: CalEvent, p: PrintSettings) => (p.tutoria && e.kind === 'tutoria' && !!e.studentId) || (p.junta && isJunta(e));
/** Reuniones sobre alumnos concretos: el borrador se deja en cuanto se apuntan, para irlo mirando. */
const MEETING_AHEAD = 60;
const kindOf = (e: CalEvent): PrintItem['kind'] => (e.kind === 'tutoria' ? 'tutoria' : isJunta(e) ? 'junta' : 'reunion');

/** Periodo de la junta según su fecha: sep–dic 1.ª, ene–mar 2.ª, abr–ago 3.ª. */
export function periodOfDate(d: string) { const m = Number(d.slice(5, 7)); return m >= 9 ? 'T1' : m <= 3 ? 'T2' : 'T3'; }

export const printId = (eventId: string) => `pr_${eventId}`;
export const printTodoId = (eventId: string) => `td_pr_${eventId}`;

function groupOf(doc: Doc, e: CalEvent): string | undefined {
  if (e.groupId) return e.groupId;
  if (e.notebookId) return doc.notebooks[e.notebookId]?.groupId;
  if (e.studentId) return doc.students[e.studentId]?.groupId;
  const gs = live(doc.groups);
  return gs.length === 1 ? gs[0].id : undefined;
}

function titleOf(doc: Doc, e: CalEvent) {
  const about = meetingStudents(doc, e);
  if (about.length) return `Borrador: ${e.title} · ${about.map((s) => s.firstName).join(' y ')}`;
  if (e.kind === 'tutoria' && e.studentId) {
    const s = doc.students[e.studentId];
    return `Tutoría con la familia de ${s ? `${s.firstName} ${s.lastName}` : 'un alumno'}`;
  }
  const g = groupOf(doc, e);
  return `${e.title}${g && !e.title.includes(doc.groups[g]?.name ?? '§') ? ` · ${doc.groups[g]?.name}` : ''}`;
}

/** Junta: rellena con las plantillas los informes vacíos de ese periodo (los que tienen texto no se tocan). */
export function fillEmptyReports(doc: Doc, groupId: string, period: string): number {
  const students = live(doc.students).filter((s) => s.groupId === groupId);
  let n = 0;
  for (const s of students) {
    const f = factsOf(doc, groupId, period, s.id);
    if (f.note?.report?.trim() || f.note?.family?.trim()) continue;
    const profiles = f.note?.profiles ?? suggestProfiles(f);
    const t = compose(doc, f, profiles);
    patchReport(groupId, period, s.id, { profiles, report: t.junta, family: t.family }, 'Preparar informes de la junta');
    n++;
  }
  return n;
}

/**
 * Prepara lo que toque (idempotente; se llama al abrir la app y cada vez que cambian los datos).
 * Lo que el maestro quitó no vuelve. Si el evento cambia de día, el documento le sigue; si se borra, se quita
 * (salvo que ya se hubiera impreso). Devuelve cuántos documentos nuevos ha preparado.
 */
export function applyPrints(today: string, doc: Doc = getDoc()): number {
  const p = printSettings(doc);
  if (p.clases) { applyClassReports(today, { at: p.clasesAt || '14:00' }, doc); doc = getDoc(); }
  const meetings = new Set(live(doc.events).filter((e) => e.date >= today && e.date <= addDays(today, MEETING_AHEAD) && meetingStudents(doc, e).length).map((e) => e.id));
  const events = live(doc.events).filter((e) => e.date >= today && (meetings.has(e.id) || (wants(e, p) && e.date <= addDays(today, TODO_AHEAD))));
  const created: PrintItem[] = [], todos: Todo[] = [], patches: [string, Partial<PrintItem>][] = [], gone: string[] = [];
  for (const e of events) {
    const id = printId(e.id);
    const cur = doc.prints?.[id];
    if (meetings.has(e.id) || e.date <= addDays(today, p.days)) {
      if (!cur) {
        created.push({
          id, kind: kindOf(e), eventId: e.id, date: e.date, title: titleOf(doc, e), created: today,
          ...(e.start ? { time: e.start } : {}), ...(e.studentId ? { studentId: e.studentId } : {}),
          ...(groupOf(doc, e) ? { groupId: groupOf(doc, e) } : {}), ...(kindOf(e) === 'junta' ? { period: periodOfDate(e.date) } : {}),
        } as PrintItem);
      } else if (!cur._del && (cur.date !== e.date || (cur.time ?? '') !== (e.start ?? ''))) {
        patches.push([id, { date: e.date, time: e.start }]);
      }
    }
    if (e.date > addDays(today, TODO_AHEAD)) continue;
    const eve = addDays(e.date, -1);
    const td = doc.todos[printTodoId(e.id)];
    if (td && !td._del && !td.done && td.due !== (eve >= today ? eve : today)) {
      todos.push({ ...td, due: eve >= today ? eve : today, ...(eve >= today ? { phone: true, time: p.remindAt } : { phone: undefined, time: undefined }) });
    }
    if (!td) {
      todos.push({
        id: printTodoId(e.id), text: `🖨 Revisar e imprimir: ${titleOf(doc, e)} (${e.date.split('-').reverse().slice(0, 2).join('/')}${e.start ? ` a las ${e.start}` : ''})`,
        due: eve >= today ? eve : today, important: true, order: 0,
        ...(eve >= today ? { phone: true, time: p.remindAt } : {}),
        ...(groupOf(doc, e) ? { groupId: groupOf(doc, e) } : {}),
      } as Todo);
    }
  }
  for (const it of live(doc.prints ?? {})) {
    if (!it.eventId || it.printed) continue;
    const e = doc.events[it.eventId];
    if (!e || e._del || isDigest(it.eventId)) gone.push(it.id);
    else if (it.kind === 'reunion' && !it.text && !meetingStudents(doc, e).length) gone.push(it.id);
  }
  // Tareas «Revisar e imprimir» de eventos que se han borrado (sin hacer): se quitan.
  for (const t of live(doc.todos)) {
    if (!t.id.startsWith('td_pr_')) continue;
    // Las que salieron por error de un aviso de pendientes se quitan aunque estén hechas.
    if (isDigest(t.id.slice(6))) { gone.push('todo:' + t.id); continue; }
    if (t.done) continue;
    const e = doc.events[t.id.slice(6)];
    if (!e || e._del) gone.push('todo:' + t.id);
  }
  if (!created.length && !todos.length && !patches.length && !gone.length) return 0;
  transact('Preparar para imprimir', (tx) => {
    for (const it of created) tx.put('prints', it);
    for (const [id, x] of patches) tx.patch('prints', id, x);
    for (const id of gone) {
      if (!id.startsWith('todo:')) { tx.remove('prints', id); continue; }
      const t = tx.get('todos', id.slice(5)) as Todo | undefined;
      tx.remove('todos', id.slice(5));
      if (t) syncPhoneEvent(tx, { ...t, phone: false });
    }
    for (const t of todos) { tx.put('todos', t); syncPhoneEvent(tx, t); }
  }, { auto: true });
  for (const it of created) if (it.kind === 'junta' && it.groupId && it.period) fillEmptyReports(getDoc(), it.groupId, it.period);
  return created.length;
}

/** Prepara ya un evento que aún no toca (botón «Preparar ya»). */
export function prepareNow(e: CalEvent, today: string) {
  const doc = getDoc();
  const it: PrintItem = {
    id: printId(e.id), kind: e.kind === 'tutoria' ? 'tutoria' : 'junta', eventId: e.id, date: e.date, title: titleOf(doc, e), created: today,
    ...(e.start ? { time: e.start } : {}), ...(e.studentId ? { studentId: e.studentId } : {}),
    ...(groupOf(doc, e) ? { groupId: groupOf(doc, e) } : {}), ...(e.kind === 'tutoria' ? {} : { period: periodOfDate(e.date) }),
  } as PrintItem;
  transact('Preparar para imprimir', (tx) => tx.put('prints', it));
  if (it.kind === 'junta' && it.groupId && it.period) fillEmptyReports(getDoc(), it.groupId, it.period);
}

/** Eventos que se prepararán más adelante (para enseñarlos y poder adelantarlos). */
export function upcomingPrints(doc: Doc, today: string) {
  const p = printSettings(doc);
  return live(doc.events).filter((e) => wants(e, p) && e.date >= today && !doc.prints?.[printId(e.id)])
    .sort((a, b) => (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? ''))).slice(0, 10)
    .map((e) => ({ e, title: titleOf(doc, e) }));
}

export function markPrinted(id: string, today: string, v = true) {
  transact(v ? 'Marcar como impreso' : 'Desmarcar impreso', (tx) => tx.patch('prints', id, { printed: v ? today : undefined }));
  // La tarea «Revisar e imprimir» se da por hecha.
  const it = getDoc().prints[id];
  const td = it?.eventId ? getDoc().todos[printTodoId(it.eventId)] : undefined;
  if (td && !td._del && v && !td.done) transact('Tarea hecha', (tx) => { tx.patch('todos', td.id, { done: true, doneOn: today }); syncPhoneEvent(tx, { ...td, done: true }); }, { auto: true });
}

/** Prepara un documento de un alumno (absentismo, un día, seguimiento, libre o con plantilla propia) y lo deja en «🖨 Imprimir». */
export function addStudentDoc(kind: StudentDocKind, studentId: string, from: string, to: string, today: string, fixedId?: string, opts: { title?: string; tplId?: string } = {}): string {
  const doc = getDoc();
  const s = doc.students[studentId];
  const tpl = opts.tplId ? docTemplates(doc).find((t) => t.id === opts.tplId) : undefined;
  const info = STUDENT_DOCS.find((d) => d.kind === kind)!;
  const dmy = (d: string) => d.split('-').reverse().join('/');
  const id = fixedId ?? uid('pr_');
  const name = tpl?.name || (kind === 'libre' && opts.title?.trim()) || info.name;
  const it: PrintItem = {
    id, kind, studentId, groupId: s?.groupId, from, ...(kind === 'dia' ? {} : { to }), ...(tpl ? { tplId: tpl.id } : {}),
    date: kind === 'dia' ? from : to, created: today,
    title: `${name} · ${s ? `${s.firstName} ${s.lastName}` : ''} · ${kind === 'dia' ? dmy(from) : `${dmy(from)} – ${dmy(to)}`}`,
    text: tpl ? fillDocTemplate(tpl.text, studentData(doc, studentId, from, to, today)) : studentDocText(doc, kind, studentId, from, to, opts.title),
  } as PrintItem;
  transact(`Preparar: ${name}`, (tx) => tx.put('prints', it));
  return id;
}

/** Deja en «🖨 Imprimir» un documento subido (PDF, Word, foto…). El archivo se guarda aparte y se sube a Drive al sincronizar. */
export async function addUploadedDoc(file: Blob & { name?: string }, today: string, opts: { title?: string; date?: string; studentId?: string; groupId?: string } = {}): Promise<string> {
  const name = file.name ?? 'documento';
  const ext = name.includes('.') ? name.split('.').pop()! : '';
  const isPhoto = /^image\//.test(file.type) && !/gif|svg/.test(file.type);
  const fileId = isPhoto ? await saveFile(await shrinkImage(file, 2400, 0.85)) : await saveFile(file, ext || 'bin');
  const s = opts.studentId ? getDoc().students[opts.studentId] : undefined;
  const it: PrintItem = {
    id: uid('pr_'), kind: 'archivo', fileId, fileName: name, date: opts.date || today, created: today,
    ...(s ? { studentId: s.id, groupId: s.groupId } : opts.groupId ? { groupId: opts.groupId } : {}),
    title: opts.title?.trim() || name.replace(/\.[^.]+$/, ''),
  } as PrintItem;
  transact('Subir documento', (tx) => tx.put('prints', it));
  return it.id;
}

export const docTemplates = (doc: Doc): DocTpl[] => doc.settings?.imprimir?.docTpls ?? [];

/** Guarda el texto de un documento hecho como plantilla propia (el alumno, el grupo y las fechas pasan a ser huecos). */
export function saveAsTemplate(it: PrintItem, text: string, name: string): string {
  const doc = getDoc();
  const data = it.studentId ? studentData(doc, it.studentId, it.from ?? it.date, it.to ?? it.from ?? it.date) : {};
  const tpls = docTemplates(doc);
  const same = tpls.find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
  const tpl: DocTpl = { id: same?.id ?? uid('dt_'), name: name.trim(), text: toTemplate(text, data) };
  transact(`Plantilla «${tpl.name}»`, (tx) => tx.put('settings', { ...(getDoc().settings.imprimir ?? {}), id: 'imprimir', docTpls: [...tpls.filter((t) => t.id !== tpl.id), tpl] } as any));
  return tpl.id;
}

export function removeTemplate(id: string) {
  const doc = getDoc();
  transact('Quitar plantilla', (tx) => tx.put('settings', { ...(doc.settings.imprimir ?? {}), id: 'imprimir', docTpls: docTemplates(doc).filter((t) => t.id !== id) } as any));
}
