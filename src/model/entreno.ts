// Mi día › «Yo»: récords, calendario del año, qué le sienta bien, resumen del domingo y lo que se cuenta al entrenador (Claude).
// Todo sale de lo que ya hay: pesos apuntados, entrenos hechos y lo que trae el reloj. Funciona sin Claude y, casi todo, sin reloj.
import { actLabel, actText, dec, healthDays, hm, sportOfAct, usual } from './health';
import { live } from './grading';
import { monday, workoutsOn, workoutText } from './midia';
import { addDays } from './planner';
import { exercisesText, routines, setsOn } from './rutinas';
import { getDoc, transact } from './store';
import type { Doc, Health, HealthAct, Workout } from './types';
import { goal5k, habits, marks, raceTime } from './vida';

const real = (a: HealthAct) => a.type !== 'walking' && a.min >= 8;
const at = (d: string) => new Date(`${d}T12:00:00`);
export const dayText = (d: string) => at(d).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

// ---------- Récords de fuerza ----------

export interface Lift { kg: number; reps: number }
/** «70x8», «70 kg × 8», «70» → kilos y repeticiones. */
export function parseLift(s: string): Lift | null {
  const m = s.replace(/,/g, '.').match(/(\d+(?:\.\d+)?)\s*(?:kg)?\s*(?:[x×*]\s*(\d+))?/i);
  const kg = m ? Number(m[1]) : 0;
  return kg > 0 ? { kg, reps: Number(m![2] ?? 0) } : null;
}
/** Más kilos gana; con los mismos kilos, más repeticiones. */
export const better = (a: Lift, b: Lift) => a.kg > b.kg || (a.kg === b.kg && a.reps > b.reps);
const top = (sets: string[]) => sets.map(parseLift).reduce<Lift | null>((m, x) => (x && (!m || better(x, m)) ? x : m), null);
export const liftText = (l: Lift) => `${dec(l.kg)} kg${l.reps ? ` × ${l.reps}` : ''}`;

export interface LiftDay extends Lift { date: string }
export interface Strength { name: string; days: LiftDay[]; best: LiftDay; first: LiftDay; last: LiftDay; record?: string }
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Cada ejercicio con pesos apuntados: su mejor serie de cada día y su récord. Los últimos trabajados, primero. */
export function strength(doc: Doc): Strength[] {
  const by = new Map<string, { name: string; days: LiftDay[] }>();
  for (const r of (live(doc.settings as any) as any[]).filter((x) => x.id.startsWith('peso_') && x.text).sort((a, b) => a.date.localeCompare(b.date))) {
    const best = top(String(r.text).split('·'));
    if (!best) continue;
    const k = slug(r.ex), e: { name: string; days: LiftDay[] } = by.get(k) ?? { name: r.ex, days: [] };
    e.name = r.ex; e.days.push({ ...best, date: r.date }); by.set(k, e);
  }
  return [...by.values()].map(({ name, days }) => {
    let best = days[0], record: string | undefined;
    for (const d of days.slice(1)) if (better(d, best)) { best = d; record = d.date; }
    return { name, days, best, first: days[0], last: days.at(-1)!, record };
  }).sort((a, b) => b.last.date.localeCompare(a.last.date) || a.name.localeCompare(b.name));
}

/** Si lo apuntado ese día supera todo lo anterior de ese ejercicio, la serie que lo supera (la primera vez no cuenta). */
export function recordOn(doc: Doc, date: string, exercise: string): Lift | null {
  const now = top(setsOn(doc, date, exercise));
  if (!now) return null;
  const before = strength(doc).find((s) => slug(s.name) === slug(exercise))?.days.filter((d) => d.date < date) ?? [];
  return before.length && before.every((d) => better(now, d)) ? now : null;
}

// ---------- Récords corriendo ----------

