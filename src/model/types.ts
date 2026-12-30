// Modelo de datos del cuaderno. Documentado en docs/ESQUEMA.md.
// Todas las colecciones son mapas id -> registro. Cada registro lleva
// metadatos de sincronización (_ts, _dev, _del) para fusionar dispositivos
// con "gana el último que escribió" por registro.

export const SCHEMA_ID = 'cuaderno-del-profesor/v1';

export interface Meta {
  /** Milisegundos desde 1970 de la última escritura. */
  _ts: number;
  /** Id del dispositivo (o "claude") que escribió por última vez. */
  _dev: string;
  /** Borrado lógico: se conserva para que el borrado se propague. */
  _del?: true;
}

export interface Group extends Meta {
  id: string;
  name: string; // "3.º A"
  course?: string; // "3.º Primaria"
  order: number;
  /** Apartados de la ficha que tiene cada alumno de este grupo (ficha inicial: «Nivel de lectura», «Apoyos»…). */
  fichaFields?: string[];
  /** Plano de clase: filas × columnas de pupitres; seats["fila,col"] = id del alumno. */
  seating?: Seating;
  /** Umbrales de «alumnos a vigilar» (lo que falte, por defecto). */
  alertRules?: Partial<{ dias: number; faltas: number; retrasos: number; negativos: number; suspensos: number; entregas: number }>;
}

export interface Seating {
  rows: number;
  cols: number;
  seats: Record<string, string>;
  /** Huecos sin pupitre (pasillos), mismas claves "fila,col". */
  gaps?: string[];
}

export interface Student extends Meta {
  id: string;
  groupId: string;
  firstName: string;
  lastName: string;
  order: number;
  /** Número de lista (fijo aunque cambie el orden; se puede editar). */
  num?: number;
  photo?: string; // data URL (pequeña)
  dea?: boolean;
  /** Apoyos que recibe (para las actas y los informes): ACNEE, refuerzos, compensatoria, protocolo de absentismo. */
  apoyos?: { acnee?: boolean; refLengua?: boolean; refMate?: boolean; comp?: boolean; absentismo?: boolean };
  /** Ids de cuaderno (asignatura) en los que el alumno es de compensatoria. */
  compensatoria?: string[];
  /** Avisos de «alumnos a vigilar» marcados como vistos (claves). */
  alertsSeen?: string[];
  /** Usuario en «Aventura en el Cole». */
  gameUser?: string;
  /** Aciertos en el juego (traídos de «Aventura en el Cole»): { asignatura: { tema: [aciertos, preguntas] } }, y cuándo. */
  gameStats?: Record<string, Record<string, [number, number]>>;
  gameAt?: string;
  notes?: string;
  /** Familia y personas de contacto (también quién puede recogerle). */
  contacts?: Contact[];
  /** Alergias, medicación y otros datos de salud que debe saber el maestro. */
  health?: string;
  /** Con quién vive y otros datos de la situación familiar. */
  family?: string;
  birthDate?: string; // AAAA-MM-DD
  /** Datos de secretaría (Raíces). */
  nia?: string;
  fileNo?: string;     // nº de expediente en el centro
  address?: string;
  phone?: string;      // teléfono del alumno / casa
  phoneUrgent?: string;
  email?: string;
  /** Lo que cuentan otros profesores o de cursos anteriores, relevante para su bienestar. */
  history?: StudentHistory[];
  /** Más datos de la ficha que pone el maestro: «Nivel de lectura: bueno», «Información inicial: …». */
  extra?: { label: string; value: string }[];
}

export interface StudentHistory { date?: string; author?: string; course?: string; text: string }

/** Persona de contacto de un alumno. */
export interface Contact {
  name: string;
  relation?: string;   // Madre, Padre, Abuela, Tutor legal…
  phone?: string;
  phone2?: string;
  email?: string;
  canPickUp?: boolean; // autorizado a recogerle
  guardian?: boolean;  // tutor legal
  notes?: string;
}

/** Anotación del maestro (apartado «Anotaciones»): en carpetas, con etiquetas y, si quiere, ligada a alumnos. */
export interface Note extends Meta {
  id: string;
  folder: string;      // nombre de la carpeta
  title?: string;
  text: string;
  date: string;        // AAAA-MM-DD
  tags?: string[];
  groupId?: string;
  studentIds?: string[];
  pinned?: boolean;
}

