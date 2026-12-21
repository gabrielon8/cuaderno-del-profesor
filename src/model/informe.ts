// Informe por alumno para la junta de evaluación (y su versión para la familia).
// Plantillas por perfil (va bien, suspende, compensatoria, DEA…), que la app sugiere con los datos
// del alumno y rellena con lo que hay apuntado: notas, fallos que se repiten, faltas, convivencia y medidas.
import { todayISO } from './familyLog';
import { gameSummary, topicText } from './game';
import { fmt, gradeId, live } from './grading';
import { groupObsId, groupPeriods, groupSheet, type Period } from './junta';
import { transact, uid } from './store';
import type { Doc, JuntaNote, Measure, ReportTpl, Student } from './types';

// ---------- Plantillas de serie ----------

export const DEFAULT_TPLS: ReportTpl[] = [
  {
    id: 'bien', icon: '✅', name: 'Va bien', when: 'Aprueba todo y no hay avisos.',
    junta: 'Buen trimestre: aprueba todas las áreas.\nDestaca en {destaca}.\nPuntos fuertes: {fuertes}.\nEn el juego destaca en {juego_fuertes}.\nPara seguir avanzando: {dificultades}.\nEn el juego le cuesta: {juego}.',
    family: '{nombre} ha tenido un buen trimestre. Trabaja bien y va aprendiendo a buen ritmo.\nDestaca en {destaca}.\nLo que mejor hace: {fuertes}.\nPara seguir avanzando, puede practicar {dificultades}.\nEn el juego de clase le vendría bien repasar {juego_repasar}.',
  },
  {
    id: 'suspende', icon: '⚠️', name: 'Suspende alguna área', when: 'Suspende 1 o más áreas.',
    junta: 'No supera {suspensas}.\nDificultades que se repiten: {dificultades}.\nOtras dificultades: {otras}.\nHa bajado en {bajan}.\nEn el juego le cuesta: {juego}.\nPuntos fuertes: {fuertes}.\nMedidas: {medidas}.',
    family: 'Este trimestre a {nombre} le está costando {suspensas}.\nSobre todo, {dificultades}.\nTambién hace bien cosas importantes: {fuertes}.\nEn clase le vamos a ayudar con: {medidas}.\nEn el juego de clase puede repasar {juego_repasar}.\nEn casa ayudaría mucho repasar un poco cada día lo que le cuesta.',
  },
  {
    id: 'justo', icon: '🟠', name: 'Aprueba justo o baja', when: 'Alguna área entre 5 y 5,5, o baja un punto o más.',
    junta: 'Aprueba justo en {justas}.\nHa bajado en {bajan}.\nDificultades que se repiten: {dificultades}.\nEn el juego le cuesta: {juego}.\nConviene seguirle de cerca el próximo trimestre.',
    family: '{nombre} aprueba, pero tiene que esforzarse más en {justas}.\nHa bajado un poco en {bajan}.\nLe vendría bien practicar {dificultades}.\nEn el juego de clase puede repasar {juego_repasar}.',
  },
  {
    id: 'comp', icon: '🧩', name: 'Compensatoria', when: 'Es de compensatoria en alguna área.',
    junta: 'Compensatoria en {compensatoria}: trabaja con su nivel de referencia y su nota real se guarda en el cuaderno.\nDificultades que se repiten: {dificultades}.\nAvances: {fuertes}.\nMedidas: {medidas}.',
    family: '{nombre} trabaja en {compensatoria} con actividades adaptadas a su nivel.\nVa avanzando en {fuertes}.\nSeguimos trabajando {dificultades}.',
  },
  {
    id: 'nee', icon: '🧩', name: 'DEA / ACNEE', when: 'Tiene marcado DEA en su ficha.',
    junta: 'Alumno con necesidades específicas (DEA/ACNEE). Cómo responde a las adaptaciones y a los apoyos (PT, AL): {libre}.\nDificultades que se repiten: {dificultades}.\nAvances: {fuertes}.\nMedidas: {medidas}.',
    family: '{nombre} sigue trabajando con sus apoyos y adaptaciones.\nVa avanzando en {fuertes}.\nSeguimos trabajando {dificultades}.',
  },
  {
    id: 'altas', icon: '⭐', name: 'Ampliación / altas capacidades', when: 'Lo eliges tú (la app no lo sugiere).',
    junta: 'Rendimiento muy alto; destaca en {destaca}.\nPropuesta de ampliación: {medidas}.',
    family: '{nombre} ha tenido un trimestre excelente y destaca en {destaca}.\nLe proponemos retos para seguir aprendiendo: {medidas}.',
  },
  {
    id: 'absentismo', icon: '📅', name: 'Faltas de asistencia', when: '3 o más faltas sin justificar, o 6 o más en total, en el trimestre.',
    junta: 'Asistencia: {faltas}.\nContactos con la familia: {familia}.\nMedidas: {medidas}.',
    family: 'Este trimestre {nombre} ha tenido {faltas}. Venir todos los días es muy importante para que no se pierda lo que hacemos en clase.',
  },
  {
    id: 'convivencia', icon: '🤝', name: 'Convivencia', when: '3 o más llamadas de atención o algún castigo en el trimestre.',
    junta: 'Convivencia: {convivencia}.\nContactos con la familia: {familia}.\nMedidas: {medidas}.',
    family: 'Tenemos que seguir trabajando con {nombre} el respeto a las normas de clase y a los compañeros. Os pedimos que lo habléis en casa.',
  },
  {
    id: 'nuevo', icon: '🆕', name: 'Recién llegado', when: 'Lo eliges tú (la app no lo sugiere).',
    junta: 'Se ha incorporado este trimestre. Cómo se está adaptando: {libre}.\nNivel inicial: {dificultades}.\nMedidas: {medidas}.',
    family: '{nombre} se ha incorporado este trimestre y se está adaptando a la clase y a los compañeros.',
  },
];