export interface Running { k5: { date: string; secs: number }[]; best5?: { date: string; secs: number }; best1?: { date: string; secs: number }; longest?: { date: string; km: number }; goal?: number }
/** Mejores 5 km y 1 km (los mide el reloj dentro de cada carrera, y las marcas apuntadas) y la carrera más larga. */
export function running(doc: Doc): Running {
  const runs = healthDays(doc).flatMap((d) => (d.acts ?? []).filter((a) => sportOfAct(a.type) === 'carrera').map((a) => ({ ...a, date: d.date })));
  const day = new Map<string, number>();
  const see = (date: string, secs: number) => day.set(date, Math.min(secs, day.get(date) ?? Infinity));
  marks(doc).forEach((m) => see(m.date, m.secs));
  runs.forEach((a) => a.k5 && see(a.date, a.k5));
  const k5 = [...day].map(([date, secs]) => ({ date, secs })).sort((a, b) => a.date.localeCompare(b.date));
  const min = <T,>(l: T[], f: (x: T) => number) => l.reduce<T | undefined>((m, x) => (m === undefined || f(x) < f(m) ? x : m), undefined);
  const one = min(runs.filter((a) => a.k1), (a) => a.k1!), far = min(runs.filter((a) => a.km), (a) => -a.km!);
  return { k5, best5: min(k5, (x) => x.secs), best1: one && { date: one.date, secs: one.k1! }, longest: far && { date: far.date, km: far.km! }, goal: goal5k(doc) };
}

// ---------- Días de entreno, calendario y racha ----------

/** Minutos de entreno de cada día. Lo marcado como hecho sin reloj cuenta como 45 minutos. */
export function trainedDays(doc: Doc): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of healthDays(doc)) { const n = (d.acts ?? []).filter(real).reduce((s, a) => s + a.min, 0); if (n) out.set(d.date, n); }
  for (const w of live(doc.workouts)) if (w.done && w.sport !== 'descanso' && !out.has(w.date)) out.set(w.date, 45);
  return out;
}
export const dayLevel = (min: number) => (!min ? 0 : min < 30 ? 1 : min < 60 ? 2 : min < 90 ? 3 : 4);

export const STREAK_DAYS = 2;
/** Semanas seguidas con al menos dos días de entreno. La semana en curso suma si ya los tiene y, si no, no la rompe. */
export function weekStreak(doc: Doc, today: string): { now: number; best: number } {
  const per = new Map<string, number>();
  for (const d of trainedDays(doc).keys()) if (d <= today) per.set(monday(d), (per.get(monday(d)) ?? 0) + 1);
  const ok = (m: string) => (per.get(m) ?? 0) >= STREAK_DAYS, m0 = monday(today);
  let now = ok(m0) ? 1 : 0;
  for (let m = addDays(m0, -7); ok(m); m = addDays(m, -7)) now++;
  let best = now, run = 0;
  const first = [...per.keys()].sort()[0];
  if (first) for (let m = first; m <= m0; m = addDays(m, 7)) { run = ok(m) ? run + 1 : 0; best = Math.max(best, run); }
  return { now, best };
}

// ---------- Qué te sienta bien ----------

export interface Link { id: string; good: boolean; text: string; a: { label: string; value: string; n: number; v: number }; b: { label: string; value: string; n: number; v: number } }
const mean = (l: number[]) => l.reduce((x, y) => x + y, 0) / l.length;
const vari = (l: number[]) => { const m = mean(l); return l.reduce((s, x) => s + (x - m) ** 2, 0) / (l.length - 1); };
export const LINK_DAYS = 8;

/**
 * Compara dos clases de días (con y sin entreno, acostarse pronto o tarde…) en los últimos 90. Solo dice algo si hay al menos
 * 8 días de cada y la diferencia es clara frente a lo que varía de un día a otro. Son coincidencias en sus datos, no pruebas.
 */
