import { live } from './grading';
import { getDoc, transact, type Tx } from './store';
import type { CalEvent, Doc, Student, Tutoria } from './types';

/** Formas de contacto con la familia (además de la tutoría presencial). */
export const VIAS = ['Tutoría', 'Videollamada', 'Llamada', 'Nota en la agenda', 'Correo', 'A la entrada o salida', 'Otro'];

/** Id de la tutoría que se apunta sola a partir de un evento del calendario. */
export const eventTutoriaId = (eventId: string) => `tu_ev_${eventId}`;

const hasContent = (t: Tutoria | undefined) => !!(t && (t.summary?.trim() || t.photos?.length || t.with?.trim()));

/**
 * Mantiene la tutoría ligada a un evento: si el evento es una tutoría con alumno, el alumno la tiene en su
 * historial (misma fecha, hora y motivo); si deja de serlo, se quita (o, si ya tiene acta, se queda sin enlace).
 */
export function syncEventTutoria(tx: Tx, ev: Pick<CalEvent, 'id' | 'kind' | 'studentId' | 'date' | 'start' | 'title'> | null, eventId: string) {
  const tid = eventTutoriaId(eventId);
  const prev = tx.get('tutorias', tid) as Tutoria | undefined;
  const wants = ev && ev.kind === 'tutoria' && ev.studentId;
  if (wants && ev) {
    if (prev && prev.studentId !== ev.studentId && hasContent(prev)) {
      // El evento cambió de alumno pero la tutoría ya tenía acta: se queda con su alumno, sin enlace.
      const { _ts, _dev, ...rest } = prev as any;
      tx.put('tutorias', { ...rest, id: `${tid}_${Date.now().toString(36)}`, eventId: undefined });
      tx.remove('tutorias', tid);
    }
    const keep = prev && prev.studentId === ev.studentId ? prev : undefined;
    tx.put('tutorias', {
      id: tid, studentId: ev.studentId!, date: ev.date, eventId,
      ...(ev.start ? { time: ev.start } : {}),
      ...(ev.title?.trim() ? { reason: ev.title.trim() } : {}),
      ...(keep?.with ? { with: keep.with } : {}), ...(keep?.summary ? { summary: keep.summary } : {}),
      ...(keep?.photos?.length ? { photos: keep.photos } : {}), ...(keep?.via ? { via: keep.via } : {}), ...(keep?.noShow ? { noShow: true } : {}),
    } as Tutoria);
  } else if (prev) {
    if (hasContent(prev)) tx.patch('tutorias', tid, { eventId: undefined });
    else tx.remove('tutorias', tid);
  }
}

export type FamilyEntry = {
  id: string;
  date: string;
  time?: string;
  via: string;            // «Tutoría», «Llamada»…
  title: string;
  with?: string;
  summary?: string;
  photos?: string[];
  noShow?: boolean;
  status: 'programada' | 'hecha' | 'sin acta';
  tutoria?: Tutoria;
  eventId?: string;
};

export const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

/** Historial con la familia de un alumno: tutorías y contactos (lo más reciente primero). */
export function familyHistory(doc: Doc, studentId: string, today = todayISO()): FamilyEntry[] {
  const out: FamilyEntry[] = [];
  const linked = new Set<string>();
  for (const t of live(doc.tutorias ?? {})) {
    if (t.studentId !== studentId) continue;
    if (t.eventId) linked.add(t.eventId);
    const done = !!(t.summary?.trim() || t.photos?.length || t.noShow);
    const via = t.via || 'Tutoría';
    out.push({
      id: t.id, date: t.date, time: t.time, via, title: t.reason || (via === 'Tutoría' ? 'Tutoría' : via), with: t.with,
      summary: t.summary, photos: t.photos, noShow: t.noShow, tutoria: t, eventId: t.eventId,
      status: t.date > today ? 'programada' : done || via !== 'Tutoría' ? 'hecha' : 'sin acta',
    });
  }
  // Tutorías del calendario anteriores a esta función (sin tutoría ligada).
  for (const e of live(doc.events)) {
    if (e.kind !== 'tutoria' || e.studentId !== studentId || linked.has(e.id) || (doc.tutorias?.[eventTutoriaId(e.id)] && !doc.tutorias[eventTutoriaId(e.id)]._del)) continue;
    out.push({ id: `ev:${e.id}`, date: e.date, time: e.start, via: 'Tutoría', title: e.title, summary: e.notes, eventId: e.id,
      status: e.date > today ? 'programada' : e.notes?.trim() ? 'hecha' : 'sin acta' });
  }
  // Anotaciones «Familia» sueltas (no las que vienen de un evento).
  for (const a of live(doc.annotations)) {
    if (a.studentId !== studentId || a.kind !== 'familia' || a.id.startsWith('a_ev_')) continue;
    out.push({ id: `an:${a.id}`, date: a.date, via: 'Anotación', title: '', summary: a.text, status: 'hecha' });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? ''));
}

