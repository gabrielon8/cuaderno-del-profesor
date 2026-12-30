// Catálogo de ejercicios por patrón de movimiento, para cambiar uno por otro parecido (otro gimnasio, máquina ocupada).
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export interface Group { name: string; match: RegExp; rest: number; list: string[] }

/** El orden importa: gana el primer grupo cuyo patrón aparece en el nombre. */
export const GROUPS: Group[] = [
  { name: 'Gemelos', match: /gemelo|talon|soleo/, rest: 90, list: ['Gemelo de pie en máquina', 'Gemelo sentado en máquina', 'Gemelo en prensa', 'Gemelo en multipower con escalón', 'Gemelo a una pierna con mancuerna'] },
  { name: 'Abdominales', match: /crunch|abdom|plancha|elevacion(es)? de piernas|rueda/, rest: 60, list: ['Crunch abdominal en polea', 'Crunch en máquina', 'Elevación de piernas colgado', 'Rueda abdominal', 'Crunch declinado con disco', 'Plancha'] },
  { name: 'Femoral (curl)', match: /isquio|femoral|curl nordico/, rest: 120, list: ['Curl de isquios sentado', 'Curl femoral tumbado', 'Curl femoral de pie a una pierna', 'Curl nórdico', 'Curl femoral con fitball'] },
  { name: 'Cadera y femoral', match: /peso muerto|rumano|buenos dias|hip thrust|puente/, rest: 180, list: ['Peso muerto piernas rígidas', 'Peso muerto rumano con barra', 'Peso muerto rumano con mancuernas', 'Peso muerto en multipower', 'Hiperextensiones a 45°', 'Hip thrust'] },
  { name: 'Cuádriceps (extensión)', match: /extension(es)? de cuadriceps|extension de rodilla|sissy/, rest: 120, list: ['Extensión de cuádriceps', 'Extensión de cuádriceps a una pierna', 'Sissy squat', 'Extensión de cuádriceps en polea baja'] },
  { name: 'Sentadilla y prensa', match: /squat|sentadilla|prensa(?! de)|zancada|bulgara/, rest: 180, list: ['Hack squat', 'Prensa', 'Sentadilla en multipower', 'Sentadilla pendular', 'Sentadilla con barra', 'Sentadilla búlgara con mancuernas', 'Sentadilla goblet', 'Zancadas con mancuernas'] },
  { name: 'Elevación lateral', match: /lateral/, rest: 90, list: ['Elevaciones laterales en polea', 'Elevaciones laterales con mancuernas', 'Elevaciones laterales en máquina', 'Remo al mentón en polea'] },
  { name: 'Press de hombro', match: /press (de )?hombro|press militar|press arnold/, rest: 150, list: ['Press de hombros en máquina', 'Press de hombros con mancuernas sentado', 'Press militar en multipower', 'Press militar con barra', 'Press Arnold'] },
  { name: 'Pecho (aperturas)', match: /contractora|apertura|cruce|pec ?deck/, rest: 90, list: ['Contractora', 'Cruce de poleas', 'Aperturas con mancuernas inclinadas', 'Aperturas en polea sentado'] },
  { name: 'Pecho inclinado', match: /inclinado/, rest: 150, list: ['Press inclinado en multipower', 'Press inclinado con mancuernas', 'Press inclinado en máquina', 'Press inclinado con barra', 'Flexiones con pies elevados'] },
  { name: 'Pecho (press)', match: /press (de )?pecho|press pectoral|press banca|press plano|fondos|flexiones/, rest: 150, list: ['Press de pecho en máquina', 'Press banca con barra', 'Press banca con mancuernas', 'Press plano en multipower', 'Fondos en paralelas', 'Flexiones'] },
  { name: 'Espalda (jalón)', match: /jalon|dominada|pull ?over/, rest: 150, list: ['Jalón neutro', 'Jalón al pecho agarre prono', 'Jalón unilateral en polea', 'Dominadas asistidas', 'Dominadas', 'Pull over en polea'] },
  { name: 'Espalda (remo)', match: /remo/, rest: 150, list: ['Remo en T', 'Remo neutro en máquina unilateral', 'Remo en polea baja', 'Remo con mancuerna a una mano', 'Remo con pecho apoyado', 'Remo con barra'] },
  { name: 'Tríceps', match: /triceps|frances|copa/, rest: 90, list: ['Extensión de tríceps overhead en polea alta con cuerda', 'Extensión de tríceps agarre independiente', 'Extensión de tríceps en polea con barra', 'Press francés con barra Z', 'Extensión sobre la cabeza con mancuerna', 'Fondos en máquina'] },
  { name: 'Bíceps', match: /bicep|curl (bayesian|scott|martillo|predicador|concentrado|inclinado|con barra)/, rest: 90, list: ['Curl bíceps Scott en máquina', 'Curl bayesian', 'Curl predicador con barra Z', 'Curl inclinado con mancuernas', 'Curl martillo', 'Curl con barra', 'Curl en polea baja'] },
];

export const groupOf = (name: string): Group | undefined => GROUPS.find((g) => g.match.test(norm(name)));

/** Ejercicios parecidos. Los sufijos «- top set» y «- back off set» se conservan en el que elijas. */
export function similar(name: string): string[] {
  const g = groupOf(name);
  if (!g) return [];
  const [base, ...suffix] = name.split(' - ');
  const tail = suffix.length ? ` - ${suffix.join(' - ')}` : '';
  return g.list.filter((x) => norm(x) !== norm(base)).map((x) => x + tail);
}

/** Segundos de descanso que se proponen. */
export const restFor = (name: string) => groupOf(name)?.rest ?? 120;
