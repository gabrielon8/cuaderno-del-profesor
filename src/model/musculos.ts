// Mi día › «Yo»: qué músculos ha trabajado. Garmin no lo dice: sale de los ejercicios.
// Manda la rutina de la app (es lo que hizo de verdad); si ese día no hay, los ejercicios que registró el reloj.
// El cardio cuenta aparte y es aproximado.
import { actLabel, healthDays, sportOfAct } from './health';
import { workoutsOn } from './midia';
import { addDays } from './planner';
import { exercisesOn, routineFor, setsOn } from './rutinas';
import type { Doc, ExSet, Sport } from './types';

export const MUSCLES = {
  pecho: 'Pecho', espalda: 'Espalda', trapecio: 'Trapecio', hombro: 'Hombro', biceps: 'Bíceps', triceps: 'Tríceps', antebrazo: 'Antebrazo', abdomen: 'Abdomen',
  oblicuos: 'Oblicuos', lumbar: 'Lumbar', gluteo: 'Glúteo', cuadriceps: 'Cuádriceps', isquios: 'Isquios', gemelo: 'Gemelo',
} as const;
export type Muscle = keyof typeof MUSCLES;
/** Los que se echan de menos si llevan días sin trabajarse. */
const MAIN: Muscle[] = ['pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'cuadriceps', 'isquios', 'gluteo', 'gemelo', 'abdomen'];

/** Primero los que trabaja de lleno; después los que ayudan (cuentan media serie). */
type Hit = [Muscle[], Muscle[]];
const H = (main: string, help = ''): Hit => [main.split(' ') as Muscle[], (help ? help.split(' ') : []) as Muscle[]];

// El orden importa: gana la primera que encaja.
const NAMES: [RegExp, Hit][] = [
  [/curl.*(femoral|pierna)|nordic|femoral|isquio/, H('isquios')],
  [/muerto|rumano|buenos dias/, H('isquios gluteo', 'lumbar')],
  [/cuadriceps|sissy/, H('cuadriceps')],
  [/hip ?thrust|glute|puente|patada.*(polea|atras)|abduc/, H('gluteo', 'isquios')],
  [/gemelo|soleo|pantorrilla|talon/, H('gemelo')],
  [/prensa|hack|sentadilla|squat|zancada|bulgara|desplante|lunge|step ?up|pendulo/, H('cuadriceps', 'gluteo')],
  [/tricep|frances|patada|jm press|fondos.*banco|press cerrado|agarre cerrado.*(banca|press)/, H('triceps')],
  [/fondos|dips/, H('pecho triceps')],
  [/crunch|abdom|plancha|elevacion.*pierna|rueda|sit ?up|core|hollow/, H('abdomen')],
  [/\blateral|deltoid|pajaro|face ?pull|posterior/, H('hombro')],
  [/(press|empuje).*(hombro|militar|arnold|vertical)|militar|arnold|frontal/, H('hombro', 'triceps')],
  [/contractora|apertura|cruce|pec ?deck|flye/, H('pecho')],
  [/press|banca|flexion|pectoral|pecho/, H('pecho', 'triceps hombro')],
  [/encogimiento|shrug|trapecio/, H('trapecio')],
  [/pull ?over/, H('espalda')],
  [/jalon|dominada|chin ?up|pull ?up|remo|dorsal/, H('espalda', 'biceps')],
  [/muneca|antebrazo|farmer|granjero/, H('antebrazo')],
  [/curl|bicep|martillo|predicador|scott/, H('biceps')],
  [/hiperext|lumbar|superman/, H('lumbar', 'gluteo')],
  [/oblicuo|russian|giro|lenador|pallof/, H('oblicuos', 'abdomen')],
];
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const musclesOf = (exercise: string): Hit | undefined => NAMES.find(([re]) => re.test(fold(exercise)))?.[1];

/** Los tipos de ejercicio de Garmin: cómo se llaman y qué trabajan. */
const GARMIN: Record<string, [string, Hit?]> = {
  BENCHPRESS: ['Press de banca', H('pecho', 'triceps hombro')], CALFRAISE: ['Gemelo', H('gemelo')], CARRY: ['Paseo con peso', H('antebrazo', 'trapecio')],
  CHOP: ['Leñador', H('oblicuos', 'abdomen')], CORE: ['Core', H('abdomen')], CRUNCH: ['Crunch', H('abdomen')], CURL: ['Curl de bíceps', H('biceps')],
  DEADLIFT: ['Peso muerto', H('isquios gluteo', 'lumbar')], FLYE: ['Aperturas', H('pecho')], HIPRAISE: ['Hip thrust', H('gluteo', 'isquios')],
  HIPSTABILITY: ['Cadera', H('gluteo')], HIPSWING: ['Swing', H('gluteo isquios')], HYPEREXTENSION: ['Hiperextensión', H('lumbar', 'gluteo')],
  LATERALRAISE: ['Elevaciones laterales', H('hombro')], LEGCURL: ['Curl de isquios', H('isquios')], LEGRAISE: ['Elevación de piernas', H('abdomen')],
  LUNGE: ['Zancadas', H('cuadriceps gluteo')], OLYMPICLIFT: ['Levantamiento olímpico', H('gluteo cuadriceps', 'trapecio hombro')], PLANK: ['Plancha', H('abdomen')],
  PLYO: ['Saltos', H('cuadriceps gemelo')], PULLUP: ['Dominadas / jalón', H('espalda', 'biceps')], PUSHUP: ['Flexiones', H('pecho', 'triceps hombro')],
  ROW: ['Remo', H('espalda', 'biceps')], SHOULDERPRESS: ['Press de hombros', H('hombro', 'triceps')], SHOULDERSTABILITY: ['Hombro', H('hombro')],
  SHRUG: ['Encogimientos', H('trapecio')], SITUP: ['Abdominales', H('abdomen')], SQUAT: ['Sentadilla', H('cuadriceps', 'gluteo')],
  TRICEPSEXTENSION: ['Extensión de tríceps', H('triceps')], TOTALBODY: ['Cuerpo entero'], SUSPENSION: ['TRX'], SLED: ['Trineo', H('cuadriceps', 'gluteo')],
  INDOORROW: ['Remo', H('espalda', 'cuadriceps')], BATTLEROPE: ['Cuerdas', H('hombro')],
};
const cat = (c: string) => c.toUpperCase().replace(/[^A-Z]/g, '');
const SKIP = /^(WARMUP|UNKNOWN|CARDIO|RUN|BIKE|MOVE|POSE|)$/;
export const exSetLabel = (x: ExSet) => GARMIN[cat(x.c)]?.[0] ?? 'Ejercicio sin reconocer';
export const exSetText = (x: ExSet) => `${exSetLabel(x)} ${x.s}${x.r ? `×${Math.round(x.r / x.s)}` : ''}${x.kg ? ` · ${x.kg.toLocaleString('es-ES')} kg` : ''}`;

const CARDIO: Partial<Record<Sport, Muscle[]>> = {
  carrera: ['cuadriceps', 'isquios', 'gemelo', 'gluteo'], series: ['cuadriceps', 'isquios', 'gemelo', 'gluteo'], larga: ['cuadriceps', 'isquios', 'gemelo', 'gluteo'],
  futbol: ['cuadriceps', 'isquios', 'gemelo', 'gluteo'], bici: ['cuadriceps', 'gluteo', 'gemelo'], comba: ['gemelo', 'hombro', 'antebrazo'], boxeo: ['hombro', 'espalda', 'abdomen', 'oblicuos'],
};

export interface MuscleInfo { sets: number; cardio: string[]; ex: Map<string, number>; last?: string }
export interface MuscleMap { by: Record<Muscle, MuscleInfo>; gym: number; noDetail: number; unknown: string[]; forgotten?: string }

/** Los `n` días que acaban en `date`: series por músculo (las que ayudan cuentan media) y qué lleva días olvidado. */
export function muscleMap(doc: Doc, date: string, n = 7): MuscleMap {
  const by = Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, { sets: 0, cardio: [], ex: new Map() }])) as unknown as Record<Muscle, MuscleInfo>;
  const health = new Map(healthDays(doc).map((d) => [d.date, d]));
  const unknown = new Set<string>();
  let gym = 0, noDetail = 0, lastGym: string | undefined;
  for (let i = 0; i < Math.max(n, 28); i++) {
    const day = addDays(date, -i), inside = i < n;
    const work = workoutsOn(doc, day), acts = health.get(day)?.acts ?? [];
    const add = (name: string, hit: Hit | undefined, sets: number) => {
      if (!hit) { if (inside) unknown.add(name); return; }
      lastGym ??= day;
      for (const m of hit.flat()) by[m].last ??= day;
      if (!inside) return;
      hit.forEach((ms, k) => ms.forEach((m) => { const s = k ? sets / 2 : sets; by[m].sets += s; by[m].ex.set(name, (by[m].ex.get(name) ?? 0) + s); }));
    };
    let detail = false;
    for (const w of work) {
      const r = routineFor(doc, w);
      if (!r) continue;
      for (const e of exercisesOn(doc, r, day)) {
        // Sin marcar como hecho, solo cuentan las series que haya apuntado.
        const s = w.done ? e.series : setsOn(doc, day, e.n).filter(Boolean).length;
        if (s) { add(e.n, musclesOf(e.n), s); detail = true; }
      }
    }
    const lifts = acts.filter((a) => sportOfAct(a.type) === 'gym');
    if (!detail) for (const x of lifts.flatMap((a) => a.sets ?? [])) if (!SKIP.test(cat(x.c))) { add(exSetLabel(x), GARMIN[cat(x.c)]?.[1], x.s); detail = true; }
    if (!inside) continue;
    if (detail) gym++; else if (lifts.length || work.some((w) => w.sport === 'gym' && w.done)) { gym++; noDetail++; }
    const cardio = new Map<Sport, string>();
    for (const a of acts) { const s = sportOfAct(a.type); if (a.min >= 8) cardio.set(a.type === 'hiking' ? 'carrera' : s, actLabel(a)); }
    for (const w of work) if (w.done && !cardio.has(w.sport)) cardio.set(w.sport, actLabel({ type: ({ bici: 'cycling', comba: 'jump_rope', boxeo: 'boxing', futbol: 'soccer' } as Record<string, string>)[w.sport] ?? 'running' } as any));
    for (const [s, label] of cardio) for (const m of CARDIO[s] ?? []) if (!by[m].cardio.includes(label)) by[m].cardio.push(label);
  }
  const since = (d: string) => Math.round((Date.parse(date) - Date.parse(d)) / 864e5);
  let forgotten: string | undefined;
  if (lastGym) {
    const g = since(lastGym);
    if (g >= 8) forgotten = `Llevas ${g} días sin gym`;
    else {
      const old = MAIN.filter((m) => !by[m].last || since(by[m].last!) >= 8);
      if (old.length && old.length <= 4) forgotten = `Más de una semana sin trabajar en el gym: ${old.map((m) => MUSCLES[m].toLowerCase()).join(', ')}`;
    }
  }
  return { by, gym, noDetail, unknown: [...unknown], forgotten };
}

/** De 0 (nada) a 4 (mucho), según las series a la semana. 1 es solo cardio. */
export const muscleLevel = (x: MuscleInfo, days = 7) => { const s = (x.sets * 7) / days; return !x.sets ? (x.cardio.length ? 1 : 0) : s < 5 ? 2 : s < 10 ? 3 : 4; };