export function links(doc: Doc, today: string): { found: Link[]; tried: number; ready: number } {
  const days = healthDays(doc).filter((d) => d.date >= addDays(today, -90) && d.date <= today), trained = trainedDays(doc);
  const prev = (d: Health) => trained.get(addDays(d.date, -1)) ?? 0;
  const bed = (d: Health) => { if (!d.bed) return undefined; const h = Number(d.bed.slice(0, 2)) + Number(d.bed.slice(3)) / 60; return h < 12 ? h + 24 : h; };
  const show = { min: hm, ms: (n: number) => `${Math.round(n)} ms`, ppm: (n: number) => `${Math.round(n)} ppm`, pt: (n: number) => String(Math.round(n)) };
  type Test = { id: string; split: (d: Health) => boolean | undefined; k: 'sleep' | 'hrv' | 'rhr' | 'stress' | 'score' | 'bbHigh'; up: boolean; least: number; f: (n: number) => string; a: string; b: string; say: (diff: string, more: boolean) => string };
  const past = (d: Health) => d.date <= today;
  const tests: Test[] = [
    { id: 'entreno-sueno', split: (d) => past(d) && prev(d) > 0, k: 'sleep', up: true, least: 12, f: show.min, a: 'Tras entrenar', b: 'Sin entrenar', say: (x, m) => `Duermes ${x} ${m ? 'más' : 'menos'} la noche después de entrenar` },
    { id: 'entreno-vfc', split: (d) => prev(d) > 0, k: 'hrv', up: true, least: 2, f: show.ms, a: 'Tras entrenar', b: 'Sin entrenar', say: (x, m) => `Tu VFC ${m ? 'sube' : 'baja'} ${x} la noche después de entrenar` },
    { id: 'duro-pulso', split: (d) => (prev(d) >= 60 ? true : prev(d) ? undefined : false), k: 'rhr', up: false, least: 2, f: show.ppm, a: 'Tras 1 h o más', b: 'Tras descansar', say: (x, m) => `Tu pulso en reposo ${m ? 'sube' : 'baja'} ${x} el día después de un entreno de una hora o más` },
    { id: 'pronto-nota', split: (d) => { const h = bed(d); return h === undefined ? undefined : h <= 23.5; }, k: 'score', up: true, least: 4, f: show.pt, a: 'Antes de las 23:30', b: 'Más tarde', say: (x, m) => `Tu nota de sueño es ${x} puntos ${m ? 'mejor' : 'peor'} si te duermes antes de las 23:30` },
    { id: 'sueno-energia', split: (d) => (d.sleep === undefined ? undefined : d.sleep >= 420), k: 'bbHigh', up: true, least: 5, f: show.pt, a: '7 h o más', b: 'Menos de 7 h', say: (x, m) => `Empiezas el día con ${x} puntos ${m ? 'más' : 'menos'} de energía si duermes 7 horas` },
    { id: 'sueno-estres', split: (d) => (d.sleep === undefined || d.date === today ? undefined : d.sleep >= 420), k: 'stress', up: false, least: 3, f: show.pt, a: '7 h o más', b: 'Menos de 7 h', say: (x, m) => `Tienes ${x} puntos ${m ? 'más' : 'menos'} de estrés los días que duermes 7 horas` },
  ];
  const found: (Link & { t: number })[] = [];
  let ready = 0;
  for (const x of tests) {
    const a: number[] = [], b: number[] = [];
    for (const d of days) { const v = d[x.k], s = v === undefined ? undefined : x.split(d); if (s !== undefined) (s ? a : b).push(v!); }
    if (a.length < LINK_DAYS || b.length < LINK_DAYS) continue;
    ready++;
    const diff = mean(a) - mean(b), se = Math.sqrt(vari(a) / a.length + vari(b) / b.length);
    if (Math.abs(diff) < x.least || Math.abs(diff) < 2 * se) continue;
    found.push({ id: x.id, good: diff > 0 === x.up, text: x.say(x.f(Math.abs(diff)), diff > 0), t: se ? Math.abs(diff) / se : 99,
      a: { label: x.a, value: x.f(mean(a)), n: a.length, v: mean(a) }, b: { label: x.b, value: x.f(mean(b)), n: b.length, v: mean(b) } });
  }
  return { found: found.sort((p, q) => q.t - p.t).map(({ t, ...l }) => l), tried: tests.length, ready };
}

// ---------- Resumen del domingo ----------

