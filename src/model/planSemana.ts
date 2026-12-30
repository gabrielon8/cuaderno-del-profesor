// «Proponer mi semana»: un plan con reglas fijas, sin Claude ni internet. Solo rellena días libres y no toca lo que ya hay.
import { running, strength, trainedDays } from './entreno';
import { live } from './grading';
import { dec, healthDays, sportOfAct, usual } from './health';
import { monday, workoutsOn } from './midia';
import { addDays, weekday } from './planner';
import { routineFor, routines, type Exercise, type Routine } from './rutinas';
import { transact } from './store';
import type { Doc, Sport, Workout } from './types';
import { raceTime } from './vida';

/** Días que puede (1 lunes … 7 domingo), cuántos de cada y a qué hora avisa el domingo. */
export interface PlanPrefs { days: number[]; gym: number; run: number; at: string; notify: boolean }
const PREFS = 'plan-semana';
export const DEFAULT_PREFS: PlanPrefs = { days: [1, 2, 4, 6, 7], gym: 3, run: 2, at: '19:00', notify: true };
export function planPrefs(doc: Doc): PlanPrefs {
  const r = doc.settings?.[PREFS] as any;
  if (!r || r._del) return DEFAULT_PREFS;
  return { ...DEFAULT_PREFS, ...Object.fromEntries(Object.keys(DEFAULT_PREFS).filter((k) => r[k] !== undefined).map((k) => [k, r[k]])) };
}
export const savePlanPrefs = (p: PlanPrefs) => transact('Mis días de entreno', (tx) => tx.put('settings', { id: PREFS, ...p } as any));

// ---------- Qué peso toca ----------

const topReps = (e: Pick<Exercise, 'reps'>) => Number(e.reps.split('-').at(-1)) || 0;
/** El peso de hoy: sube un poco si la última vez salieron todas las series con las repeticiones de arriba; si no, repite. */
export function nextWeight(doc: Doc, e: Exercise, date: string): { kg: number; up: boolean } | null {
  const k = (s: string) => s.toLowerCase().trim();
  const last = strength(doc).find((s) => k(s.name) === k(e.n))?.days.filter((d) => d.date < date).at(-1);
  if (!last || !topReps(e)) return null;
  const raw = (live(doc.settings as any) as any[]).find((r) => r.id.startsWith('peso_') && r.date === last.date && k(r.ex) === k(e.n));
  const reps = String(raw?.text ?? '').split('·').map((x) => Number(x.match(/[x×*]\s*(\d+)/i)?.[1] ?? 0)).filter(Boolean);
  const up = reps.length >= e.series && reps.every((r) => r >= topReps(e));
  return { kg: up ? last.kg + (last.kg < 15 ? 1 : last.kg < 100 ? 2.5 : 5) : last.kg, up };
}

// ---------- Carrera ----------

/** De menos a más. Los nombres son fijos, para que coincidan con los entrenos guardados en Garmin. */
export const SERIES: { title: string; faster: number; rest: string }[] = [
  { title: '6 × 400 m', faster: 25, rest: '1 min 30 s' }, { title: '5 × 600 m', faster: 18, rest: '2 min' }, { title: '4 × 800 m', faster: 13, rest: '2 min' },
  { title: '4 × 1 km', faster: 8, rest: '2 min' }, { title: '5 × 1 km', faster: 6, rest: '2 min' },
];
/** «6x400», «6 × 400 m», «4 x 1 km» → «6x400», «4x1000». */
const shape = (s: string) => { const m = s.toLowerCase().match(/(\d+)\s*[x×]\s*(\d+)\s*(km|k)?/); return m ? `${m[1]}x${m[3] || Number(m[2]) < 20 ? Number(m[2]) * 1000 : m[2]}` : ''; };
const per = (secs: number) => `${raceTime(Math.round(secs / 5) * 5)} min/km`;