/** Marcadores que entienden las plantillas (para la ayuda del editor). */
export const MARKERS: [string, string][] = [
  ['{nombre}', 'nombre del alumno'],
  ['{suspensas}', 'áreas que no supera'],
  ['{destaca}', 'áreas con notable o sobresaliente'],
  ['{justas}', 'áreas que aprueba justo'],
  ['{bajan}', 'áreas en las que baja un punto o más'],
  ['{suben}', 'áreas en las que sube un punto o más'],
  ['{compensatoria}', 'áreas de compensatoria'],
  ['{dificultades}', 'fallos que se repiten (2 veces o más)'],
  ['{otras}', 'otros fallos apuntados'],
  ['{fuertes}', 'puntos fuertes'],
  ['{faltas}', 'faltas y retrasos del trimestre'],
  ['{convivencia}', 'llamadas de atención y castigos'],
  ['{familia}', 'tutorías y contactos con la familia del trimestre'],
  ['{juego}', 'temas flojos en «Aventura en el Cole» (con % de acierto)'],
  ['{juego_repasar}', 'los mismos temas, sin %, para la familia'],
  ['{juego_fuertes}', 'temas que mejor se le dan en el juego'],
  ['{medidas}', 'medidas acordadas'],
  ['{libre}', 'hueco para que lo escribas tú («…»)'],
];

export const TPL_SETTING = 'informes';

/** Plantillas en uso: las de serie (cambiadas o desactivadas por el maestro) y las suyas. */
export function templatesOf(doc: Doc): ReportTpl[] {
  const s = doc.settings?.[TPL_SETTING];
  const mine = s && !s._del ? s.reportTpls ?? [] : [];
  const byId = new Map(mine.map((t) => [t.id, t]));
  return [...DEFAULT_TPLS.map((t) => byId.get(t.id) ?? t), ...mine.filter((t) => !DEFAULT_TPLS.some((d) => d.id === t.id))];
}

export function saveTemplates(tpls: ReportTpl[]) {
  // Solo se guardan las cambiadas y las nuevas.
  const keep = tpls.filter((t) => {
    const d = DEFAULT_TPLS.find((x) => x.id === t.id);
    return !d || d.name !== t.name || d.icon !== t.icon || d.when !== t.when || d.junta !== t.junta || d.family !== t.family || !!t.off;
  });
  transact('Plantillas de informe', (tx) => {
    const cur = tx.get('settings', TPL_SETTING);
    if (cur) tx.patch('settings', TPL_SETTING, { reportTpls: keep });
    else tx.put('settings', { id: TPL_SETTING, reportTpls: keep });
  });
}