export interface Sunday { from: string; done: number; min: number; prevMin: number; best: string[]; next: { date: string; items: Workout[] }[]; planned: boolean }
/** Lo mejor de la semana y lo que viene. Sale el domingo y se queda el lunes. */
export function sundaySummary(doc: Doc, today: string): Sunday | null {
  const wd = at(today).getDay();
  if (wd > 1) return null;
  const from = wd ? addDays(today, -7) : monday(today), to = addDays(from, 6), all = trainedDays(doc);
  const inWeek = (d: string, a = from) => d >= a && d <= addDays(a, 6);
  const sum = (a: string) => [...all].filter(([d]) => inWeek(d, a)).reduce((n, [, m]) => n + m, 0);
  const best: string[] = [], hs = healthDays(doc).filter((d) => inWeek(d.date));
  for (const s of strength(doc)) for (const d of s.days) if (inWeek(d.date) && recordOn(doc, d.date, s.name)) best.push(`🏆 Récord en ${s.name}: ${liftText(d)}`);
  const r = running(doc);
  if (r.best5 && r.k5.length > 1 && inWeek(r.best5.date)) best.push(`🏁 Tu mejor 5 km: ${raceTime(r.best5.secs)}`);
  const far = hs.flatMap((d) => (d.acts ?? []).filter((a) => sportOfAct(a.type) === 'carrera' && a.km)).sort((a, b) => b.km! - a.km!)[0];
  if (far) best.push(`🏃 Carrera más larga: ${actText(far)}`);
  const night = hs.filter((d) => d.score).sort((a, b) => b.score! - a.score!)[0];
  if (night) best.push(`😴 Mejor noche: ${dayText(night.date)}, ${hm(night.sleep!)}, nota ${night.score}`);
  const st = weekStreak(doc, to);
  if (st.now > 1) best.push(`🔥 ${st.now} semanas seguidas entrenando`);
  const next = Array.from({ length: 7 }, (_, i) => addDays(to, i + 1)).map((date) => ({ date, items: workoutsOn(doc, date) }));
  return { from, done: [...all.keys()].filter((d) => inWeek(d)).length, min: sum(from), prevMin: sum(addDays(from, -7)), best, next, planned: next.some((d) => d.items.length > 0) };
}

// ---------- El entrenador (un chat de Claude) ----------

export interface CoachNote { text: string; date: string }
export const coachNote = (doc: Doc): CoachNote | undefined => { const r = doc.settings?.entrenador as any; return r && !r._del && r.text ? r : undefined; };
export const setCoachNote = (text: string, date: string) => transact('Mensaje del entrenador', (tx) => (text.trim() ? tx.put('settings', { id: 'entrenador', text: text.trim(), date } as any) : getDoc().settings?.entrenador && tx.remove('settings', 'entrenador')));

const COACH = `Eres mi entrenador. Hablamos en español, claro y sin rodeos. Mis datos están abajo; si falta algo para decidir (una molestia, el tiempo que tengo), pregúntamelo antes.
Cómo trabajas:
- Me dices cómo voy y qué ajustar, mirando mis entrenos, mis pesos, mis tiempos y cómo me recupero. No inventes datos ni hagas de médico: si hay dolor o algo raro, que lo vea un profesional.
- Antes de cambiar mi plan, me lo enseñas. Cuando te diga que sí, me das un único bloque de código con las órdenes, y así entra en mi app:
{"cuaderno-acciones":1,"acciones":[
 {"tipo":"entreno","fecha":"AAAA-MM-DD","deporte":"gym|series|carrera|carrera larga|boxeo|comba|bici|abierto|descanso","titulo":"Series 5 × 1 km","detalle":"Calentar 10 min\\n5 × 1 km a 5:20, 2 min suave\\nEnfriar 10 min"},
 {"tipo":"entreno","fecha":"AAAA-MM-DD","deporte":"gym","mover":"AAAA-MM-DD"},
 {"tipo":"entreno","fecha":"AAAA-MM-DD","deporte":"gym","borrar":true},
 {"tipo":"rutina","nombre":"Full body A","ejercicios":["Jalón neutro 2x6-8 RIR1","Prensa 3x7-9 RIR1"]},
 {"tipo":"objetivo","cinco":"25:00"},
 {"tipo":"entrenador","texto":"Lo importante de esta semana, en dos o tres frases"}
]}
- Hay un entreno por día y deporte: si repites los dos, lo cambia. No toques lo que ya está hecho. En los de gym, el título es el nombre de la rutina. «rutina» cambia la rutina entera: pon todos los ejercicios.
- Acaba siempre el bloque con «entrenador»: es lo que veré en la app.
- Si en este chat tienes acceso a mi Google Drive, lee antes «cuaderno.json» (siempre lo más nuevo, y solo «workouts», «health» y lo de «settings» que empieza por rutina_, peso_, marca5k_, habito_, objetivo-5k y entrenador; el resto es del cole y no hace falta mirarlo) y, cuando te diga que sí, guarda el bloque como archivo .json en la carpeta «Cuaderno del profesor – Claude»: la app lo aplica sola. Nunca cambies cuaderno.json. Si no tienes acceso, dame el bloque y lo pego yo.
- Si tienes un conector que escribe en mi Garmin (por ejemplo, Daash), después de mi sí ofréceme mandar también esos entrenos al reloj, con sus pasos y en su día. Mira antes lo que ya hay para no repetirlos, y no borres nada de Garmin sin preguntarme.`;