function seriesFor(doc: Doc, from: string, soft: boolean) {
  const past = live(doc.workouts).filter((w) => w.sport === 'series' && w.date < from && w.date >= addDays(from, -42)).sort((a, b) => b.date.localeCompare(a.date));
  const at = (w?: Workout) => SERIES.findIndex((s) => shape(w?.title ?? '') === shape(s.title));
  const last = past.find((w) => at(w) >= 0), i = at(last);
  // Sube un escalón si hizo el anterior; si no, lo repite. En semana suave, uno menos.
  const step = Math.max(0, Math.min(SERIES.length - 1, i < 0 ? 0 : soft ? i - 1 : last!.done ? i + 1 : i)), s = SERIES[step];
  const best = running(doc).best5, pace = best && best.secs / 5;
  return { title: s.title, detail: `Calentar 10 min suave\n${s.title}${pace ? ` a ${per(pace - s.faster)}` : ' fuerte, sin llegar al máximo'}, ${s.rest} suave entre series\nEnfriar 10 min` };
}
function longFor(doc: Doc, from: string, soft: boolean) {
  const runs = healthDays(doc).filter((d) => d.date < from && d.date >= addDays(from, -28)).flatMap((d) => (d.acts ?? []).filter((a) => sportOfAct(a.type) === 'carrera').map((a) => a.km ?? 0));
  const said = live(doc.workouts).filter((w) => w.done && (w.sport === 'larga' || w.sport === 'carrera') && w.date < from && w.date >= addDays(from, -28)).map((w) => Number((w.title ?? '').match(/(\d+(?:[.,]\d+)?)\s*km/)?.[1]?.replace(',', '.') ?? 0));
  const max = Math.max(0, ...runs, ...said), km = max ? Math.max(3, Math.min(10, Math.floor((soft ? max * 0.8 : max * 1.1) * 2) / 2)) : 5;
  return { title: `${dec(km)} km`, detail: `${dec(km)} km suaves${easy(doc)}` };
}
const easy = (doc: Doc) => { const b = running(doc).best5; return `, a un ritmo en el que puedas hablar${b ? ` (unos ${per(b.secs / 5 + 80)})` : ''}`; };

// ---------- Semana suave ----------

/** Por qué toca aflojar: cuatro semanas seguidas apretando, o dos señales malas de recuperación en la última semana. */
export function softReason(doc: Doc, from: string, today: string): string | null {
  const t = trainedDays(doc), full = (m: string) => [...t.keys()].filter((d) => d >= m && d <= addDays(m, 6)).length >= 3;
  let n = 0;
  for (let m = addDays(from, -7); n < 52 && full(m); m = addDays(m, -7)) n++;
  if (n && n % 4 === 3) return 'Llevas tres semanas seguidas apretando: esta toca aflojar.';
  const all = healthDays(doc), l = all.filter((d) => d.date > addDays(today, -7) && d.date <= today);
  const avg = (k: 'sleep' | 'rhr') => { const v = l.map((d) => d[k]).filter((x): x is number => x !== undefined); return v.length >= 4 ? v.reduce((a, b) => a + b, 0) / v.length : undefined; };
  const base = usual(all, 'rhr', addDays(today, -6)), sleep = avg('sleep'), rhr = avg('rhr');
  const bad = [sleep !== undefined && sleep < 390 ? 'has dormido poco' : '', l.filter((d) => d.hrv && d.hrvLow && d.hrv < d.hrvLow).length >= 3 ? 'tu VFC está baja' : '', rhr !== undefined && base && rhr >= base + 3 ? 'tu pulso está alto' : ''].filter(Boolean);
  return bad.length >= 2 ? `Esta semana, más suave: ${bad.join(' y ')}.` : null;
}

// ---------- El plan ----------

export interface PlanItem { date: string; sport: Sport; title: string; detail?: string }
export interface Plan { from: string; items: PlanItem[]; soft: string | null; notes: string[]; ups: string[] }
type Kind = 'gym' | 'series' | 'larga' | 'carrera';
const isRun = (s: Sport) => s === 'series' || s === 'larga' || s === 'carrera';

/** Reparte los entrenos por los días libres: gym y carrera fuerte separados, y la larga hacia el fin de semana. */
function spread(kinds: Kind[], free: number[], fixed: Map<number, Sport>): Map<number, Kind> {
  let best = -Infinity, win = new Map<number, Kind>();
  const cost = (m: Map<number, Kind>) => {
    let c = 0, run = 0;
    for (let d = 1; d <= 7; d++) {
      const a: string | undefined = m.get(d) ?? fixed.get(d), b: string | undefined = d < 7 ? m.get(d + 1) ?? fixed.get(d + 1) : undefined;
      if (a === 'gym' && b === 'gym') c -= 4;
      if ((a === 'series' && b === 'larga') || (a === 'larga' && b === 'series')) c -= 4;
      if (a === 'gym' && (b === 'series' || b === 'larga')) c -= 1;
      if (m.get(d) === 'larga') c += d === 7 ? 2 : d === 6 ? 1.5 : 0;
      run = a && a !== 'descanso' ? run + 1 : 0;
      if (run > 2) c -= 0.6 * (run - 2);
    }
    return c;
  };
  const go = (i: number, left: Kind[], m: Map<number, Kind>) => {
    if (!left.length) { const c = cost(m); if (c > best) { best = c; win = new Map(m); } return; }
    if (free.length - i < left.length) return;
    for (const k of new Set(left)) { const rest = [...left]; rest.splice(rest.indexOf(k), 1); m.set(free[i], k); go(i + 1, rest, m); m.delete(free[i]); }
    go(i + 1, left, m);
  };
  go(0, kinds, new Map());
  return win;
}