/** Recurso de la biblioteca: un enlace o un archivo (guardado aparte, ver files.ts). */
export interface Resource extends Meta {
  id: string;
  folder: string;
  title: string;
  url?: string;        // enlace
  fileId?: string;     // archivo
  fileName?: string;   // nombre original del archivo
  size?: number;
  notes?: string;
  tags?: string[];
  subject?: string;
}

/** Carpeta de anotaciones creada por el maestro (las de serie no se guardan). */
export interface NoteFolder extends Meta { id: string; name: string; order: number }

/** Tutoría con la familia: lo que se habló y, si hay, fotos de las notas hechas a mano. */
export interface Tutoria extends Meta {
  id: string;
  studentId: string;
  date: string;        // AAAA-MM-DD
  with?: string;       // con quién (madre, padre, los dos…)
  summary?: string;
  photos?: string[];   // ids de archivo (ver src/model/files.ts)
  /** Cómo fue el contacto: vacío = tutoría (reunión); «Llamada», «Agenda», «Correo», «Videollamada», «A la salida»… */
  via?: string;
  /** Motivo o título («Tutoría con la familia de Pepe», «Le cuesta la lectura»…). */
  reason?: string;
  time?: string;       // «16:30»
  /** Evento del calendario del que sale (las tutorías del calendario con alumno se apuntan solas). */
  eventId?: string;
  /** La familia estaba citada y no acudió. */
  noShow?: boolean;
}

/** Un cuaderno = un grupo + una asignatura (como una «clase» de Additio). */
export interface Notebook extends Meta {
  id: string;
  groupId: string;
  subject: string; // "Matemáticas"
  order: number;
  rounding: RoundingMode;
  /** Área del currículo LOMLOE (id de src/data/curriculo-madrid-primaria.json). Si falta, se deduce de la asignatura. */
  area?: string;
  /** Curso de Primaria (1-6). Si falta, se deduce del nombre del grupo («3.º A» → 3). */
  level?: number;
  /** Color del cuaderno (fondo claro, «#dbeafe»): tabla, horario, Hoy, menú. Si falta, uno de la paleta por orden. */
  color?: string;
  /** Colorear las notas por calificación (rojo, naranja, amarillo, azul, verde). Por defecto, sí. */
  gradeColors?: boolean;
  /** Tramos de color de las notas (desde → color). Si no hay, los cinco de la junta. */
  colorBands?: ColorBand[];
}

export type RoundingMode = 'half-up' | 'floor';

/** Pestaña: «1.º trimestre», etc. */
export interface Term extends Meta {
  id: string;
  notebookId: string;
  name: string;
  order: number;
  /** Peso del trimestre en la nota final del curso (por defecto 1). */
  weight?: number;
}

export type ColumnType = 'number' | 'icon' | 'text' | 'color' | 'rubric';

/**
 * Cómo calcula una carpeta o categoría su nota a partir de lo que contiene.
 *  - weighted: media ponderada por `weight` (por defecto).
 *  - mean: media aritmética (ignora los pesos).
 *  - sum: suma de las notas tal cual (puntos), con tope en `max` si se indica.
 *  - max / min: la nota más alta / más baja.
 * En todos los modos, lo que está vacío o tiene peso 0 no cuenta.
 */
export type CalcMode = 'weighted' | 'mean' | 'sum' | 'max' | 'min';

/** Opción de una columna de iconos o colores. value = null => no cuenta. */
export interface ScaleOption {
  key: string; // "😀" o "#2e7d32"
  label?: string;
  value: number | null;
}

/**
 * Nodo del árbol de una pestaña. Carpetas (Tema 1) y categorías (Exámenes)
 * agrupan; las columnas son las hojas que llevan notas.
 * weight es relativo entre hermanos (se normaliza): 40/60 o 2/3 da igual.
 */