const wText = (w: Workout) => `${[workoutText(w).label, workoutText(w).extra].filter(Boolean).join(' · ')}${w.done ? ' ✓ hecho' : ''}${w.detail && !w.done ? ` (${w.detail.replace(/\n/g, '; ')})` : ''}`;

/** Lo que se pega en el chat del entrenador: cómo trabajar y sus datos de entreno (y, si quiere, los de salud). Nada del cole. */
export function coachText(doc: Doc, today: string, withHealth: boolean): string {
  const out = [COACH, '', `HOY ES ${at(today).toLocaleDateString('es-ES', { weekday: 'long' })} ${today}.`];
  const add = (title: string, lines: string[]) => { if (lines.length) out.push('', `${title}:`, ...lines.map((l) => `- ${l}`)); };
  const r = running(doc), days = healthDays(doc), t = trainedDays(doc);
  add('MIS OBJETIVOS', [r.goal ? `5 km en ${raceTime(r.goal)}` : '', ...habits(doc).filter((h) => /entren|gym|gimnasio|corr|dorm|estir/i.test(h.name)).map((h) => `${h.name}${h.times && h.per !== 'dia' ? ` (${h.times} días a la ${h.per})` : ''}`)].filter(Boolean));
  add('MIS MARCAS', [r.best5 ? `5 km: ${raceTime(r.best5.secs)} (${r.best5.date})` : '', r.best1 ? `1 km: ${raceTime(r.best1.secs)} (${r.best1.date})` : '', r.longest ? `Carrera más larga: ${dec(r.longest.km)} km (${r.longest.date})` : '',
    `Racha: ${weekStreak(doc, today).now} semanas con ${STREAK_DAYS} días o más de entreno`].filter(Boolean));
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => addDays(today, a + i));
  add('ÚLTIMAS DOS SEMANAS', span(-14, 0).flatMap((d) => {
    const ws = workoutsOn(doc, d), acts = (days.find((x) => x.date === d)?.acts ?? []).filter((a) => a.min >= 8);
    if (!ws.length && !acts.length) return [];
    return [`${d}: ${[ws.map(wText).join(' + '), acts.map((a) => `reloj: ${actLabel(a)} ${actText(a)}${a.hr && withHealth ? `, pulso medio ${a.hr}` : ''}`).join(' + ')].filter(Boolean).join(' | ')}`];
  }));
  add('LO QUE TENGO PREVISTO', span(1, 14).flatMap((d) => (workoutsOn(doc, d).length ? [`${d}: ${workoutsOn(doc, d).map(wText).join(' + ')}`] : [])));
  add('MINUTOS POR SEMANA', Array.from({ length: 6 }, (_, i) => addDays(monday(today), -7 * (5 - i))).map((m) => `semana del ${m}: ${[...t].filter(([d]) => d >= m && d <= addDays(m, 6)).reduce((n, [, x]) => n + x, 0)} min`));
  add('MIS RUTINAS', routines(doc).map((x) => `${x.name}: ${exercisesText(x.ex).replace(/\n/g, '; ')}`));
  add('MIS PESOS (último y mejor)', strength(doc).slice(0, 30).map((s) => `${s.name}: ${liftText(s.last)} el ${s.last.date}; mejor ${liftText(s.best)}`));
  if (withHealth && days.length) add('CÓMO ME RECUPERO (última semana; entre paréntesis, lo normal en mí)', (['sleep', 'hrv', 'rhr', 'stress'] as const).flatMap((k) => {
    const l = days.filter((d) => d.date > addDays(today, -7) && d[k] !== undefined).map((d) => d[k]!), u = usual(days, k, addDays(today, -6));
    const f = (n: number) => (k === 'sleep' ? hm(n) : `${Math.round(n)}${k === 'hrv' ? ' ms' : k === 'rhr' ? ' ppm' : ' de 100'}`);
    return l.length ? [`${{ sleep: 'Sueño', hrv: 'VFC', rhr: 'Pulso en reposo', stress: 'Estrés' }[k]}: ${f(mean(l))}${u === undefined ? '' : ` (${f(u)})`}`] : [];
  }));
  return out.join('\n');
}
