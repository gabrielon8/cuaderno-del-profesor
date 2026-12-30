import { syncEventTutoria } from './familyLog';
// Calendario de eventos (tutorías, exámenes, reuniones, salidas…) y su
// traducción a eventos de Google Calendar.
import { live } from './grading';
import { addDays } from './planner';
import { transact, uid } from './store';
import type { CalEvent, Doc, EventKind } from './types';

export interface KindInfo {
  k: EventKind;
  label: string;
  /** Color del evento: el mismo que Google Calendar usa para `gcolor`. */
  color: string;
  bg: string;
  /** colorId de Google Calendar. */
  gcolor: string;
  /** Palabras que delatan el tipo en un evento creado en Google Calendar sin tipo. */
  words: RegExp;
}

export const KINDS: KindInfo[] = [
  { k: 'tutoria', label: 'Tutoría', color: '#8e24aa', bg: '#f3e5f5', gcolor: '3', words: /tutor|famil|padre|madre/ },
  { k: 'examen', label: 'Examen', color: '#d50000', bg: '#fde7e7', gcolor: '11', words: /examen|prueba|control|test\b|evaluaci[oó]n inicial/ },
  { k: 'reunion', label: 'Reunión', color: '#3f51b5', bg: '#e8eaf6', gcolor: '9', words: /reuni[oó]n|claustro|ciclo|junta|ccp|consejo|sesi[oó]n de evaluaci/ },
  { k: 'salida', label: 'Salida', color: '#0b8043', bg: '#e3f3ea', gcolor: '10', words: /salida|excursi[oó]n|visita|teatro|museo|granja/ },
  { k: 'formacion', label: 'Formación', color: '#e4a700', bg: '#fdf5d9', gcolor: '5', words: /formaci[oó]n|curso|seminario|ponencia|taller/ },
  { k: 'otro', label: 'Otro', color: '#616161', bg: '#eeeeee', gcolor: '8', words: /$^/ },
];
export const kindInfo = (k: EventKind | undefined): KindInfo => KINDS.find((x) => x.k === k) ?? KINDS[KINDS.length - 1];

/** Tipo según las palabras del título (para eventos que llegan de Google Calendar sin tipo). */
export function guessKind(title: string): EventKind {
  const t = title.toLowerCase();
  return KINDS.find((x) => x.words.test(t))?.k ?? 'otro';
}

// ---------- Avisos ----------

export const REMIND_TIMED: { min: number; label: string }[] = [
  { min: 0, label: 'A la hora' },
  { min: 10, label: '10 min antes' },
  { min: 30, label: '30 min antes' },
  { min: 60, label: '1 hora antes' },
  { min: 120, label: '2 horas antes' },
  { min: 1440, label: '1 día antes' },
  { min: 2880, label: '2 días antes' },
  { min: 10080, label: '1 semana antes' },
];
/** En los eventos de todo el día, Google cuenta los minutos antes de las 0:00 de ese día. */
export const REMIND_ALLDAY: { min: number; label: string }[] = [
  { min: 360, label: 'La víspera a las 18:00' },
  { min: 900, label: 'La víspera a las 9:00' },
  { min: 2340, label: '2 días antes a las 9:00' },
  { min: 9540, label: '1 semana antes a las 9:00' },
];

export function remindLabel(min: number, allDay: boolean): string {
  const list = allDay ? REMIND_ALLDAY : REMIND_TIMED;
  const hit = list.find((r) => r.min === min);
  if (hit) return hit.label;
  if (min % 1440 === 0) return `${min / 1440} días antes`;
  if (min % 60 === 0) return `${min / 60} h antes`;
  return `${min} min antes`;
}

/** Avisos por defecto según el tipo. */
export function defaultRemind(kind: EventKind, allDay: boolean): number[] {
  if (allDay) return kind === 'otro' ? [] : [900];
  switch (kind) {
    case 'tutoria': return [1440, 30];
    case 'examen': return [1440];
    case 'reunion': return [30];
    case 'salida': return [1440];
    case 'formacion': return [60];
    default: return [30];
  }
}