// ---------- Fallos y puntos fuertes que se repiten ----------

export interface Item { text: string; source: string; date?: string; subject?: string; kind: 'mejora' | 'fuerte' }
export interface Cluster { kind: 'mejora' | 'fuerte'; text: string; subject?: string; times: number; sources: string[]; all: string[] }

const STOP = new Set(('de del la las el los un una unos unas y o a en con sin por para que se le les lo su sus al es son muy mas más poco ' +
  'mucho bien mal hace hacen tiene tienen cuesta cuestan falla fallos fallo errores error confunde confusion problemas problema ' +
  'examen control ficha tema unidad todavia aun ya no si cuando como algo algunas algunos veces siempre nunca').split(' '));
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]+/g, ' ');
/** Raíces de las palabras con contenido («divisiones con resto» → divis, resto). */
export function stems(t: string): string[] {
  return [...new Set(norm(t).split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => (/^\d+$/.test(w) ? w : w.slice(0, 5))))];
}

/** Agrupa lo apuntado por parecido (comparten una palabra con contenido) y cuenta en cuántas ocasiones distintas sale. */
export function clusterItems(items: Item[]): Cluster[] {
  const out: Cluster[] = [];
  for (const kind of ['mejora', 'fuerte'] as const) {
    const xs = items.filter((i) => i.kind === kind).map((i) => ({ ...i, st: stems(i.text) })).filter((i) => i.st.length);
    const parent = xs.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      if ((xs[i].subject ?? '') !== (xs[j].subject ?? '') && xs[i].subject && xs[j].subject) continue;
      if (xs[i].st.some((w) => xs[j].st.includes(w))) parent[find(i)] = find(j);
    }
    const groups = new Map<number, typeof xs>();
    xs.forEach((x, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), x]); });
    for (const g of groups.values()) {
      const sorted = [...g].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
      const sources = [...new Set(g.map((x) => x.source))];
      out.push({ kind, text: sorted[0].text, subject: sorted.find((x) => x.subject)?.subject, times: sources.length, sources, all: [...new Set(g.map((x) => x.text))] });
    }
  }
  return out.sort((a, b) => b.times - a.times);
}

/** Lo apuntado de un alumno (anotaciones 🎯/💪 y comentarios de las celdas), separado en trozos. */
export function itemsOf(doc: Doc, studentId: string, from = '', to = '9999'): Item[] {
  const items: Item[] = [];
  const seen = new Set<string>();
  const split = (t: string) => t.split(/[;,]|\s+y\s+(?=\S+\s)/).map((x) => x.trim()).filter((x) => x.length > 2);
  const subj = (id?: string) => (id ? doc.notebooks[id]?.subject : undefined);
  for (const a of live(doc.annotations)) {
    if (a.studentId !== studentId || (a.kind !== 'mejora' && a.kind !== 'fuerte') || a.date < from || a.date > to) continue;
    const i = a.text.indexOf(': ');
    const source = i > 0 ? a.text.slice(0, i) : a.date;
    const body = i > 0 ? a.text.slice(i + 2) : a.text;
    seen.add(`${a.kind}|${body.trim()}`);
    for (const t of split(body)) items.push({ text: t, source: `${subj(a.notebookId) ?? ''}|${source}`, date: a.date, subject: subj(a.notebookId), kind: a.kind });
  }
  // Comentarios de celdas con 💪/🎯 escritos a mano (los de las órdenes ya están como anotación).
  const termsInRange = new Set(live(doc.terms).map((t) => t.id));
  for (const n of live(doc.nodes)) {
    if (n.kind !== 'column' || !termsInRange.has(n.termId)) continue;
    const g = doc.grades[gradeId(n.id, studentId)];
    if (!g || g._del || !g.comment) continue;
    const nb = doc.notebooks[doc.terms[n.termId]?.notebookId];
    if (!nb || nb.groupId !== doc.students[studentId]?.groupId) continue;
    const d = g._ts ? new Date(g._ts).toISOString().slice(0, 10) : undefined;
    if (d && (d < from || d > to)) continue;
    for (const part of g.comment.split(' · ')) {
      const kind = part.startsWith('💪') ? 'fuerte' : part.startsWith('🎯') ? 'mejora' : null;
      if (!kind) continue;
      const body = part.replace(/^(💪|🎯)\s*/u, '').trim();
      if (seen.has(`${kind}|${body}`)) continue;
      for (const t of split(body)) items.push({ text: t, source: `${nb.subject}|${n.name}`, date: d, subject: nb.subject, kind });
    }
  }
  return items;
}

