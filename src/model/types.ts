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
}

export interface Student extends Meta {
  id: string;
  groupId: string;
  firstName: string;
  lastName: string;
  order: number;
  photo?: string; // data URL (pequeña)
  dea?: boolean;
  /** Ids de cuaderno (asignatura) en los que el alumno es de compensatoria. */
  compensatoria?: string[];
  /** Usuario en «Aventura en el Cole». */
  gameUser?: string;
  notes?: string;
}

/** Un cuaderno = un grupo + una asignatura (como una «clase» de Additio). */
export interface Notebook extends Meta {
  id: string;
  groupId: string;
  subject: string; // "Matemáticas"
  order: number;
  rounding: RoundingMode;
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

export interface RubricLevel { id: string; label: string; score: number }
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

export interface Collections {
  groups: Record<string, Group>;
  students: Record<string, Student>;
  notebooks: Record<string, Notebook>;
  terms: Record<string, Term>;
  nodes: Record<string, Node>;
  grades: Record<string, Grade>;
  attendance: Record<string, Attendance>;
  rubrics: Record<string, Rubric>;
  requests: Record<string, Request>;
}

export type CollectionName = keyof Collections;
export const COLLECTIONS: CollectionName[] = [
  'groups', 'students', 'notebooks', 'terms', 'nodes', 'grades', 'attendance', 'rubrics', 'requests',
];

export interface Doc extends Collections {
  schema: typeof SCHEMA_ID;
  exportedAt?: string;
}

export function emptyDoc(): Doc {
  return {
    schema: SCHEMA_ID,
    groups: {}, students: {}, notebooks: {}, terms: {}, nodes: {}, grades: {}, attendance: {}, rubrics: {}, requests: {},
  };
}

export type AnyRecord = Collections[CollectionName][string];