const parseLocal = (date: string, time = '00:00') => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
};

/** Momento en que empieza el evento (hora local del dispositivo). */
export const eventStartMs = (e: Pick<CalEvent, 'date' | 'start'>) => parseLocal(e.date, e.start ?? '00:00');

export interface DueReminder { key: string; event: CalEvent; at: number }

/**
 * Avisos que tocan ya: su hora llegó hace menos de `window` ms y el evento no ha pasado.
 * `key` identifica el aviso para no repetirlo.
 */
export function dueReminders(doc: Doc, now: number, done: Set<string>, window = 6 * 3600e3): DueReminder[] {
  const out: DueReminder[] = [];
  for (const e of live(doc.events)) {
    if (!e.remind?.length) continue;
    const start = eventStartMs(e);
    const endOfEvent = e.start ? start + 3600e3 : parseLocal(addDays(e.end ?? e.date, 1));
    if (now > endOfEvent) continue;
    for (const m of e.remind) {
      const at = start - m * 60e3;
      const key = `${e.id}|${e.date}|${e.start ?? ''}|${m}`;
      if (at <= now && now - at < window && !done.has(key)) out.push({ key, event: e, at });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---------- Lectura ----------

/** Citas de «Mi día» que tocan algún día entre from y to. */
export function personalEvents(doc: Doc, from: string, to: string): CalEvent[] {
  return live(doc.events).filter((e) => e.personal && !isTaskEvent(e.id) && e.date <= to && (e.end ?? e.date) >= from).sort(byTime);
}

/**
 * Las tareas no son eventos: sus avisos (`ev_t_…`) y los resúmenes de pendientes (`ev_dg_…`) solo sirven para
 * avisar. No salen en el calendario del cuaderno ni se suben a Google Calendar.
 */
export const isTaskEvent = (id: string) => id.startsWith('ev_t_') || id.startsWith('ev_dg_');

const byTime = (a: CalEvent, b: CalEvent) =>
  a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title);

/** Eventos que ocupan ese día (incluidos los de varios días). Primero los de todo el día. */
export function eventsOn(doc: Doc, date: string): CalEvent[] {
  return live(doc.events).filter((e) => !e.personal && !isTaskEvent(e.id) && e.date <= date && date <= (e.end ?? e.date)).sort(byTime);
}

/** Eventos que tocan algún día entre from y to (ambos incluidos), por fecha y hora. */
export function eventsBetween(doc: Doc, from: string, to: string): CalEvent[] {
  return live(doc.events).filter((e) => !e.personal && !isTaskEvent(e.id) && e.date <= to && (e.end ?? e.date) >= from).sort(byTime);
}

export function eventTime(e: CalEvent): string {
  if (!e.start) return e.end && e.end !== e.date ? 'Varios días' : 'Todo el día';
  return e.endTime ? `${e.start}–${e.endTime}` : e.start;
}

// ---------- Escritura ----------

export type EventData = Omit<CalEvent, '_ts' | '_dev' | '_del' | 'id'> & { id?: string };

/** Quita los campos vacíos para no guardar «undefined» ni textos en blanco. */
function clean(e: EventData & { id: string }): Omit<CalEvent, '_ts' | '_dev' | '_del'> {
  const out: any = {};
  for (const [k, v] of Object.entries(e)) {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length && k !== 'remind')) continue;
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  if (out.end && out.end <= out.date) delete out.end;
  if (!out.start) delete out.endTime;
  out.remind = [...new Set<number>(out.remind ?? [])].sort((a, b) => b - a);
  return out;
}

/** Id de la anotación de la ficha del alumno ligada a un evento. */
export const eventAnnotationId = (eventId: string) => `a_ev_${eventId}`;

/**
 * Guarda un evento. Con `toFile`, si el evento tiene alumno y nota, la nota se guarda también
 * en la ficha del alumno (como «Familia» en las tutorías) y se mantiene al día al editarlo.
 */
export function saveEvent(e: EventData, opts: { toFile?: boolean } = {}): string {
  const id = e.id ?? uid('ev_');
  transact(e.id ? `Editar evento «${e.title}»` : `Nuevo evento «${e.title}»`, (tx) => {
    const ev = clean({ ...e, id });
    tx.put('events', ev);
    syncEventTutoria(tx, ev as CalEvent, id);
    const aid = eventAnnotationId(id);
    const note = e.notes?.trim();
    if (opts.toFile && e.studentId && note) {
      tx.put('annotations', {
        id: aid, studentId: e.studentId, date: e.date, kind: e.kind === 'tutoria' ? 'familia' : 'nota',
        text: `${e.title.trim()}: ${note}`, ...(e.notebookId ? { notebookId: e.notebookId } : {}),
      });
    } else if (tx.get('annotations', aid)) tx.remove('annotations', aid);
  });
  return id;
}

export function removeEvent(id: string) {
  transact('Borrar evento', (tx) => {
    tx.remove('events', id);
    syncEventTutoria(tx, null, id);
    if (tx.get('annotations', eventAnnotationId(id))) tx.remove('annotations', eventAnnotationId(id));
  });
}

// ---------- Google Calendar ----------

/** Lo que usamos de un evento de la API de Google Calendar (v3). */
export interface GEvent {
  id: string;
  status?: 'confirmed' | 'tentative' | 'cancelled';
  updated?: string;
  summary?: string;
  description?: string;
  location?: string;
  colorId?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  reminders?: { useDefault?: boolean; overrides?: { method: string; minutes: number }[] };
  extendedProperties?: { private?: Record<string, string> };
  recurringEventId?: string;
}

export const localTz = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Madrid'; } catch { return 'Europe/Madrid'; }
};

