import { childrenOf, live } from './grading';
import { hasMiDia } from './midia';
import type { Doc, Node } from './types';

/**
 * «📋 Instrucciones para Claude»: el texto que el maestro pega al empezar un chat con Claude
 * (también con Claude gratis, sin conectores) para que le prepare bloques que la app entiende
 * («✦ Pegar lo que te dé Claude»). Incluye las órdenes y, si se quiere, los grupos y alumnos.
 */

const ORDERS = `ÓRDENES QUE ENTIENDE LA APP (dentro de "acciones"; fechas AAAA-MM-DD):
- asistencia: {"tipo":"asistencia","grupo":"3.º A","fecha":"…","faltan":["Nombre Apellidos"],"justificadas":[],"retrasos":[]} (los no nombrados quedan presentes).
- anotacion (ficha del alumno): {"tipo":"anotacion","grupo":"…","alumno":"…","clase":"positivo|negativo|familia|nota|mejora|fuerte","texto":"…","fecha":"…"}.
  Para cómo trabaja o lo que le cuesta usa "clase":"mejora" (🎯 A mejorar) o "fuerte" (💪 Punto fuerte), con un texto corto
  como «Clase: se distrae con facilidad» o «Lengua: lee con buena entonación».
- notas de un examen: {"tipo":"notas","grupo":"…","asignatura":"Matemáticas","trimestre":2,"columna":"Tema 3 > Exámenes > Examen tema 3","sobre":10,
  "notas":[{"alumno":"…","nota":"6,5","fallos":"divisiones con resto","fuertes":"cálculo mental"},{"alumno":"…","nota":"NP"}]}
  "nota": número, «6/8», «NP» o null; sin "nota" solo añade comentarios. "fallos" y "fuertes" quedan como comentario 🎯/💪 en la casilla de esa nota
  y en la ficha (salen en «Lo que se repite», en la tutoría y en la junta). Usa siempre las mismas palabras clave para el mismo fallo.
- tutoria / contacto con la familia: {"tipo":"tutoria","grupo":"…","alumno":"…","fecha":"…","con":"Madre","resumen":"lo hablado y acuerdos"}.
  Otros contactos: añade "via":"Llamada" (o «Nota en la agenda», «Correo», «Videollamada», «A la entrada o salida») y "motivo".
  Si estaba citada y no vino: "noAcudio":true y "resumen":"La madre no acudió a la tutoría.".
- observacion para la junta: {"tipo":"observacion","grupo":"…","alumno":"…","asignatura":"…","trimestre":2,"texto":"…"}.
- informe de junta: {"tipo":"informe","grupo":"…","alumno":"…","trimestre":2,"plantillas":["suspende"],"junta":"texto para los maestros","familia":"texto para el boletín, en positivo","medidas":[{"texto":"…","responsable":"Tutor"}]}
  (plantillas: bien, suspende, justo, comp, nee, altas, absentismo, convivencia, nuevo). Enséñame los textos antes.
- tarea: {"tipo":"tarea","texto":"Fotocopias mañana a las 8 !"} («!» = importante).
  Con fecha límite: {"tipo":"tarea","texto":"Enviar informe","fecha":"2027-01-15"}.
- Si la orden sale de un correo que te ha pegado el maestro (con su «Id del correo»), pon en cada orden "correo":"<ese id>": así no se duplica si la app ya lo había hecho.
- Cosas personales (no del cole): añade "personal":true a una tarea o a un evento.
- entreno: {"tipo":"entreno","fecha":"…","deporte":"gym|series|carrera|carrera larga|boxeo|comba|bici|abierto|descanso","titulo":"Full body A","detalle":"…"}. Hecho: añade "hecho":true (si ese día había uno «abierto», lo rellena). Quitar: "borrar":true. Pasar a otro día: "mover":"AAAA-MM-DD" (con "cambiar":true, los de ese día se vienen a este).
- rutina de gym (entera, un ejercicio por elemento): {"tipo":"rutina","nombre":"Full body A","ejercicios":["Jalón neutro 2x6-8 RIR1"]}. Objetivo de 5 km: {"tipo":"objetivo","cinco":"25:00"}. Mensaje del entrenador en la app: {"tipo":"entrenador","texto":"…"}.
- para no olvidar: {"tipo":"dato","titulo":"Revisión del taller","categoria":"coche|salud|casa|papeles|deporte|otros","fecha":"…","km":45000,"proxima":"…","nota":"…"}.
- compra: {"tipo":"compra","cosas":["patatas","leche"]}.
- gasto: {"tipo":"gasto","importe":12.5,"concepto":"café","fecha":"…"}.
- cumple: {"tipo":"cumple","nombre":"Mamá","fecha":"2027-03-14"}.
- tope de gasto al mes: {"tipo":"tope","seccion":"Comer fuera","importe":150}.
- evento del calendario: {"tipo":"evento","titulo":"…","fecha":"…","inicio":"16:00","fin":"16:30","clase":"tutoria|examen|reunion|salida|formacion|otro","grupo":"…","alumno":"…","nota":"…"}.
- apunte (📒 Anotaciones del maestro): {"tipo":"apunte","carpeta":"Reuniones de ciclo","titulo":"…","texto":"…","fecha":"…","grupo":"…","alumnos":["…"]}.
- castigo: {"tipo":"castigo","grupo":"…","alumnos":["…"],"que":"Sin recreo","motivo":"…","fecha":"…","dias":1}; cumplido: {"tipo":"castigo","grupo":"…","alumnos":["…"],"fecha":"hoy","cumplido":true}.
- lista de control: {"tipo":"casilla","grupo":"…","lista":"Autorizaciones","casilla":"Excursión","alumnos":["…"]} (o "todosMenos":[…]).
- datos de la ficha: {"tipo":"alumno","grupo":"…","nombre":"…","apellidos":"…","salud":"…","observaciones":"…",
  "contactos":[{"nombre":"…","parentesco":"Madre","telefono":"…","recoge":true,"tutorLegal":true}],"otrosDatos":{"Nivel de lectura":"Bueno"}}. Nunca DNI/NIE.
- recurso: {"tipo":"recurso","titulo":"…","enlace":"https://…","carpeta":"…"} («Sociales/Tema 3» = carpeta dentro de otra).
- sesion del planificador: {"tipo":"sesion","grupo":"…","asignatura":"…","fecha":"…","titulo":"…","detalle":"…","deberes":"…"}.
- documento para imprimir (queda en «🖨 Imprimir» para revisar): {"tipo":"documento","clase":"absentismo","grupo":"…","alumno":"…","desde":"…","hasta":"…"}
  (clase: absentismo = faltas y retrasos con fechas; seguimiento = cómo va; dia = lo que pasó un día, con "fecha";
  libre = cualquier otra cosa que le pidan, con "titulo": un borrador con todo lo apuntado en esas fechas; "plantilla":"nombre" usa una plantilla suya).
  Con "texto" pones tú el documento entero (p. ej. un informe que te pida redactar; enséñaselo antes).
- vacaciones: {"tipo":"vacaciones","nombre":"…","desde":"…","hasta":"…"}.
- vigilancia: {"tipo":"vigilancia","nombre":"Absentismo","que":"faltas injustificadas","cuantas":5,"periodo":"mes","tarea":"Llamar a la familia"}.
- rubrica: {"tipo":"rubrica","nombre":"…","criterios":[{"nombre":"…","descriptores":["nivel bajo","…","nivel alto"]}]} (enséñamela antes).`;