/** Las rutinas, empezando por la que lleva más tiempo sin salir. */
function rotation(doc: Doc, from: string): Routine[] {
  const last = new Map<string, string>();
  for (const w of live(doc.workouts)) { const r = routineFor(doc, w); if (r && w.date < addDays(from, 7) && (w.date >= from || w.done) && w.date > (last.get(r.id) ?? '')) last.set(r.id, w.date); }
  return routines(doc).sort((a, b) => (last.get(a.id) ?? '').localeCompare(last.get(b.id) ?? '') || a.name.localeCompare(b.name));
}

export function proposeWeek(doc: Doc, from: string, today: string, prefs = planPrefs(doc)): Plan {
  const soft = softReason(doc, from, today), notes: string[] = [];
  const have = Array.from({ length: 7 }, (_, i) => ({ d: i + 1, ws: workoutsOn(doc, addDays(from, i)) })), all = have.flatMap((x) => x.ws);
  const fixed = new Map(have.filter((x) => x.ws.length).map((x) => [x.d, x.ws.find((w) => w.sport !== 'descanso')?.sport ?? 'descanso'] as [number, Sport]));
  const free = [...prefs.days].sort((a, b) => a - b).filter((d) => !fixed.has(d) && addDays(from, d - 1) >= today);
  let gym = Math.max(0, (soft ? Math.min(prefs.gym, 2) : prefs.gym) - all.filter((w) => w.sport === 'gym').length);
  let run = Math.max(0, prefs.run - all.filter((w) => isRun(w.sport)).length);
  if (all.length && free.length) notes.push('Respeto lo que ya tenías puesto y relleno el resto.');
  const want = gym + run;
  while (gym + run > free.length) { if (gym >= run && gym > 0) gym--; else run--; }
  if (gym + run < want && free.length) notes.push(`No caben todos en los días libres: faltan ${want - gym - run}.`);
  const hasRun = (s: Sport) => all.some((w) => w.sport === s);
  const order: Kind[] = [...(hasRun('series') ? [] : ['series' as const]), ...(hasRun('larga') ? [] : ['larga' as const]), 'carrera', 'carrera', 'carrera'];
  const kinds: Kind[] = [...Array<Kind>(gym).fill('gym'), ...order.slice(0, run)], rot = rotation(doc, from);
  let g = 0;
  const items = [...spread(kinds, free, fixed)].sort((a, b) => a[0] - b[0]).map(([d, k]): PlanItem => {
    const date = addDays(from, d - 1);
    if (k === 'gym') return { date, sport: 'gym', title: rot.length ? rot[g++ % rot.length].name : '', ...(soft ? { detail: 'Semana suave: una serie menos en cada ejercicio.' } : {}) };
    if (k === 'series') return { date, sport: 'series', ...seriesFor(doc, from, !!soft) };
    if (k === 'larga') return { date, sport: 'larga', ...longFor(doc, from, !!soft) };
    return { date, sport: 'carrera', title: '30 min suaves', detail: `30 min${easy(doc)}` };
  });
  const ups = soft ? [] : [...new Set(items.filter((x) => x.sport === 'gym').map((x) => x.title))].flatMap((n) => rot.find((r) => r.name === n)?.ex ?? [])
    .flatMap((e) => { const w = nextWeight(doc, e, from); return w?.up ? [`${e.n}: ${dec(w.kg)} kg`] : []; });
  return { from, items, soft, notes, ups: [...new Set(ups)] };
}

/** Guarda el plan de una vez (con ↶ se quita entero). */
export function acceptPlan(items: PlanItem[]) {
  transact('Plan de la semana', (tx) => items.forEach((x, i) => tx.put('workouts', { id: `wo_p_${x.date}_${i}`, ...Object.fromEntries(Object.entries(x).filter(([, v]) => v)) } as unknown as Workout)));
}

/** La semana que toca planear: la que se mira o, si es domingo o ya pasó, la que viene. */
export function planTarget(shown: string, today: string): string {
  const now = monday(today);
  return shown > now ? shown : weekday(today) === 7 || shown < now ? addDays(now, 7) : now;
}