// ---------- Datos del alumno en un periodo ----------

/** Fechas de un periodo de la junta: T1 sep–dic, T2 ene–mar, T3 abr–jun, F todo el curso. */
export function periodRange(key: string, today = todayISO()): { from: string; to: string } {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const c = m >= 9 ? y : y - 1;
  if (key === 'T1') return { from: `${c}-09-01`, to: `${c}-12-31` };
  if (key === 'T2') return { from: `${c + 1}-01-01`, to: `${c + 1}-03-31` };
  if (key === 'T3') return { from: `${c + 1}-04-01`, to: `${c + 1}-08-31` };
  return { from: `${c}-09-01`, to: `${c + 1}-08-31` };
}

export interface Facts {
  s: Student;
  name: string;
  fails: string[];
  high: string[];
  just: string[];
  down: string[];
  /** Bajan y se quedan por debajo de 6,5 (para «aprueba justo o baja»). */
  downLow: string[];
  up: string[];
  comp: string[];
  mean: number | null;
  graded: boolean;
  difficulties: Cluster[];   // se repiten
  otherDiff: Cluster[];
  strengths: Cluster[];
  F: number; FJ: number; R: number;
  neg: number; sanctions: string[];
  familyContacts: string[];
  game: string[];          // temas flojos del juego, con %
  gameFamily: string[];    // los mismos, sin %
  gameStrong: string[];
  prevMeasures: Measure[];
  note?: JuntaNote;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);
const dmy = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

export function noteOf(doc: Doc, groupId: string, period: string, studentId: string): JuntaNote | undefined {
  const n = doc.juntas[groupObsId(groupId, period, studentId)];
  return n && !n._del ? n : undefined;
}

export function factsOf(doc: Doc, groupId: string, period: string, studentId: string, today = todayISO()): Facts {
  const sh = groupSheet(doc, groupId, period);
  const row = sh.rows.find((r) => r.s.id === studentId)!;
  const s = doc.students[studentId];
  const periods = groupPeriods(doc, groupId);
  const idx = periods.findIndex((p) => p.key === period);
  const prevKey = period.startsWith('T') && idx > 0 ? periods[idx - 1].key : null;
  const prev = prevKey ? groupSheet(doc, groupId, prevKey).rows.find((r) => r.s.id === studentId) : undefined;
  const fails: string[] = [], high: string[] = [], just: string[] = [], down: string[] = [], downLow: string[] = [], up: string[] = [], comp: string[] = [];
  sh.nbs.forEach((nb, i) => {
    const g = row?.grades[i];
    if (!g || g.junta === null) return;
    if (g.comp) comp.push(nb.subject);
    else if (g.junta < 5) fails.push(nb.subject);
    if (!g.comp && g.junta >= 7) high.push(nb.subject);
    if (!g.comp && g.decimal !== null && g.decimal >= 5 && g.decimal < 5.5 && g.junta >= 5) just.push(nb.subject);
    const p = prev?.grades[i];
    if (p?.decimal != null && g.decimal !== null) {
      if (g.decimal - p.decimal <= -1) { down.push(nb.subject); if (!g.comp && g.decimal < 6.5) downLow.push(nb.subject); }
      if (g.decimal - p.decimal >= 1) up.push(nb.subject);
    }
  });
  const { from, to } = periodRange(period, today);
  const clusters = clusterItems(itemsOf(doc, studentId, period === 'F' ? '' : from, to));
  const att = live(doc.attendance).filter((a) => a.studentId === studentId && a.date >= from && a.date <= to);
  const neg = live(doc.annotations).filter((a) => a.studentId === studentId && a.kind === 'negativo' && a.date >= from && a.date <= to).length;
  const sanc = live(doc.sanctions ?? {}).filter((x) => x.studentId === studentId && x.date >= from && x.date <= to);
  const familyContacts = live(doc.tutorias ?? {}).filter((t: any) => t.studentId === studentId && t.date >= from && t.date <= to)
    .sort((a: any, b: any) => a.date.localeCompare(b.date))
    .map((t: any) => `${t.via ?? 'tutoría'} el ${dmy(t.date)}${t.noShow ? ' (la familia no acudió)' : ''}`);
  const prevMeasures = prevKey ? noteOf(doc, groupId, prevKey, studentId)?.measures ?? [] : [];
  return {
    s, name: s.firstName, fails, high, just, down, downLow, up, comp, mean: row?.mean ?? null,
    graded: !!row?.grades.some((g) => g?.junta != null),
    difficulties: clusters.filter((c) => c.kind === 'mejora' && c.times >= 2),
    otherDiff: clusters.filter((c) => c.kind === 'mejora' && c.times < 2),
    strengths: clusters.filter((c) => c.kind === 'fuerte'),
    F: att.filter((a) => a.status === 'F').length, FJ: att.filter((a) => a.status === 'FJ').length, R: att.filter((a) => a.status === 'R').length,
    neg, sanctions: [...new Set(sanc.map((x) => x.what))].map((w) => `${w} (${sanc.filter((x) => x.what === w).length})`),
    familyContacts, ...gameFacts(s), prevMeasures, note: noteOf(doc, groupId, period, studentId),
  };
}