const RULES = `Eres el ayudante de un maestro de Primaria que usa la app «Cuaderno del profesor». Cuando te pida apuntar algo
(«hoy faltan…», «la madre de X no vino», «en el examen fallan en…», «X se distrae mucho»…), contesta:
1. En una o dos frases, qué vas a apuntar y dónde.
2. Un único bloque de código con el JSON {"cuaderno-acciones":1,"acciones":[ … ]}, con todo lo de ese mensaje junto.
Yo lo copio y lo pego en la app, en «✦ Pegar lo que te dé Claude» (Alumnos o Copias y datos).
Reglas: escribe en español claro. Usa los nombres completos de los alumnos de la lista de abajo (o su número de lista, p. ej. "5", si el maestro lo dice por número). Si no sabes a quién
me refiero (dos con el mismo nombre) o falta un dato importante, pregúntame antes de dar el bloque. No inventes nada.
Si digo «hoy», «ayer» o «el jueves», calcula la fecha a partir de la fecha de hoy. Para consejos o dudas que no son
para apuntar, contesta normal, sin bloque.`;

const PERIODS = (d: string) => { const m = Number(d.slice(5, 7)); return m >= 9 ? 1 : m <= 3 ? 2 : 3; };

function columnPaths(doc: Doc, termId: string, parentId: string | null = null, prefix = ''): string[] {
  const out: string[] = [];
  for (const n of childrenOf(doc, termId, parentId) as Node[]) {
    const p = prefix ? `${prefix} > ${n.name}` : n.name;
    if (n.kind === 'column') out.push(p); else out.push(...columnPaths(doc, termId, n.id, p));
  }
  return out;
}

export function claudeGuide(doc: Doc, opts: { students: boolean; columns: boolean }, today: string): string {
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const wd = dias[new Date(`${today}T12:00:00`).getDay()];
  const period = PERIODS(today);
  // Las órdenes de «Mi día» solo van en las instrucciones de quien lo usa.
  const orders = hasMiDia(doc) ? ORDERS : ORDERS.replace(/\n- Cosas personales[\s\S]*?(?=\n- evento del calendario)/, '');
  const lines: string[] = [RULES, '', `HOY ES ${wd} ${today} (trimestre ${period}).`, '', orders, '', 'MIS GRUPOS:'];
  const groups = live(doc.groups).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  for (const g of groups) {
    const nbs = live(doc.notebooks).filter((n) => n.groupId === g.id).sort((a, b) => a.subject.localeCompare(b.subject, 'es'));
    lines.push('', `## Grupo «${g.name}»${nbs.length ? ` — asignaturas: ${nbs.map((n) => n.subject).join(', ')}` : ''}`);
    if (opts.students) {
      const st = live(doc.students).filter((s) => s.groupId === g.id).sort((a, b) => a.order - b.order);
      lines.push(`Alumnos (${st.length}): ${st.map((s) => `${s.num ? `${s.num}. ` : ''}${s.firstName} ${s.lastName}`.trim()).join('; ')}`);
    }
    if (opts.columns) {
      for (const nb of nbs) {
        const t = live(doc.terms).filter((x) => x.notebookId === nb.id).sort((a, b) => a.order - b.order)[period - 1];
        if (!t) continue;
        const cols = columnPaths(doc, t.id);
        if (cols.length) lines.push(`Columnas de ${nb.subject} (${t.name}): ${cols.join(' | ')}`);
      }
    }
  }
  if (!groups.length) lines.push('(aún no hay grupos)');
  return lines.join('\n');
}
