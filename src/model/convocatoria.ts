import { defaultRemind, type EventData } from './calendar';
import type { EventKind } from './types';

/**
 * «📋 Pegar convocatoria»: lee el texto de un correo (claustro, CCP, ciclo, junta, formación…) en el propio
 * dispositivo, sin mandarlo a ningún sitio, y saca el evento: título, día, hora, lugar y orden del día.
 * El maestro lo revisa en el editor de eventos antes de guardarlo.
 */

const MONTHS: Record<string, number> = {
  enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6,
  julio: 7, jul: 7, agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sep: 9, sept: 9, octubre: 10, oct: 10,
  noviembre: 11, nov: 11, diciembre: 12, dic: 12,
};
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pad = (n: number) => String(n).padStart(2, '0');

/** Líneas de cabecera del correo (cuándo se envió, quién lo manda…): sus fechas no son las de la reunión. */
const HEADER = /^\s*(fecha|enviado|date|sent|de|from|para|to|cc|asunto|subject|el\s.+escribi[oó])\b.*$/i;

export interface Convocatoria { event: EventData; found: { date: boolean; time: boolean; place: boolean }; }

function iso(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : '';
}
/** Sin año: el próximo que caiga a partir de hoy (con una semana de margen hacia atrás). */
function withYear(m: number, d: number, today: string) {
  const y = Number(today.slice(0, 4));
  const a = iso(y, m, d);
  if (!a) return '';
  const weekAgo = new Date(Date.parse(today + 'T12:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
  return a >= weekAgo ? a : iso(y + 1, m, d);
}

export interface Hit { pos: number; date: string }
export function findDates(text: string, today: string): Hit[] {
  const t = fold(text);
  const out: Hit[] = [];
  const mon = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
  for (const m of t.matchAll(new RegExp(`\\b(\\d{1,2})\\s*(?:de\\s+)?(${mon})\\.?(?:\\s*(?:de|del)?\\s*(\\d{4}))?\\b`, 'g'))) {
    const d = Number(m[1]), mo = MONTHS[m[2]];
    const date = m[3] ? iso(Number(m[3]), mo, d) : withYear(mo, d, today);
    if (date) out.push({ pos: m.index!, date });
  }
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/g)) {
    if (/\d[:.]$/.test(t.slice(0, m.index!)) || /^[:.]\d/.test(t.slice(m.index! + m[0].length))) continue;
    const d = Number(m[1]), mo = Number(m[2]);
    if (!m[3] && m[0].includes('.')) continue; // «10.30» es una hora
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : 0;
    const date = y ? iso(y, mo, d) : withYear(mo, d, today);
    if (date) out.push({ pos: m.index!, date });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

function findTimes(text: string): { pos: number; start: string; end?: string }[] {
  const t = fold(text);
  const hm = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:h\\b|horas\\b|hrs?\\b)?';
  const out: { pos: number; start: string; end?: string }[] = [];
  const ok = (h: string, m?: string) => { const H = Number(h), M = Number(m ?? 0); return H >= 7 && H <= 21 && M < 60 ? `${pad(H)}:${pad(M)}` : ''; };
  // «de 14:00 a 15:30», «14:00 - 15:30», «entre las 9 y las 10»
  for (const m of t.matchAll(new RegExp(`(?:de\\s+(?:las\\s+)?|entre\\s+las\\s+)?\\b${hm}\\s*(?:-|–|a|hasta)\\s*(?:las\\s+)?${hm}`, 'g'))) {
    if (!m[2] && !m[4] && !/\b(de|entre)\s/.test(m[0])) continue;
    const s = ok(m[1], m[2]), e = ok(m[3], m[4]);
    if (s && e && e > s) out.push({ pos: m.index!, start: s, end: e });
  }
  for (const m of t.matchAll(new RegExp(`(?:a\\s+las\\s+|hora:?\\s*)${hm}|\\b(\\d{1,2})[:.](\\d{2})\\s*(?:h\\b|horas\\b)?|\\b(\\d{1,2})\\s*(?:h\\b|horas\\b)`, 'g'))) {
    const s = m[1] ? ok(m[1], m[2]) : m[3] ? ok(m[3], m[4]) : ok(m[5]);
    if (s && !out.some((x) => Math.abs(x.pos - m.index!) < 12)) out.push({ pos: m.index!, start: s });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

function findPlace(text: string): string {
  const line = text.match(/(?:^|[.;]\s+)(?:lugar|sitio|ubicaci[oó]n)\s*:\s*([^\n]+)/im);
  if (line) return line[1].trim().replace(/\.$/, '').slice(0, 80);
  if (/\b(teams|meet\.google|zoom\.us|videollamada|videoconferencia|en l[ií]nea|online|telem[aá]tic)/i.test(text)) {
    const url = text.match(/https?:\/\/\S*(teams|meet|zoom|webex|jitsi)\S*/i);
    return url ? url[0].replace(/[).,>]+$/, '') : 'Videollamada';
  }
  const m = text.match(/\ben\s+(?:el|la|los|las)\s+((?:sala|aula|biblioteca|sal[oó]n|gimnasio|comedor|despacho|laboratorio|edificio|pabell[oó]n)[^,.;\n]{0,40})/i);
  return m ? m[1].trim() : '';
}

const TYPES: [RegExp, string, EventKind][] = [
  [/claustro\s+(extra)?ordinario/i, '', 'reunion'],
  [/\bclaustro\b/i, 'Claustro', 'reunion'],
  [/consejo\s+escolar/i, 'Consejo Escolar', 'reunion'],
  [/\bccp\b|comisi[oó]n\s+de\s+coordinaci[oó]n\s+pedag[oó]gica/i, 'CCP', 'reunion'],
  [/sesi[oó]n\s+de\s+evaluaci[oó]n|junta\s+de\s+evaluaci[oó]n|\bevaluaci[oó]n\s+(inicial|final|del?\s+\S+\s+trimestre)/i, '', 'reunion'],
  [/reuni[oó]n\s+de\s+(ciclo|nivel|equipo\s+docente|internivel|tramo|coordinaci[oó]n)[^,.\n]{0,25}/i, '', 'reunion'],
  [/\b(formaci[oó]n|curso|taller|ponencia|seminario|jornada)\b/i, '', 'formacion'],
  [/\b(excursi[oó]n|salida)\b/i, '', 'salida'],
];

function titleOf(text: string): { title: string; kind: EventKind } {
  const subject = text.match(/^\s*(?:asunto|subject)\s*:\s*(.+)$/im)?.[1]?.trim();
  for (const [re, name, kind] of TYPES) {
    const m = (subject ?? '').match(re) ?? text.match(re);
    if (!m) continue;
    const raw = name || m[0].replace(/\s+/g, ' ').replace(/\s+(el|la|los|a|las|en|para|que|se|será|día)\b.*$/i, '').trim();
    return { title: raw.charAt(0).toUpperCase() + raw.slice(1), kind };
  }
  if (subject) return { title: subject.replace(/^(re|rv|fw|fwd)\s*:\s*/i, '').slice(0, 70), kind: 'reunion' };
  const first = text.split('\n').map((l) => l.trim()).find((l) => l && !HEADER.test(l)) ?? 'Reunión';
  return { title: first.slice(0, 70), kind: 'reunion' };
}

/** Lee la convocatoria pegada. `today` es AAAA-MM-DD. */
export function parseConvocatoria(raw: string, today: string): Convocatoria {
  const text = raw.replace(/\r/g, '').replace(/\u00a0/g, ' ');
  // Las cabeceras del correo se tapan con espacios para que sus fechas no cuenten (las posiciones no cambian).
  const body = text.split('\n').map((l) => (HEADER.test(l) && !/^\s*(asunto|subject)/i.test(l) ? ' '.repeat(l.length) : l)).join('\n');
  const dates = findDates(body, today);
  const future = dates.filter((d) => d.date >= today);
  const chosen = future[0] ?? dates[0];
  const times = findTimes(body);
  const time = (chosen && times.find((x) => x.pos > chosen.pos)) ?? times[0];
  const place = findPlace(body);
  const { title, kind } = titleOf(text);
  const orden = text.match(/orden\s+del\s+d[ií]a[\s\S]*/i)?.[0];
  const notes = (orden ?? body.split('\n').filter((l) => l.trim()).join('\n')).trim().slice(0, 2000);
  const start = time?.start;
  const endTime = time?.end ?? (start ? `${pad(Math.min(23, Number(start.slice(0, 2)) + 1))}:${start.slice(3)}` : undefined);
  return {
    event: {
      title, kind, date: chosen?.date ?? today,
      ...(start ? { start, endTime } : {}),
      ...(place ? { place } : {}),
      notes, remind: defaultRemind(kind, !start),
    },
    found: { date: !!chosen, time: !!start, place: !!place },
  };
}