export interface Node extends Meta {
  id: string;
  termId: string;
  parentId: string | null; // null = cuelga directamente de la pestaña
  kind: 'folder' | 'category' | 'column';
  name: string;
  weight: number;
  order: number;
  /** Solo carpetas y categorías. Por defecto 'weighted'. */
  calc?: CalcMode;
  // Solo columnas:
  type?: ColumnType;
  /** Columnas: nota máxima (por defecto 10). Carpetas en modo suma: tope (vacío = sin tope). */
  max?: number;
  /** Columnas de tipo rubric: rúbrica de la biblioteca. */
  rubricId?: string;
  options?: ScaleOption[];
  date?: string; // AAAA-MM-DD
  description?: string;
  /** Columnas: criterios de evaluación que evalúa («1.1», «2.3»…), del área y curso del cuaderno. */
  criteria?: string[];
  /** Redondeo propio (p. ej. a 0,5 hacia arriba). Se ve en la tabla; con useInCalc, la media de arriba usa el redondeado. */
  round?: NodeRound;
}

export interface NodeRound {
  step: number; // 1, 0.5, 0.25, 0.1
  mode: 'nearest' | 'up' | 'down';
  useInCalc?: boolean;
}

/** Nodo de una plantilla: como Node, sin ids ni pestaña, con sus hijos dentro. */
export interface TemplateNode {
  kind: Node['kind'];
  name: string;
  weight: number;
  calc?: CalcMode;
  type?: ColumnType;
  max?: number;
  rubricId?: string;
  options?: ScaleOption[];
  description?: string;
  criteria?: string[];
  round?: NodeRound;
  children?: TemplateNode[];
}

/**
 * Plantilla de estructura (sin notas). scope «term»: todo lo de una pestaña;
 * «topic»: una carpeta (un tema) que se añade numerada («Tema 3»).
 */
export interface Template extends Meta {
  id: string;
  name: string;
  scope: 'term' | 'topic' | 'colors' | 'levels';
  /** Solo en las plantillas de colores. */
  bands?: ColorBand[];
  /** Solo en las escalas de niveles de rúbrica (de menor a mayor). */
  levels?: { label: string; score: number; color?: string }[];
  /** La escala de niveles que se usa al crear una rúbrica nueva. */
  isDefault?: boolean;
  subject?: string;
  nodes: TemplateNode[];
}

/** Nota de un alumno en una columna. id = `${columnId}|${studentId}`. */
export interface Grade extends Meta {
  id: string;
  columnId: string;
  studentId: string;
  /** number para tipo number; key de la opción para icon/color; texto libre para text. */
  value: number | string | null;
  comment?: string;
  /** Columnas de rúbrica: nivel elegido en cada criterio (criterionId -> levelId). value guarda la nota resultante. */
  rubric?: Record<string, string>;
}

export interface RubricLevel { id: string; label: string; score: number; /** Color del nivel; si no hay, de rojo (bajo) a verde (alto). */ color?: string }
export interface RubricCriterion {
  id: string;
  name: string;
  weight: number;
  /** Descriptor de cada nivel: levelId -> texto. */
  descriptors: Record<string, string>;
}

/** Rúbrica de la biblioteca: se reutiliza en tantas columnas como se quiera. */
export interface Rubric extends Meta {
  id: string;
  name: string;
  subject?: string;
  description?: string;
  levels: RubricLevel[]; // de menor a mayor
  criteria: RubricCriterion[];
  order: number;
  /** Carpeta de la biblioteca («Inglés», «Proyectos»…). */
  folder?: string;
}

/** Petición del maestro a Claude («Pedir a Claude»). Claude la lee en Drive y la marca como hecha. */
export interface Request extends Meta {
  id: string;
  groupId?: string;
  notebookId?: string;
  text: string;
  createdAt: string; // ISO
  status: 'pendiente' | 'hecho' | 'no se pudo';
  answer?: string;
}

export type AttendanceStatus = 'P' | 'F' | 'FJ' | 'R'; // presente, falta, falta justificada, retraso

/** id = `${groupId}|${date}|${studentId}` */
export interface Attendance extends Meta {
  id: string;
  groupId: string;
  studentId: string;
  date: string; // AAAA-MM-DD
  status: AttendanceStatus;
  comment?: string;
}

/** Franja del horario (fila del planificador). */
export interface Period extends Meta {
  id: string;
  start: string; // "09:00"
  end: string; // "09:45"
  /** Si tiene etiqueta (p. ej. «Recreo») la franja no es de clase. */
  label?: string;
  order: number;
}

/** Casilla del horario semanal. id = `${day}|${periodId}`, day 1 = lunes … 5 = viernes. */
export interface Slot extends Meta {
  id: string;
  day: number;
  periodId: string;
  /** Cuaderno (grupo + asignatura) que toca. */
  notebookId?: string;
  /** O un texto libre: «Guardia», «Exclusiva», «Apoyo 2.º B»… */
  text?: string;
}

