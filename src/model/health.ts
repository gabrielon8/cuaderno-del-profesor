// Mi día › «Yo»: cómo está el maestro según su reloj. Lee la API personal oficial de Garmin (solo lectura) y resume.
// La clave se queda en el móvil (localStorage): nunca va al cuaderno, a Drive ni a las copias.
// Garmin prohíbe usar esta API para uso comercial: es solo para el propio maestro.
import { live } from './grading';
import { sportInfo, workoutsOn, workoutText } from './midia';
import { addDays } from './planner';
import { getDoc, transact } from './store';
import type { Doc, Health, HealthAct, Sport, Workout } from './types';

const BASE = 'https://personal.connectapi.garmin.com';
export const GARMIN_KEYS_URL = 'https://connect.garmin.com/app/settings/personalApiToken';

// ---------- Hablar con Garmin ----------

export type Http = (o: { url: string; method: 'GET' | 'POST'; headers: Record<string, string> }) => Promise<{ status: number; data: any }>;
export class GarminError extends Error { constructor(message: string, readonly badKey = false) { super(message); } }

/** Cambia la clave por un permiso de 24 horas. */
export async function garminToken(http: Http, key: string): Promise<{ token: string; until: number }> {
  const r = await http({ url: `${BASE}/personalapitoken-service/personal-api/personal-api-key/token`, method: 'POST', headers: { Authorization: `ApiKey ${key.trim()}`, Accept: '*/*' } });
  const html = typeof r.data === 'string' && /^\s*</.test(r.data);
  if (r.status === 401 || (r.status === 403 && !html)) throw new GarminError('Garmin no acepta la clave. Puede estar mal copiada o haber caducado: crea otra y pégala.', true);
  if (r.status === 429) throw new GarminError('Garmin pide esperar un poco. Prueba dentro de unos minutos.');
  const token = typeof r.data === 'string' ? r.data.trim().replace(/^"|"$/g, '') : '';
  if (r.status >= 300 || !token || html) throw new GarminError(`Garmin no ha contestado bien (${r.status}). Prueba más tarde.`);
  let until = Date.now() + 12 * 3600e3;
  try {
    const exp = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp;
    if (Number(exp) > 0) until = Number(exp) * 1000;
  } catch { /* no dice cuándo caduca */ }
  return { token, until };
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const pos = (v: unknown) => { const n = num(v); return n && n > 0 ? Math.round(n) : undefined; };
const mins = (sec: unknown) => { const n = num(sec); return n === undefined || n < 0 ? undefined : Math.round(n / 60); };
/** Hora local de Garmin: texto «2027-01-11T23:10:00.0» o milisegundos ya en hora local. */
const hhmm = (v: unknown) => (typeof v === 'number' ? new Date(v).toISOString().slice(11, 16) : /[T ](\d\d:\d\d)/.exec(String(v ?? ''))?.[1]);
const list = (v: any, key?: string): any[] => (Array.isArray(v) ? v : key && Array.isArray(v?.[key]) ? v[key] : []);

type Part = Partial<Health> & { date: string };

export function fromSummaries(v: any): Part[] {
  return list(v, 'data').filter((d) => d?.calendarDate).map((d) => ({
    date: d.calendarDate, steps: num(d.movement?.steps?.value), stepGoal: pos(d.movement?.steps?.goal), rhr: pos(d.heartRate?.restingValue),
    bb: pos(d.bodyBattery?.latestValue), bbHigh: pos(d.bodyBattery?.maxValue), bbLow: pos(d.bodyBattery?.minValue), stress: pos(d.stress?.avgLevel),
    intense: d.intensityMinutes ? (num(d.intensityMinutes.moderate) ?? 0) + 2 * (num(d.intensityMinutes.vigorous) ?? 0) : undefined,
  }));
}
export function fromSleep(v: any): Part[] {
  return list(v).filter((d) => d?.calendarDate && num(d.sleepTimeSeconds)! > 0).map((d) => ({
    date: d.calendarDate, sleep: mins(d.sleepTimeSeconds), deep: mins(d.deepSleepSeconds), light: mins(d.lightSleepSeconds), rem: mins(d.remSleepSeconds),
    awake: mins(d.awakeSleepSeconds), score: pos(d.sleepScores?.overall?.value), need: pos(d.sleepNeed?.actual ?? d.sleepNeed?.baseline),
    bed: hhmm(d.sleepStartTimestampLocal), wake: hhmm(d.sleepEndTimestampLocal),
  }));
}
export function fromHrv(v: any): Part[] {
  return list(v, 'hrvSummaries').filter((d) => d?.calendarDate && pos(d.lastNightAvg)).map((d) => ({
    date: d.calendarDate, hrv: pos(d.lastNightAvg), hrvLow: pos(d.baseline?.balancedLow), hrvHigh: pos(d.baseline?.balancedUpper), hrvStatus: d.status || undefined,
  }));
}
export function fromActivities(v: any): Part[] {
  const by = new Map<string, HealthAct[]>();
  for (const a of list(v)) {
    const date = String(a?.startTimeLocal ?? '').slice(0, 10);
    if (!a?.activityId || !/^\d{4}-\d\d-\d\d$/.test(date)) continue;
    const m = num(a.distance);
    const sets = list(a.summarizedExerciseSets).filter((x) => x?.category && pos(x.sets)).map((x) => ({ c: String(x.category), s: pos(x.sets)!, r: pos(x.reps), kg: pos(x.maxWeight) ? Math.round(x.maxWeight / 100) / 10 : undefined }));
    const act: HealthAct = {
      id: String(a.activityId), type: a.activityType?.typeKey ?? 'other', name: a.activityName || undefined, start: hhmm(a.startTimeLocal) ?? '',
      min: Math.round((num(a.duration) ?? 0) / 60), km: m && m > 100 ? Math.round(m / 10) / 100 : undefined, hr: pos(a.averageHR), kcal: pos(a.calories),
      load: pos(a.activityTrainingLoad), vo2: pos(a.vO2MaxValue),
      k1: pos(a.fastestSplit_1000), k5: pos(a.fastestSplit_5000),
      sets: sets.length ? sets : undefined,
    };
    by.set(date, [...(by.get(date) ?? []), JSON.parse(JSON.stringify(act))]);
  }
  return [...by].map(([date, acts]) => ({ date, acts: acts.sort((x, y) => x.start.localeCompare(y.start)) }));
}

/** Tramos de días que Garmin acepta de una vez. */
export function windows(from: string, to: string, days = 28): [string, string][] {
  const out: [string, string][] = [];
  for (let a = from; a <= to; a = addDays(a, days)) { const b = addDays(a, days - 1); out.push([a, b < to ? b : to]); }
  return out;
}

/** Pide a Garmin esos días (los entrenos, desde `actsFrom`: la primera vez, un año). Si falla una parte, se queda con el resto y lo dice. */
export async function fetchHealth(http: Http, token: string, from: string, to: string, actsFrom = from): Promise<{ parts: Part[]; failed: string[] }> {
  const get = async (path: string) => {
    const r = await http({ url: BASE + path, method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    if (r.status === 401) throw new GarminError('El permiso de Garmin ha caducado. Pulsa «Actualizar» otra vez.', true);
    if (r.status === 429) throw new GarminError('Garmin pide esperar un poco. Prueba dentro de unos minutos.');
    if (r.status === 204) return null;
    if (r.status >= 300) throw new Error(String(r.status));
    return typeof r.data === 'string' && r.data ? JSON.parse(r.data) : r.data;
  };
  const jobs: [string, (a: string, b: string) => string, (v: any) => Part[]][] = [
    ['el día', (a, b) => `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`, fromSummaries],
    ['el sueño', (a, b) => `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`, fromSleep],
    ['la VFC', (a, b) => `/hrv-service/hrv/daily/${a}/${b}`, fromHrv],
    ['los entrenos', (a, b) => `/activitylist-service/activities/search/activities?start=0&limit=99&startDate=${a}&endDate=${b}`, fromActivities],
  ];
  const parts: Part[] = [], failed: string[] = [];
  for (const [name, path, read] of jobs) for (const [a, b] of read === fromActivities ? windows(actsFrom, to, 91) : windows(from, to)) {
    try { parts.push(...read(await get(path(a, b)))); } catch (e) {
      if (e instanceof GarminError) throw e;
      if (!failed.includes(name)) failed.push(name);
    }
  }
  return { parts, failed };
}

// ---------- Guardar, y marcar los entrenos hechos ----------

const LABEL: Record<string, string> = {
  hiking: 'Senderismo', walking: 'Caminar', paddelball: 'Pádel', padel: 'Pádel', tennis: 'Tenis', soccer: 'Fútbol', yoga: 'Yoga', pilates: 'Pilates', lap_swimming: 'Nadar',
  open_water_swimming: 'Nadar', strength_training: 'Gym', jump_rope: 'Comba', boxing: 'Boxeo', mixed_martial_arts: 'Artes marciales', indoor_cardio: 'Cardio', elliptical: 'Elíptica', hiit: 'HIIT',
};
export function sportOfAct(type: string): Sport {
  if (/running|^run/.test(type)) return 'carrera';
  if (/cycling|biking|^ride/.test(type)) return 'bici';
  return ({ strength_training: 'gym', jump_rope: 'comba', boxing: 'boxeo', kickboxing: 'boxeo', soccer: 'futbol' } as Record<string, Sport>)[type] ?? 'otro';
}
export const actIcon = (type: string) => ({ hiking: '🥾', walking: '🚶', paddelball: '🎾', padel: '🎾', tennis: '🎾', yoga: '🧘', lap_swimming: '🏊', open_water_swimming: '🏊' } as Record<string, string>)[type] ?? sportInfo(sportOfAct(type)).icon;
export const actLabel = (a: HealthAct) => { const s = sportOfAct(a.type); return LABEL[a.type] ?? (s === 'otro' ? a.name || 'Entreno' : sportInfo(s).label); };
export const hm = (min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
export const dec = (n: number, d = 1) => n.toLocaleString('es-ES', { maximumFractionDigits: d });
export const actText = (a: Pick<HealthAct, 'km' | 'min'>) => [a.km ? `${dec(a.km)} km` : '', hm(a.min)].filter(Boolean).join(' · ');

const family = (s: Sport) => (s === 'series' || s === 'larga' ? 'carrera' : s);
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Un entreno nuevo del reloj: marca el que tocaba, rellena el «Abierto» o lo apunta. Caminar solo rellena. */
function applyAct(doc: Doc, date: string, a: HealthAct, put: (w: Workout) => void): boolean {
  if (a.min < 8) return false;
  const sport = sportOfAct(a.type), label = actLabel(a);
  const title = sport === 'otro' ? `${label} ${actText(a)}` : actText(a);
  const day = workoutsOn(doc, date);
  const same = day.filter((w) => family(w.sport) === family(sport) && (sport !== 'otro' || fold(w.title ?? '').includes(fold(label).slice(0, 5))));
  if (same.some((w) => w.done)) return false; // ya estaba apuntado
  if (same.length) { put({ ...same[0], done: true }); return true; }
  const open = day.find((w) => w.sport === 'abierto' && !w.done);
  if (open) { put({ ...open, sport, title, done: true }); return true; }
  if (a.type === 'walking') return false;
  put({ id: `wo_g${a.id}`, date, sport, title, done: true } as Workout);
  return true;
}

const strip = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o));

/** Guarda lo leído. Los entrenos que no se habían visto (de la última semana) se marcan en «Tu semana». */
export function saveHealth(parts: Part[], today: string): { days: number; trained: number } {
  const by = new Map<string, Part>();
  for (const p of parts) by.set(p.date, { ...by.get(p.date), ...strip(p) });
  let days = 0, trained = 0;
  transact('Datos del reloj', (tx) => {
    for (const [date, p] of by) {
      const id = `h_${date}`;
      const old = getDoc().health?.[id];
      const { _ts, _dev, _del, at, ...before } = (old && !old._del ? old : {}) as Partial<Health>;
      const next = { ...before, ...p, id };
      const seen = new Set((before.acts ?? []).map((a) => a.id));
      if (date >= addDays(today, -6)) for (const a of p.acts ?? []) if (!seen.has(a.id) && applyAct(getDoc(), date, a, (w) => tx.put('workouts', strip(w)))) trained++;
      if (sameJson(next, before)) continue;
      tx.put('health', { ...next, at: Date.now() } as Health);
      days++;
    }
  }, { auto: true });
  return { days, trained };
}
const sameJson = (a: object, b: object) => { const k = (o: object) => JSON.stringify(Object.entries(o).sort(([x], [y]) => x.localeCompare(y))); return k(a) === k(b); };

// ---------- Leerlo ----------

export const healthDays = (doc: Doc): Health[] => live(doc.health ?? {}).sort((a, b) => a.date.localeCompare(b.date));
export type Metric = 'sleep' | 'hrv' | 'rhr' | 'stress' | 'steps';

const median = (l: number[]) => { const s = [...l].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/** Lo normal en él: la mediana de los 28 días anteriores (hacen falta 7). */
export function usual(days: Health[], k: Metric, date: string): number | undefined {
  const l = days.filter((d) => d.date < date && d.date >= addDays(date, -28)).map((d) => d[k]).filter((x): x is number => x !== undefined);
  return l.length >= 7 ? median(l) : undefined;
}

export interface Reading { level: 'bien' | 'normal' | 'suave' | 'sin'; title: string; text: string; signs: { ok: boolean; text: string }[] }

/** «Cómo estás hoy»: reglas sencillas con el sueño, la VFC y el pulso de esta noche. Orientativo, no es un consejo médico. */
export function reading(doc: Doc, date: string): Reading {
  const days = healthDays(doc), d = days.find((x) => x.date === date);
  const signs: Reading['signs'] = [];
  if (d?.sleep) {
    const short = d.sleep < 390, poor = d.score !== undefined && d.score < 60;
    signs.push({ ok: !short && !poor, text: short ? `Dormiste poco: ${hm(d.sleep)}` : poor ? 'Dormiste mal' : `Dormiste ${hm(d.sleep)}` });
  }
  if (d?.hrv && d.hrvLow) signs.push({ ok: d.hrv >= d.hrvLow, text: d.hrv < d.hrvLow ? 'VFC baja' : 'VFC en tu rango' });
  const base = usual(days, 'rhr', date);
  if (d?.rhr && base) signs.push({ ok: d.rhr < base + 4, text: d.rhr >= base + 4 ? `Pulso ${Math.round(d.rhr - base)} por encima de lo tuyo` : 'Pulso normal' });
  if (!signs.length) return { level: 'sin', title: 'Aún no hay datos de esta noche', text: 'Sincroniza el reloj con Garmin Connect y pulsa Actualizar.', signs };
  const bad = signs.filter((s) => !s.ok).length;
  const did = (d?.acts ?? []).filter((a) => a.type !== 'walking' && a.min >= 8).map((a) => `${actLabel(a)} ${actText(a)}`).join(' y ');
  const next = workoutsOn(doc, date).find((w) => !w.done && w.sport !== 'descanso' && w.sport !== 'abierto');
  const what = next ? [workoutText(next).label, workoutText(next).extra].filter(Boolean).join(' · ') : '';
  if (did) return { level: bad >= 2 ? 'suave' : bad ? 'normal' : 'bien', title: '¡Entreno hecho!', text: `${did}. ${bad ? 'Hoy toca recuperar bien.' : 'Buen trabajo.'}`, signs };
  if (bad >= 2) return { level: 'suave', title: 'Hoy, mejor suave', text: what ? `Te toca ${what}: hazlo tranquilo o pásalo a otro día.` : 'Buen día para descansar o moverte sin apretar.', signs };
  if (bad) return { level: 'normal', title: 'Vas bien, sin pasarte', text: what ? `Te toca ${what}. Escucha al cuerpo.` : 'Día normal: haz lo que te apetezca.', signs };
  return { level: 'bien', title: 'Estás a tope', text: what ? `Buen día para ${what}.` : 'Buen día para entrenar fuerte, si te apetece.', signs };
}

export interface Week { days: { date: string; acts: HealthAct[]; min: number }[]; count: number; min: number; run: number; km: number }
/** La semana (lunes a domingo) según el reloj. Los paseos no cuentan como entreno. */
export function weekOf(doc: Doc, mondayDate: string): Week {
  const by = new Map(healthDays(doc).map((d) => [d.date, d]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mondayDate, i), acts = (by.get(date)?.acts ?? []).filter((a) => a.type !== 'walking' && a.min >= 8);
    return { date, acts, min: acts.reduce((n, a) => n + a.min, 0) };
  });
  const all = days.flatMap((d) => d.acts), sum = (l: HealthAct[], k: 'min' | 'km') => l.reduce((n, a) => n + (a[k] ?? 0), 0);
  return { days, count: all.length, min: sum(all, 'min'), run: sum(all.filter((a) => sportOfAct(a.type) === 'carrera'), 'km'), km: sum(all, 'km') };
}
export const lastVo2 = (doc: Doc) => healthDays(doc).flatMap((d) => d.acts ?? []).filter((a) => a.vo2).at(-1)?.vo2;