/** Temas flojos y fuertes en «Aventura en el Cole» (traídos del juego; si no, el apartado «Aventura en el Cole» de la ficha). */
function gameFacts(s: Student): Pick<Facts, 'game' | 'gameFamily' | 'gameStrong'> {
  const g = gameSummary(s);
  if (g && g.total) return { game: g.weak.slice(0, 4).map((t) => topicText(t)), gameFamily: g.weak.slice(0, 3).map((t) => topicText(t, false)), gameStrong: g.strong.slice(0, 3).map((t) => topicText(t, false)) };
  const e = (s.extra ?? []).find((x) => /aventura en el cole|juego/i.test(x.label));
  return { game: e?.value?.trim() ? [e.value.trim()] : [], gameFamily: [], gameStrong: [] };
}

/** Perfiles que sugiere la app con los datos. */
export function suggestProfiles(f: Facts): string[] {
  const out: string[] = [];
  if (f.fails.length) out.push('suspende');
  else if (f.graded && (f.just.length || f.downLow.length)) out.push('justo');
  if (f.comp.length) out.push('comp');
  if (f.s.dea) out.push('nee');
  if (f.F >= 3 || f.F + f.FJ >= 6) out.push('absentismo');
  if (f.neg >= 3 || f.sanctions.length) out.push('convivencia');
  if (!out.length && f.graded) out.push('bien');
  return out;
}

// ---------- Redactar ----------

const clText = (c: Cluster) => `${c.text}${c.subject ? ` (${c.subject})` : ''}`;

export function markerValues(f: Facts, measures: Measure[] = f.note?.measures ?? []): Record<string, string> {
  const faltas = [f.F && `${f.F} falta${f.F > 1 ? 's' : ''} sin justificar`, f.FJ && `${f.FJ} justificada${f.FJ > 1 ? 's' : ''}`, f.R && `${f.R} retraso${f.R > 1 ? 's' : ''}`].filter(Boolean) as string[];
  const conv = [f.neg && `${f.neg} llamada${f.neg > 1 ? 's' : ''} de atención`, f.sanctions.length && `castigos: ${f.sanctions.join(', ')}`].filter(Boolean) as string[];
  return {
    nombre: f.name,
    suspensas: list(f.fails),
    destaca: list(f.high),
    justas: list(f.just),
    bajan: list(f.down),
    suben: list(f.up),
    compensatoria: list(f.comp),
    dificultades: list(f.difficulties.slice(0, 4).map(clText)),
    otras: list(f.otherDiff.slice(0, 4).map(clText)),
    fuertes: list(f.strengths.slice(0, 3).map(clText)),
    faltas: list(faltas),
    convivencia: list(conv),
    familia: list(f.familyContacts),
    juego: list(f.game),
    juego_repasar: list(f.gameFamily),
    juego_fuertes: list(f.gameStrong),
    medidas: list(measures.map((m) => `${m.text}${m.who ? ` (${m.who})` : ''}`)),
    libre: '…',
  };
}