/**
 * Una sesión concreta (planificador + cuaderno de clase).
 * id = `${date}|${periodId}`; las sesiones añadidas a mano fuera del horario
 * usan periodId = `nb:${notebookId}`.
 */
export interface SessionLink { url: string; title?: string }

export interface Session extends Meta {
  id: string;
  date: string; // AAAA-MM-DD
  periodId: string;
  notebookId?: string;
  /** Título corto de la sesión: «Examen», «Pág. 52», «Plickers»… */
  title?: string;
  /** Detalle de lo que toca (opcional). */
  plan?: string;
  /** Lo que se hizo (diario / cuaderno de clase). */
  diary?: string;
  /** Deberes o tareas para casa. */
  homework?: string;
  /** Recursos de la sesión: vídeos, presentaciones, fichas en Drive… */
  links?: SessionLink[];
  done?: boolean;
}

/** Día no lectivo. id = fecha AAAA-MM-DD. */
export interface DayOff extends Meta {
  id: string;
  note?: string;
}

/**
 * Datos de la junta de evaluación. period = «T1», «T2»… (pestaña por posición) o «F» (final del curso).
 *  - id `nb|${notebookId}|${period}|${studentId}`: nota de junta puesta a mano (grade) y observación (text).
 *  - id `nb|${notebookId}|${period}`: valoración de la asignatura (text).
 *  - id `group|${groupId}|${period}|${studentId}`: observación en la hoja de notas del grupo (text).
 */
export interface JuntaNote extends Meta {
  id: string;
  scope: 'nb' | 'group';
  ref: string;
  period: string;
  studentId?: string;
  grade?: number;
  text?: string;
  /** Informe por alumno (solo `group|…|studentId`): plantillas elegidas, texto para la junta y para la familia, medidas. */
  profiles?: string[];
  report?: string;
  family?: string;
  measures?: Measure[];
  /** Acta de la junta (solo `group|groupId|period`, sin alumno). */
  acta?: { date?: string; who?: string; agreements?: string; group?: string; caract?: Record<string, number>; areas?: Record<string, (number | null)[]> };
}

/** Medida acordada en la junta para un alumno; en la junta siguiente se revisa si ha funcionado. */
export interface Measure {
  id: string;
  text: string;
  who?: string;      // responsable: «Tutor», «PT», «AL», «Familia»…
  area?: string;
  result?: 'si' | 'parte' | 'no';
}

/** Plantilla de informe por alumno (perfil). Líneas con {marcadores}: si un marcador queda vacío, la línea no sale. */
export interface ReportTpl {
  id: string;
  icon: string;
  name: string;
  when: string;      // cuándo se sugiere (texto para el maestro)
  junta: string;
  family: string;
  off?: boolean;     // plantilla de serie desactivada
}

/** Anotación con fecha sobre un alumno (ficha del alumno). */
export interface Annotation extends Meta {
  id: string;
  studentId: string;
  date: string; // AAAA-MM-DD
  /** positivo/negativo: conducta o trabajo; familia: reunión o contacto con la familia (tutorías); nota: otra cosa. */
  kind: 'positivo' | 'negativo' | 'familia' | 'nota' | 'fuerte' | 'mejora';
  text: string;
  notebookId?: string;
}

export type EventKind = 'tutoria' | 'examen' | 'reunion' | 'salida' | 'formacion' | 'otro';

/**
 * Evento del calendario (tutoría, examen, reunión, salida…). Se sincroniza con Google Calendar.
 * Sin `start` es de todo el día. `end` (fecha) solo si dura varios días; es inclusiva.
 */
export interface CalEvent extends Meta {
  id: string;
  title: string;
  date: string; // AAAA-MM-DD
  end?: string; // AAAA-MM-DD, último día (incluido)
  start?: string; // «16:30»; sin hora = todo el día
  endTime?: string; // «17:15»
  kind: EventKind;
  groupId?: string;
  notebookId?: string;
  studentId?: string;
  place?: string;
  notes?: string;
  /** Reuniones: qué se trató y qué se acordó (sale en «📁 Documentación»; no se sube a Google Calendar). */
  acuerdos?: string;
  /** Avisos: minutos antes del inicio (en eventos de todo el día, antes de las 0:00 de ese día). Vacío = sin aviso. */
  remind?: number[];
  /** Id en Google Calendar de los eventos que se crearon allí (los creados en la app usan un id derivado del suyo). */
  gcalId?: string;
  /** Cosa de «Mi día»: no sale en el calendario del cole. */
  personal?: boolean;
}

