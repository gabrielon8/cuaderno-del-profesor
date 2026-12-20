import type { Accion } from './claudeActions';
import { findDates, parseConvocatoria } from './convocatoria';
import { live } from './grading';
import { getDoc, transact } from './store';
import type { Doc, Group, Student } from './types';

/**
 * «📥 Correo»: lee los correos de la etiqueta «EducaMadrid» de la Gmail del cuaderno (los copia ahí el móvil del
 * maestro) y propone qué hacer con cada uno, con las mismas órdenes que usa Claude (src/model/claudeActions.ts).
 * Todo se calcula en el propio dispositivo. Nada se hace sin que el maestro diga «Sí».
 *
 * Para que la app y la tarea programada de Claude no hagan dos veces lo mismo, las órdenes que salen de un correo
 * llevan `correo: <id del mensaje de Gmail>`: los ids de lo que se crea salen de ese id, y lo segundo que llega ve que
 * ya está hecho.
 */

export interface MailAttachment { name: string; mime: string; attId: string; size: number }
export interface MailMsg {
  id: string;
  from: string;
  subject: string;
  /** Cuándo llegó (AAAA-MM-DD). */
  date: string;
  text: string;
  attachments: MailAttachment[];
}

export interface MailPlan {
  /** Qué ha entendido la app, en una línea. */
  summary: string;
  /** Lo que haría (órdenes de Claude con `correo`). Vacío = no sabe qué hacer con él. */
  acciones: Accion[];
  /** Avisos para el maestro: «no sé de qué alumno es», «la fecha ya ha pasado»… */
  notes: string[];
}

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (t: string) => fold(t).split(/[^a-z0-9ñ]+/).filter(Boolean);
const dmy = (d: string) => d.split('-').reverse().join('/');

/** Alumnos que se nombran en el correo: su nombre y su primer apellido, o sus dos apellidos. */
export function studentsIn(text: string, students: Student[]): Student[] {
  const w = new Set(words(text));
  const out = students.filter((s) => {
    const first = words(s.firstName)[0], last = words(s.lastName).filter((x) => x.length >= 3 && !['del', 'las', 'los'].includes(x));
    if (!first || !last.length) return false;
    return (w.has(first) && w.has(last[0])) || (last.length >= 2 && w.has(last[0]) && w.has(last[1]));
  });
  if (out.length) return out;
  // Solo el nombre («Jhordan no asistió…»), si nadie más se llama así y no es una palabra corta.
  const firsts = students.map((s) => words(s.firstName)[0]);
  return students.filter((s, i) => firsts[i] && firsts[i].length >= 4 && w.has(firsts[i]) && firsts.filter((f) => f === firsts[i]).length === 1);
}

/** «3.º A», «3ºA», «3 A», «3.ºA de Primaria»… */
export function groupsIn(text: string, groups: Group[]): Group[] {
  const t = ` ${fold(text).replace(/[ºª°.]/g, ' ')} `;
  return groups.filter((g) => {
    const k = fold(g.name).replace(/\(.*?\)/g, '').replace(/[^0-9a-z]/g, '');
    const m = k.match(/^(\d)o?([a-z])$/);
    if (!m) return k.length >= 3 && t.includes(` ${fold(g.name)} `);
    return new RegExp(`[^0-9a-z]${m[1]}\\s*(?:o\\s*)?(?:de\\s+primaria\\s+|primaria\\s+|curso\\s+)?${m[2]}[^0-9a-z]`).test(t);
  });
}