/** Rellena una plantilla: quita las líneas con algún marcador vacío. */
export function fill(tpl: string, vals: Record<string, string>): string {
  return tpl.split('\n').filter((line) => {
    const ms = [...line.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    return ms.every((m) => vals[m] !== undefined && vals[m] !== '');
  }).map((line) => line.replace(/\{(\w+)\}/g, (_, m) => vals[m] ?? '')).join('\n').trim();
}

/** Texto para la junta y para la familia con las plantillas elegidas (sin repetir líneas). */
export function compose(doc: Doc, f: Facts, profiles: string[], measures?: Measure[]): { junta: string; family: string } {
  const tpls = templatesOf(doc);
  const vals = markerValues(f, measures);
  const seen = new Set<string>();
  const uniq = (txt: string) => txt.split('\n').filter((l) => l && !seen.has(l) && (seen.add(l), true)).join('\n');
  const used = profiles.map((id) => tpls.find((t) => t.id === id)).filter((t): t is ReportTpl => !!t);
  const junta = used.map((t) => uniq(fill(t.junta, vals))).filter(Boolean).join('\n');
  seen.clear();
  const family = used.map((t) => uniq(fill(t.family, vals))).filter(Boolean).join('\n');
  const review = f.prevMeasures.length
    ? `\nMedidas del trimestre anterior: ${f.prevMeasures.map((m) => `${m.text} → ${m.result === 'si' ? 'ha funcionado' : m.result === 'parte' ? 'en parte' : m.result === 'no' ? 'no ha funcionado' : 'sin revisar'}`).join('; ')}.`
    : '';
  return { junta: (junta + review).trim(), family };
}

// ---------- Guardar ----------

export function patchReport(groupId: string, period: string, studentId: string, partial: Partial<Pick<JuntaNote, 'profiles' | 'report' | 'family' | 'measures' | 'text'>>, label = 'Informe del alumno') {
  const id = groupObsId(groupId, period, studentId);
  transact(label, (tx) => {
    const cur = tx.get('juntas', id);
    const { _ts, _dev, _del, ...rest } = (cur ?? { id, scope: 'group', ref: groupId, period, studentId }) as any;
    const next: any = { ...rest, ...partial };
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '' || (Array.isArray(next[k]) && !next[k].length && k !== 'profiles')) delete next[k];
    tx.put('juntas', next);
  });
}

export function addMeasure(groupId: string, period: string, studentId: string, m: Omit<Measure, 'id'>, doc: Doc) {
  const cur = noteOf(doc, groupId, period, studentId)?.measures ?? [];
  patchReport(groupId, period, studentId, { measures: [...cur, { id: uid('m_'), ...m }] }, 'Medida');
}

/** Revisar una medida del trimestre anterior (se guarda en ese trimestre). */
export function reviewMeasure(doc: Doc, groupId: string, period: string, studentId: string, measureId: string, result: Measure['result']) {
  const cur = noteOf(doc, groupId, period, studentId)?.measures ?? [];
  patchReport(groupId, period, studentId, { measures: cur.map((m) => (m.id === measureId ? { ...m, result } : m)) }, 'Revisar medida');
}

export const actaId = (groupId: string, period: string) => `group|${groupId}|${period}`;
export function actaOf(doc: Doc, groupId: string, period: string) {
  const n = doc.juntas[actaId(groupId, period)];
  return n && !n._del ? n : undefined;
}
export function setActa(groupId: string, period: string, partial: { date?: string; who?: string; agreements?: string; text?: string; group?: string; caract?: Record<string, number>; areas?: Record<string, (number | null)[]> }) {
  const id = actaId(groupId, period);
  transact('Acta de la junta', (tx) => {
    const cur = tx.get('juntas', id);
    const { _ts, _dev, _del, ...rest } = (cur ?? { id, scope: 'group', ref: groupId, period }) as any;
    const { text, ...a } = partial;
    tx.put('juntas', { ...rest, ...(text !== undefined ? { text: text || undefined } : {}), acta: { ...(rest.acta ?? {}), ...a } });
  });
}

export const fmtMean = (v: number | null) => fmt(v, 2);
export type { Period };