/**
 * Id del evento en Google Calendar para uno creado en la app. Google solo admite
 * letras a-v y cifras, así que se pasa el id a hexadecimal. Al ser fijo, dos
 * dispositivos que suben el mismo evento no lo duplican.
 */
export function gcalIdFor(e: Pick<CalEvent, 'id' | 'gcalId'>): string {
  if (e.gcalId) return e.gcalId;
  let hex = '';
  for (const ch of new TextEncoder().encode(e.id)) hex += ch.toString(16).padStart(2, '0');
  return 'cdp0' + hex;
}

/** Id local de un evento de Google: el que guardamos al subirlo, o uno derivado del suyo. */
export function localIdFor(g: GEvent): string {
  const own = g.extendedProperties?.private?.cuadernoId;
  if (own) return own;
  // Los cancelados llegan sin sus propiedades: el id se recupera del de Google.
  if (/^cdp0([0-9a-f]{2})+$/.test(g.id)) {
    const hex = g.id.slice(4);
    return new TextDecoder().decode(new Uint8Array(hex.match(/../g)!.map((h) => parseInt(h, 16))));
  }
  return 'gc_' + g.id;
}

const plusHour = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  const x = Math.min(23 * 60 + 59, h * 60 + m + 60);
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};

/** Cuerpo para crear o actualizar el evento en Google Calendar. */
export function toGoogle(e: CalEvent, tz = localTz(), silent = false): Omit<GEvent, 'id' | 'updated'> & { id: string } {
  const priv: Record<string, string> = { cuadernoId: e.id, kind: e.kind, ...(e.personal ? { personal: '1' } : {}) };
  if (e.groupId) priv.groupId = e.groupId;
  if (e.notebookId) priv.notebookId = e.notebookId;
  if (e.studentId) priv.studentId = e.studentId;
  const last = e.end ?? e.date;
  return {
    id: gcalIdFor(e),
    status: 'confirmed',
    summary: e.title,
    description: e.notes ?? '',
    location: e.place ?? '',
    colorId: kindInfo(e.kind).gcolor,
    start: e.start ? { dateTime: `${e.date}T${e.start}:00`, timeZone: tz } : { date: e.date },
    end: e.start
      ? { dateTime: `${last}T${e.endTime ?? (last === e.date ? plusHour(e.start) : e.start)}:00`, timeZone: tz }
      : { date: addDays(last, 1) },
    // Con los avisos en la app del móvil, Google Calendar guarda el evento sin aviso (si no, sonaría dos veces).
    reminders: { useDefault: false, overrides: silent ? [] : (e.remind ?? []).slice(0, 5).map((minutes) => ({ method: 'popup', minutes })) },
    extendedProperties: { private: priv },
  };
}