const DEADLINE = /(antes\s+del?|hasta\s+el|como\s+(muy\s+)?tarde|plazo|fecha\s+l[ií]mite|no\s+m[aá]s\s+tarde|a\s+m[aá]s\s+tardar|para\s+el\s+(d[ií]a\s+)?\d)/i;
const ASKS = /\b(informe|cumplimentar|cumplimenten|rellenar|rellenad|rellenen|remitir|remitid|remitan|enviad|env[ií]en|enviar|entregar|entregad|entreguen|adjuntar|completar|completad|hacer\s+llegar|necesitamos|os\s+pido|les\s+pido|solicit)/i;
const MEETING = /\b(claustro|consejo\s+escolar|ccp\b|comisi[oó]n\s+de\s+coordinaci|reuni[oó]n|convoca|sesi[oó]n\s+de\s+evaluaci|junta\s+de\s+evaluaci|formaci[oó]n|curso\b|taller|ponencia|seminario|jornada|excursi[oó]n|salida)/i;
const MUST = /\b(es\s+necesario|deb[eé]is|deben|ten[eé]is\s+que|tienes\s+que|hay\s+que|os\s+pido|les\s+pido|por\s+favor,?\s+(enviad|completad|rellenad|subid|entregad))\b/i;
const JUNTA = /\b(sesi[oó]n|junta)\s+de\s+evaluaci|\bevaluaci[oó]n\s+(inicial|final|del?\s+\S+\s+trimestre)/i;

const WD = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const TASKW = /\b(env[ií]o|enviar|enviad|entrega|entregar|recogida|recoger|subir|subid|completar|completad|rellenar|cumplimentar|traer|publicar|imprimir)\b/i;
const INFO = /bolet[ií]n|resumen del foro|revista digital|newsletter|feliz navidad|felices fiestas|warning: could not send/i;
const firstSentence = (t: string) => t.replace(/\s+/g, ' ').replace(/^[\s\-•*·>]*([a-z]\)|\d+[.)])\s*/i, '').split(/(?<=[^.]{12,})\.\s|\.{3}|\n/)[0].trim().replace(/[.:,;]+$/, '').slice(0, 90);

/** Fecha del «lunes 21»: la de ese día de la semana y ese número más cercana a hoy (de una semana atrás a 3 meses). */
function dayDate(wd: string, d: number, today: string): string | undefined {
  const t0 = Date.parse(today + 'T12:00:00Z');
  for (let i = -7; i < 95; i++) {
    const x = new Date(t0 + i * 864e5);
    if (x.getUTCDate() === d && WD[x.getUTCDay()] === wd) return x.toISOString().slice(0, 10);
  }
  return undefined;
}

export interface DaySection { date: string; title: string; text: string; tasks: string[]; time?: string }
/** Correos con un apartado por día («LUNES 21. …», «MARTES 22. …»): un evento y sus tareas por día. */
export function daySections(text: string, today: string): DaySection[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const heads: { i: number; date: string; rest: string }[] = [];
  lines.forEach((l, i) => {
    const m = fold(l).match(/^[\s\-•*·>]*(lunes|martes|miercoles|jueves|viernes)[\s,]+(?:dia\s+)?(\d{1,2})\b[.:,\-\s]*/);
    if (!m) return;
    const date = dayDate(m[1], Number(m[2]), today);
    if (date) heads.push({ i, date, rest: l.slice(m[0].length) });
  });
  if (heads.length < 2) return [];
  return heads.map((h, k) => {
    const body = [h.rest, ...lines.slice(h.i + 1, heads[k + 1]?.i ?? lines.length)].join('\n');
    const paras = body.split(/\n\s*\n|\n(?=\s*(?:[a-z]\)|-|•)\s)/i).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    const title = firstSentence(paras[0] ?? '') || 'Aviso del centro';
    const tasks = paras.slice(1).filter((p) => TASKW.test(p)).map(firstSentence);
    const tm = fold(paras[0] ?? '').match(/\b(?:a\s+las\s+)?(\d{1,2})[:.](\d{2})\s*h?\b/);
    return { date: h.date, title, text: paras.join('\n'), tasks, ...(tm && !/\b\d{1,2}\s+a\s+\d/.test(fold(paras[0])) ? { time: `${tm[1].padStart(2, '0')}:${tm[2]}` } : {}) };
  });
}