/** Estado posible de una casilla de una lista de control (✓ Sí, ✗ No, ⏳ Pendiente…). Editables por lista. */
export interface CheckState { key: string; symbol: string; label: string; color: string; /** cuenta como «hecho» en el recuento */ done?: boolean }
/** Una casilla (columna) de la lista: «Autorización excursión», «Libro de Inglés»… */
export interface CheckItem { id: string; name: string; date?: string; /** Pasos de la casilla, p. ej. [«Entregada», «Devuelta»]: cada uno con su marca. */ subs?: string[] }
/** Lista de control de un grupo (Autorizaciones, Material…). Sus casillas se añaden, cambian o quitan durante el curso. */
export interface Checklist extends Meta {
  id: string;
  groupId: string;
  name: string;
  order: number;
  items: CheckItem[];
  states: CheckState[];
}
/** Marca de un alumno en una casilla. id = `${itemId}|${studentId}`; si la casilla tiene pasos, itemId = `${casilla}~${n.º de paso}`. */
export interface CheckMark extends Meta {
  id: string;
  listId: string;
  itemId: string;
  studentId: string;
  value: string | null;
  note?: string;
}

/**
 * Castigo o consecuencia de un día (sin recreo, medio recreo…). Uno por alumno y día; los de varios días
 * comparten seriesId. Se apunta también como tarea importante de ese día (id `td_cs_<id>`): así sale en el
 * contador, en Google Tasks y en el móvil, y «cumplido» es esa tarea marcada como hecha.
 */
export interface Sanction extends Meta {
  id: string;
  studentId: string;
  groupId: string;
  date: string;   // AAAA-MM-DD
  what: string;   // «Sin recreo», «Medio recreo»…
  reason?: string;
  seriesId: string;
  notebookId?: string;
}

export interface Collections {
  health: Record<string, Health>;
  workouts: Record<string, Workout>;
  shopping: Record<string, ShopItem>;
  expenses: Record<string, Expense>;
  groups: Record<string, Group>;
  students: Record<string, Student>;
  notebooks: Record<string, Notebook>;
  terms: Record<string, Term>;
  nodes: Record<string, Node>;
  grades: Record<string, Grade>;
  attendance: Record<string, Attendance>;
  rubrics: Record<string, Rubric>;
  requests: Record<string, Request>;
  periods: Record<string, Period>;
  slots: Record<string, Slot>;
  sessions: Record<string, Session>;
  days: Record<string, DayOff>;
  juntas: Record<string, JuntaNote>;
  annotations: Record<string, Annotation>;
  events: Record<string, CalEvent>;
  templates: Record<string, Template>;
  todos: Record<string, Todo>;
  holidays: Record<string, Holiday>;
  tutorias: Record<string, Tutoria>;
  notes: Record<string, Note>;
  noteFolders: Record<string, NoteFolder>;
  resources: Record<string, Resource>;
  checklists: Record<string, Checklist>;
  checks: Record<string, CheckMark>;
  sanctions: Record<string, Sanction>;
  watchRules: Record<string, WatchRule>;
  settings: Record<string, Setting>;
  prints: Record<string, PrintItem>;
}

export type CollectionName = keyof Collections;
export const COLLECTIONS: CollectionName[] = [
  'groups', 'students', 'notebooks', 'terms', 'nodes', 'grades', 'attendance', 'rubrics', 'requests',
  'periods', 'slots', 'sessions', 'days', 'juntas', 'annotations', 'events', 'templates', 'todos', 'holidays', 'tutorias', 'notes', 'noteFolders', 'resources', 'checklists', 'checks', 'sanctions', 'watchRules', 'settings', 'prints', 'workouts', 'shopping', 'expenses', 'health',
];

export interface Doc extends Collections {
  schema: typeof SCHEMA_ID;
  exportedAt?: string;
}