/** Trimestre escolar (aprox.) de una fecha: sep–dic, ene–mar, abr–ago. */
export function schoolTermOf(date: string): { from: string; to: string; label: string } {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  if (m >= 9) return { from: `${y}-09-01`, to: `${y}-12-31`, label: '1.er trimestre' };
  if (m <= 3) return { from: `${y}-01-01`, to: `${y}-03-31`, label: '2.º trimestre' };
  return { from: `${y}-04-01`, to: `${y}-08-31`, label: '3.er trimestre' };
}

export type FamilyRow = { s: Student; last?: FamilyEntry; inTerm: number; next?: FamilyEntry; noActa: FamilyEntry[]; total: number };

/** Resumen de la clase: último contacto, contactos del trimestre, próxima tutoría y tutorías sin acta. */
export function familyOverview(doc: Doc, groupId: string, today = todayISO()): FamilyRow[] {
  const term = schoolTermOf(today);
  return live(doc.students).filter((s) => s.groupId === groupId).sort((a, b) => a.order - b.order).map((s) => {
    const h = familyHistory(doc, s.id, today);
    const past = h.filter((e) => e.date <= today);
    const future = h.filter((e) => e.date > today).sort((a, b) => a.date.localeCompare(b.date));
    return {
      s, last: past[0], next: future[0], total: past.length,
      inTerm: past.filter((e) => !e.noShow && e.date >= term.from && e.date <= term.to).length,  // si no acudió, no cuenta como contacto
      noActa: past.filter((e) => e.status === 'sin acta'),
    };
  });
}

/**
 * Añade el acta (resumen) de una tutoría: la de ese alumno en esa fecha si ya existe (p. ej. la del calendario);
 * si no hay ninguna ese día, se crea. Si ya tenía resumen, el nuevo se añade debajo.
 */
export function addActa(studentId: string, date: string, summary: string, opts: { with?: string; id?: string; noShow?: boolean } = {}): { id: string; created: boolean } {
  const doc = getDoc();
  const same = live(doc.tutorias ?? {}).filter((t) => t.studentId === studentId && t.date === date && (!t.via || t.via === 'Tutoría'));
  const target = same.find((t) => !t.summary?.trim()) ?? same[0];
  const text = summary.trim();
  if (target) {
    if (target.summary?.includes(text) && (!opts.noShow || target.noShow)) return { id: target.id, created: false };
    transact('Acta de la tutoría', (tx) => tx.patch('tutorias', target.id, {
      summary: target.summary?.includes(text) ? target.summary : target.summary?.trim() ? `${target.summary.trim()}\n\n${text}` : text,
      ...(opts.noShow ? { noShow: true } : {}),
      ...(opts.with && !target.with ? { with: opts.with } : {}),
    }));
    return { id: target.id, created: false };
  }
  const id = opts.id ?? `tu_${Date.now().toString(36)}`;
  transact('Tutoría', (tx) => tx.put('tutorias', { id, studentId, date, summary: text, ...(opts.with ? { with: opts.with } : {}), ...(opts.noShow ? { noShow: true } : {}) } as Tutoria));
  return { id, created: true };
}