/** Fecha límite del correo: la primera fecha que viene después de «antes del», «plazo»… */
export function deadlineOf(text: string, today: string): string | undefined {
  const t = fold(text);
  const m = DEADLINE.exec(t);
  if (!m) return undefined;
  const hit = findDates(t.slice(m.index), today)[0];
  return hit?.date;
}

/** Curso escolar en el que cae `today`: 1 de septiembre. */
const courseStart = (today: string) => {
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  return `${mo >= 9 ? y : y - 1}-09-01`;
};

/** Qué propone la app para un correo. `doc` se pasa para poder probarlo. */
export function planMail(msg: MailMsg, doc: Doc, today: string): MailPlan {
  const full = `Asunto: ${msg.subject}\n${msg.text}`;
  const students = studentsIn(full, live(doc.students));
  const groupsLive = live(doc.groups);
  const groups = groupsIn(full, groupsLive);
  const groupOf = (s?: Student) => groupsLive.find((g) => g.id === s?.groupId)?.name;
  const group = groups[0]?.name ?? (students.length ? groupOf(students[0]) : undefined);
  const alumno = (s: Student) => `${s.firstName} ${s.lastName}`;
  const correo = msg.id;
  const notes: string[] = [];
  const acciones: Accion[] = [];
  const subj = msg.subject.replace(/^((re|rv|fw|fwd)\s*:\s*)+/i, '').trim() || 'Correo de EducaMadrid';
  const deadline = deadlineOf(full, today);
  const fullFold = fold(full);
  const conv = parseConvocatoria(full, today);
  const evDate = conv.found.date ? conv.event.date : undefined;
  const dueTask = (texto: string) => {
    acciones.push({ tipo: 'tarea', texto, ...(deadline ? { fecha: deadline } : {}), correo } as Accion);
  };

  // 0. Boletines, foros, felicitaciones: solo información.
  if (INFO.test(msg.subject) || (/no-?reply|noreply/i.test(msg.from) && !/abre|cierra|plazo|cuestionario|tarea/i.test(msg.subject))) {
    return { summary: 'Solo información: no veo nada que hacer.', acciones, notes };
  }

  // 0b. Un apartado por día («LUNES 21…», «MARTES 22…»): un evento por día y las tareas que caen ese día.
  const days = daySections(msg.text, today).filter((d) => d.date >= today);
  if (days.length) {
    for (const d of days) {
      acciones.push({ tipo: 'evento', titulo: d.title, fecha: d.date, ...(d.time ? { inicio: d.time } : {}), clase: 'otro', nota: d.text.slice(0, 1500), correo } as Accion);
      for (const t of d.tasks) acciones.push({ tipo: 'tarea', texto: t, fecha: d.date, correo } as Accion);
    }
    return { summary: `Avisos para ${days.map((d) => dmy(d.date)).join(' y ')}: ${days.map((d) => d.title).join(' · ')}.`, acciones, notes };
  }

  // 1. Absentismo: un informe por alumno nombrado.
  if (/absentismo/.test(fullFold)) {
    if (students.length) {
      for (const s of students) {
        acciones.push({ tipo: 'documento', clase: 'absentismo', alumno: alumno(s), grupo: groupOf(s), desde: courseStart(today), hasta: today, correo } as Accion);
      }
      dueTask(`Enviar informe de absentismo de ${students.map((s) => s.firstName).join(', ')}`);
      return { summary: `Piden un informe de absentismo de ${students.map(alumno).join(', ')}${deadline ? ` antes del ${dmy(deadline)}` : ''}.`, acciones, notes };
    }
    notes.push('No nombra a ningún alumno tuyo: prepara el informe desde «🖨 Imprimir › + Preparar un documento».');
    dueTask(`Informe de absentismo: ${subj}`);
    return { summary: `Habla de absentismo${deadline ? ` (plazo: ${dmy(deadline)})` : ''}.`, acciones, notes };
  }

  // 1b. La familia avisa de que el alumno faltó o está enfermo: a su ficha (la falta se justifica en Asistencia).
  if (students.length === 1 && /no\s+(asisti[oó]|fue|vino|pudo\s+(asistir|ir|venir))|falt[oó]|enferm|v[oó]mit|fiebre|m[eé]dico|mudanza/.test(fullFold) && !/convoca|claustro|reuni[oó]n\s+de/.test(fullFold)) {
    const s = students[0];
    const gist = msg.text.replace(/\s+/g, ' ').replace(/El .{5,60} escribi[oó]:.*$/i, '').trim().slice(0, 280);
    acciones.push({ tipo: 'anotacion', clase: 'familia', grupo: groupOf(s), alumno: alumno(s), fecha: msg.date, texto: `Correo de la familia: ${gist}`, correo } as Accion);
    notes.push('Si dice que faltó, justifica la falta en Asistencia (el día que fuera).');
    return { summary: `La familia de ${alumno(s)} escribe por una ausencia o un problema de salud.`, acciones, notes };
  }

  // 2. Tutoría con la familia de un alumno, con día.
  if (/tutor[ií]a|entrevista\s+con\s+(la\s+)?familia|reuni[oó]n\s+con\s+(la\s+)?familia/.test(fullFold) && students.length === 1 && evDate) {
    const s = students[0];
    if (evDate < today) notes.push('La fecha de la tutoría ya ha pasado.');
    else acciones.push({ tipo: 'evento', titulo: `Tutoría con la familia de ${s.firstName}`, fecha: evDate, ...(conv.event.start ? { inicio: conv.event.start, fin: conv.event.endTime } : {}), clase: 'tutoria', grupo: groupOf(s), alumno: alumno(s), ...(conv.event.place ? { lugar: conv.event.place } : {}), correo } as Accion);
    return { summary: `Tutoría con la familia de ${alumno(s)} el ${dmy(evDate)}${conv.event.start ? ` a las ${conv.event.start}` : ''}. Se preparará su informe en 🖨 Imprimir.`, acciones, notes };
  }

  // 3. Junta / sesión de evaluación.
  if (JUNTA.test(full) && evDate) {
    const g = groups[0];
    if (!g) notes.push('No dice de qué grupo: la app te lo preguntará en 🖨 Imprimir.');
    if (evDate < today) notes.push('La fecha de la junta ya ha pasado.');
    else acciones.push({ tipo: 'evento', titulo: `Junta de evaluación${g ? ` ${g.name}` : ''}`, fecha: evDate, ...(conv.event.start ? { inicio: conv.event.start, fin: conv.event.endTime } : {}), clase: 'reunion', ...(g ? { grupo: g.name } : {}), ...(conv.event.place ? { lugar: conv.event.place } : {}), nota: conv.event.notes, correo } as Accion);
    return { summary: `Junta de evaluación${g ? ` de ${g.name}` : ''} el ${dmy(evDate)}${conv.event.start ? ` a las ${conv.event.start}` : ''}. Los informes se rellenarán solos y saldrán en 🖨 Imprimir.`, acciones, notes };
  }

  // 4. Piden un documento sobre un alumno.
  if (ASKS.test(full) && students.length && !MEETING.test(msg.subject)) {
    for (const s of students) {
      acciones.push({ tipo: 'documento', clase: 'libre', titulo: subj, alumno: alumno(s), grupo: groupOf(s), desde: courseStart(today), hasta: today, correo } as Accion);
    }
    dueTask(`Entregar: ${subj} (${students.map((s) => s.firstName).join(', ')})`);
    if (msg.attachments.length) notes.push('Trae adjuntos: si es una plantilla, ábrela y copia sus apartados en el documento.');
    return { summary: `Piden un documento sobre ${students.map(alumno).join(', ')}${deadline ? ` antes del ${dmy(deadline)}` : ''}.`, acciones, notes };
  }

  // 5. Reunión, claustro, formación, salida… con día.
  if (/^(curso|taller|jornada|formaci[oó]n|salida|excursi[oó]n|ponencia|seminario|reuni[oó]n)$/i.test(conv.event.title)) { const m = subj.match(/^(abre|cierra)\b.*:\s+(.+)$/i); conv.event.title = (m ? `${m[2]} (${m[1].toLowerCase()})` : subj).slice(0, 80) || conv.event.title; }
  if (MEETING.test(full) && evDate && evDate >= today) {
    acciones.push({ tipo: 'evento', titulo: conv.event.title, fecha: evDate, ...(conv.event.start ? { inicio: conv.event.start, fin: conv.event.endTime } : {}), clase: conv.event.kind, ...(group && groups.length ? { grupo: group } : {}), ...(conv.event.place ? { lugar: conv.event.place } : {}), nota: conv.event.notes, correo } as Accion);
    if (ASKS.test(full) && deadline && deadline !== evDate) dueTask(`Preparar para «${conv.event.title}»`);
    return { summary: `${conv.event.title} el ${dmy(evDate)}${conv.event.start ? ` a las ${conv.event.start}` : ''}${conv.event.place ? ` (${conv.event.place})` : ''}.`, acciones, notes };
  }

  // 6. Piden algo (con o sin plazo) sin alumno: una tarea.
  if ((ASKS.test(full) && deadline) || MUST.test(full)) {
    dueTask(subj);
    return { summary: deadline ? `Piden algo para el ${dmy(deadline)}: «${subj}».` : `Piden que hagas algo: «${subj}» (sin fecha límite).`, acciones, notes };
  }

  return { summary: 'No veo nada que hacer con este correo.', acciones: [], notes };
}