export function emptyDoc(): Doc {
  return {
    schema: SCHEMA_ID,
    groups: {}, students: {}, notebooks: {}, terms: {}, nodes: {}, grades: {}, attendance: {}, rubrics: {}, requests: {}, periods: {}, slots: {}, sessions: {}, days: {}, juntas: {}, annotations: {}, events: {}, templates: {}, todos: {}, holidays: {}, tutorias: {}, notes: {}, noteFolders: {}, resources: {}, checklists: {}, checks: {}, sanctions: {}, watchRules: {}, settings: {}, prints: {}, workouts: {}, shopping: {}, expenses: {}, health: {},
  };
}

export type AnyRecord = Collections[CollectionName][string];

/** Tramo de color de las notas: desde esa nota (sobre 10) hasta el siguiente tramo. bg vacío = sin color. */
export interface ColorBand { from: number; bg: string; label?: string }

/** Periodo de vacaciones o festivo (de un día o de varios): no lectivo en el calendario y el planificador. */
export interface Holiday extends Meta {
  id: string;
  name: string;   // «Navidad», «Puente de mayo»…
  from: string;   // AAAA-MM-DD
  to: string;     // AAAA-MM-DD, incluido (igual que from si es un solo día)
}

/** Tarea de la lista de pendientes del maestro. */
export interface Todo extends Meta {
  id: string;
  text: string;
  /** Fecha límite (AAAA-MM-DD). Sin fecha = «cuando pueda». */
  due?: string;
  /** Hora del aviso en el móvil («08:00»). */
  time?: string;
  important?: boolean;
  done?: boolean;
  /** Cuándo se marcó como hecha (AAAA-MM-DD). */
  doneOn?: string;
  notebookId?: string;
  groupId?: string;
  /** Crear un evento con aviso en Google Calendar para que salte en el móvil. */
  phone?: boolean;
  gtaskId?: string;  // id de la tarea en Google Tasks (lista «Cuaderno»)
  order: number;
  /** Cosa de «Mi día», no del cole: no sale en las pantallas, widgets ni resúmenes del cuaderno. */
  personal?: boolean;
  /** Elegida como una de «las 3» de ese día (AAAA-MM-DD). */
  focus?: string;
}

export type Sport = 'series' | 'carrera' | 'larga' | 'gym' | 'boxeo' | 'comba' | 'bici' | 'abierto' | 'futbol' | 'descanso' | 'otro';

/** Un entreno planificado (o hecho) de un día. */
export interface Workout extends Meta {
  id: string;
  date: string;
  sport: Sport;
  title?: string;   // «Full body A», «5 × 1 km»
  detail?: string;  // cómo hacerlo, en varias líneas
  done?: boolean;
}

/** Un ejercicio de fuerza según el reloj: tipo de Garmin, series, repeticiones en total y peso máximo. */
export interface ExSet { c: string; s: number; r?: number; kg?: number }
/** Un entreno grabado con el reloj. */
export interface HealthAct {
  id: string;     // el de Garmin
  type: string;   // «running», «strength_training»…
  name?: string;
  start: string;  // HH:MM
  min: number;
  km?: number;
  hr?: number;    // pulso medio
  kcal?: number;
  load?: number;  // carga
  vo2?: number;
  k1?: number; k5?: number; // corriendo: el kilómetro y los 5 km más rápidos, en segundos
  sets?: ExSet[]; // solo en los de fuerza
}
/** Lo que dice el reloj de un día (Mi día › Yo). Lo trae la app del móvil con la API personal de Garmin. id = `h_<fecha>`. */
export interface Health extends Meta {
  id: string;
  date: string;
  at?: number;       // cuándo se leyó
  steps?: number; stepGoal?: number;
  rhr?: number;      // pulso en reposo
  bb?: number; bbHigh?: number; bbLow?: number; // Body Battery: ahora, máximo y mínimo
  stress?: number;
  intense?: number;  // minutos de intensidad (los vigorosos cuentan doble, como en Garmin)
  sleep?: number; deep?: number; light?: number; rem?: number; awake?: number; // minutos
  score?: number; bed?: string; wake?: string; need?: number;
  hrv?: number; hrvLow?: number; hrvHigh?: number; hrvStatus?: string;
  acts?: HealthAct[];
}