/** Fecha y hora locales (en `tz`) de un instante de Google. */
function localParts(dateTime: string, tz: string): { date: string; time: string } {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(dateTime)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/**
 * Evento de la app a partir de uno de Google. Conserva lo que Google no guarda
 * (grupo, alumno) si ya existía. Devuelve null si está cancelado o no tiene fecha.
 */
export function fromGoogle(g: GEvent, existing?: CalEvent, tz = localTz(), silent = false, mine = true): Omit<CalEvent, '_ts' | '_dev' | '_del'> | null {
  if (g.status === 'cancelled' || !g.start) return null;
  const priv = g.extendedProperties?.private ?? {};
  const title = (g.summary ?? '').trim() || '(sin título)';
  const kind = (KINDS.some((k) => k.k === priv.kind) ? priv.kind as EventKind : undefined)
    ?? KINDS.find((k) => k.gcolor === g.colorId && k.k !== 'otro')?.k
    ?? (existing?.kind && existing.kind !== 'otro' ? existing.kind : guessKind(title));
  let date: string, end: string | undefined, start: string | undefined, endTime: string | undefined;
  if (g.start.dateTime) {
    const s = localParts(g.start.dateTime, tz);
    date = s.date; start = s.time;
    if (g.end?.dateTime) {
      const f = localParts(g.end.dateTime, tz);
      endTime = f.time;
      if (f.date > date) end = f.date;
    }
  } else if (g.start.date) {
    date = g.start.date;
    const last = g.end?.date ? addDays(g.end.date, -1) : date;
    if (last > date) end = last;
  } else return null;
  const remind = silent && existing ? existing.remind ?? [] : g.reminders?.useDefault ? existing?.remind ?? [] :
    (g.reminders?.overrides ?? []).filter((r) => r.method === 'popup' || r.method === 'email').map((r) => r.minutes).sort((a, b) => b - a);
  const out: Omit<CalEvent, '_ts' | '_dev' | '_del'> = {
    id: localIdFor(g), title, date, kind,
    ...(end ? { end } : {}), ...(start ? { start } : {}), ...(endTime ? { endTime } : {}),
    ...(g.location ? { place: g.location } : {}), ...(g.description ? { notes: g.description } : {}),
    remind: [...new Set(remind)],
    // Sin «Mi día», lo que venga de Google Calendar se ve en el calendario del cole.
    ...((existing ? existing.personal : priv.personal === '1' || (mine && !priv.cuadernoId)) ? { personal: true } : {}),
  };
  const groupId = priv.groupId ?? existing?.groupId;
  const notebookId = priv.notebookId ?? existing?.notebookId;
  const studentId = priv.studentId ?? existing?.studentId;
  if (groupId) out.groupId = groupId;
  if (notebookId) out.notebookId = notebookId;
  if (studentId) out.studentId = studentId;
  if (existing?.acuerdos) out.acuerdos = existing.acuerdos;
  if (!priv.cuadernoId) out.gcalId = g.id;
  return out;
}

/** ¿Dicen lo mismo? (para no reescribir un evento que no ha cambiado). */
export function sameEvent(a: Partial<CalEvent>, b: Partial<CalEvent>): boolean {
  const strip = ({ _ts, _dev, _del, ...r }: any) => r;
  const norm = (x: any) => JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]));
  return norm(strip(a)) === norm(strip(b));
}