// ---------- Qué correos se han atendido (se guarda con el cuaderno, para todos los dispositivos) ----------

export type MailState = 'hecho' | 'ignorado';
export interface MailSettings { seen: Record<string, { st: MailState; at: string }>; auto?: boolean }
const SID = 'correo';

export function mailSettings(doc: Doc = getDoc()): MailSettings {
  const s = doc.settings?.[SID]?.mail;
  return { seen: s?.seen ?? {}, auto: s?.auto ?? false };
}

/** Apunta que ese correo ya está atendido (o descartado). Se olvidan los de hace más de 90 días. */
export function markMail(ids: string[], st: MailState, today: string) {
  if (!ids.length) return;
  const cur = mailSettings();
  const limit = new Date(Date.parse(today + 'T12:00:00Z') - 90 * 864e5).toISOString().slice(0, 10);
  const seen = Object.fromEntries(Object.entries(cur.seen).filter(([, v]) => v.at >= limit));
  for (const id of ids) seen[id] = { st, at: today };
  const exists = !!getDoc().settings?.[SID];
  transact(st === 'hecho' ? 'Correo atendido' : 'Correo descartado', (tx) => {
    if (exists) tx.patch('settings', SID, { mail: { ...cur, seen } });
    else tx.put('settings', { id: SID, mail: { ...cur, seen } } as any);
  }, { auto: true });
}

export function unmarkMail(id: string) {
  const cur = mailSettings();
  const seen = { ...cur.seen }; delete seen[id];
  transact('Correo pendiente otra vez', (tx) => tx.patch('settings', SID, { mail: { ...cur, seen } }));
}

export function setMailAuto(auto: boolean) {
  const cur = mailSettings();
  const exists = !!getDoc().settings?.[SID];
  transact('Correo: hacer solo lo seguro', (tx) => {
    if (exists) tx.patch('settings', SID, { mail: { ...cur, auto } });
    else tx.put('settings', { id: SID, mail: { ...cur, auto } } as any);
  });
}

/** Acciones «seguras» que se pueden hacer sin preguntar: apuntar reuniones en el calendario. */
export const safeAuto = (p: MailPlan) => p.acciones.length > 0 && p.notes.length === 0 && p.acciones.every((a) => a.tipo === 'evento' && (a as any).clase !== 'tutoria');