/** Un gasto apuntado en «Mi día». */
export interface Expense extends Meta {
  id: string;
  date: string;
  amount: number; // euros
  text: string;
  /** Categoría puesta a mano (si no, se deduce del concepto). */
  cat?: string;
  /** Viene del extracto del banco (o ya se ha cruzado con él). */
  bank?: boolean;
}

/** Cosa de la lista de la compra. */
export interface ShopItem extends Meta {
  id: string;
  text: string;
  done?: boolean;
  order: number;
}

/**
 * Regla de vigilancia creada por el maestro (en la app o desde el chat): «5 faltas injustificadas en un mes →
 * aviso y tarea importante "Llamar a la familia"». Sin groupId: todos los grupos. Con studentId: solo ese alumno.
 */
export interface WatchRule extends Meta {
  id: string;
  name: string;
  groupId?: string;
  studentId?: string;
  /** Qué se cuenta. */
  what: 'faltas' | 'injustificadas' | 'justificadas' | 'retrasos' | 'negativos';
  /** Cuántas hacen saltar la regla. */
  count: number;
  /** mes: en el mismo mes natural; seguidas: días de asistencia seguidos; dias: en los últimos `days` días. */
  period: 'mes' | 'seguidas' | 'dias';
  days?: number;
  /** Tarea que se crea sola al saltar (vacío: solo aviso). */
  task?: string;
  important?: boolean;
  /** Avisar también en el móvil (Google Calendar) a las 9:00. */
  phone?: boolean;
  off?: boolean;
}

/** Ajustes del maestro que viajan con el cuaderno (p. ej. `avisos`: horas del recordatorio de tareas). */
export interface Setting extends Meta {
  id: string;
  times?: string[];
  /** id «perfil»: datos del maestro y fechas del curso (src/model/profile.ts). */
  profile?: import('./profile').Profile;
  /** id «nombres»: cómo se ven los alumnos en las listas (completo, corto, nombre, inicial). */
  style?: string;
  /** id «informes»: plantillas de informe por alumno del maestro (cambian o amplían las de serie). */
  reportTpls?: ReportTpl[];
  /** id «imprimir»: qué se prepara solo para imprimir y con cuánta antelación. */
  prints?: PrintSettings;
  /** id «imprimir»: plantillas propias de documentos. */
  docTpls?: DocTpl[];
  /** id «correo»: correos de EducaMadrid ya atendidos o descartados (📥 Correo). */
  mail?: { seen: Record<string, { st: 'hecho' | 'ignorado'; at: string }>; auto?: boolean };
}

export interface PrintSettings {
  tutoria: boolean; junta: boolean; days: number; remindAt: string;
  /** Informe diario de clases (lo que se trabaja y cómo ha ido) y hora del recordatorio para rellenarlo. */
  clases?: boolean; clasesAt?: string;
}

/** Plantilla propia de documento (se guarda desde uno ya hecho); huecos como {alumno}, {faltas}… (src/model/studentDocs.ts). */
export interface DocTpl { id: string; name: string; text: string }

/**
 * Documento preparado en «🖨 Imprimir» (tutoría con un alumno, junta de un grupo…). Sale solo unos días antes del
 * evento del calendario; el contenido se genera al abrirlo con los datos de ese momento, salvo el texto que el
 * maestro haya cambiado (`text`).
 */
export interface PrintItem extends Meta {
  id: string;
  /** tutoria y junta salen solas del calendario; los demás se piden (botón, chat o correo). */
  kind: 'tutoria' | 'junta' | 'reunion' | 'absentismo' | 'dia' | 'seguimiento' | 'libre' | 'archivo' | 'clases';
  /** «archivo»: documento subido (PDF, Word, foto…). Va aparte, como las fotos (ver files.ts). */
  fileId?: string;
  fileName?: string;
  /** Documento hecho con una plantilla propia. */
  tplId?: string;
  eventId?: string;
  /** Documentos de un periodo (absentismo, seguimiento) o de un día (from). */
  from?: string;
  to?: string;
  studentId?: string;
  groupId?: string;
  /** Junta: periodo de los informes (T1, T2, T3, F). */
  period?: string;
  date: string;
  time?: string;
  title: string;
  /** Tutoría: guion cambiado a mano (si no, se genera al abrirlo). Otros documentos: su texto. */
  text?: string;
  /** Cuándo se marcó como impreso (AAAA-MM-DD). */
  printed?: string;
  created: string;
}
