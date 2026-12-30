# Esquema del archivo de datos · `cuaderno-del-profesor/v1`

Todo el cuaderno es **un solo archivo JSON** (`cuaderno.json`). Es lo que la app
guarda en el dispositivo, lo que se sube a Google Drive y lo que Claude lee y
escribe para hacer cambios de golpe.

## Forma general

```json
{
  "schema": "cuaderno-del-profesor/v1",
  "exportedAt": "2026-12-16T10:00:00.000Z",
  "groups":     { "<id>": { … } },
  "students":   { "<id>": { … } },
  "notebooks":  { "<id>": { … } },
  "terms":      { "<id>": { … } },
  "nodes":      { "<id>": { … } },
  "grades":     { "<id>": { … } },
  "attendance": { "<id>": { … } },
  "rubrics":    { "<id>": { … } },
  "requests":   { "<id>": { … } },
  "periods":    { "<id>": { … } },
  "slots":      { "<id>": { … } },
  "sessions":   { "<id>": { … } },
  "days":       { "<id>": { … } },
  "juntas":     { "<id>": { … } },
  "annotations":{ "<id>": { … } },
  "events":     { "<id>": { … } }
}
```

Cada colección es un **objeto id → registro**, y cada registro repite su `id`.

## Campos de sincronización (en todos los registros)

| Campo | Tipo | Significado |
| --- | --- | --- |
| `_ts` | número | Milisegundos (Unix) de la última escritura. |
| `_dev` | texto | Quién escribió: id del dispositivo o `"claude"`. |
| `_del` | `true` | Borrado. **No se quita el registro**: se marca, para que el borrado llegue a los demás dispositivos. |

Al fusionar dos copias, **por cada registro gana el de `_ts` mayor** (en empate,
el `_dev` mayor alfabéticamente). Por eso:

> **Regla para Claude:** al crear o cambiar un registro, pon `_ts` = ahora
> (en milisegundos, mayor que cualquier `_ts` existente) y `_dev` = `"claude"`.
> Para borrar, añade `"_del": true` y actualiza `_ts`. Nunca quites registros.

## Colecciones

### `groups`: grupos de alumnos
`id`, `name` («3.º A»), `course?` («3.º Primaria»), `order`, `seating?` (plano de clase: `{ rows, cols, seats: { "fila,col": studentId }, gaps?: ["fila,col"] }`, filas desde la pizarra; `gaps` son pasillos).

### `students`: alumnos
| Campo | Notas |
| --- | --- |
| `groupId` | Grupo al que pertenece. |
| `firstName`, `lastName` | Nombre y apellidos. |
| `order` | Orden en la lista. |
| `photo?` | Imagen en data URL (160 × 160 px, JPEG). |
| `dea?` | `true` si tiene DEA. |
| `compensatoria?` | Lista de ids de **cuaderno** (asignatura) en los que es de compensatoria. |
| `gameUser?` | Usuario en «Aventura en el Cole». |
| `gameStats?`, `gameAt?` | Aciertos en el juego traídos de «Aventura en el Cole» (`{ asignatura: { tema: [aciertos, preguntas] } }`) y fecha. Tema flojo: menos del 60 % con 10 preguntas o más; fuerte: 80 % o más. |
| `notes?` | Observaciones. |

### `notebooks`: un cuaderno = grupo + asignatura
`groupId`, `subject` («Matemáticas»), `order`, `rounding` (`"half-up"`: 4,5 → 5; `"floor"`: trunca),
`area?` (área del currículo: `matematicas`, `lengua-castellana-y-literatura`, `lengua-extranjera`, `ciencias-sociales`,
`ciencias-de-la-naturaleza`, `educacion-artistica`, `educacion-fisica`, `segunda-lengua-extranjera`, `tecnologia-y-robotica`,
`educacion-en-valores-civicos-y-eticos`), `level?` (curso 1-6). Si faltan, la app los deduce de la asignatura y del nombre del grupo.

Los cuadernos llevan además `color?` (fondo claro, «#dbeafe») y `gradeColors?` (`false` = sin colores por nota). `colorBands?`: tramos de color elegidos por el maestro, `[{ from, bg, label? }]` (desde esa nota sobre 10 hasta el tramo siguiente; `bg` vacío = sin color). Si no hay, los cinco de la junta.

### `terms`: pestañas
`notebookId`, `name` («1.º trimestre»), `order`, `weight?` (peso en la nota final del curso; por defecto 1).

### `nodes`: carpetas, categorías y columnas
Árbol dentro de cada pestaña. `parentId: null` significa que cuelga directamente de la pestaña.

| Campo | Notas |
| --- | --- |
| `termId` | Pestaña. |
| `parentId` | Nodo padre, o `null`. |
| `kind` | `"folder"` (Tema 1), `"category"` (Exámenes) o `"column"` (Examen unidad 1). Solo las columnas llevan notas. |
| `name` | Texto visible. |
| `weight` | Peso **relativo entre hermanos**. 60 y 40 equivalen a 3 y 2. `0` = no cuenta. |
| `order` | Orden entre hermanos. |
| `calc` | Solo carpetas y categorías: `"weighted"` (media ponderada, por defecto), `"mean"` (media aritmética), `"sum"` (suma), `"max"` (nota más alta) o `"min"` (más baja). |
| `type` | Solo columnas: `"number"`, `"rubric"`, `"icon"`, `"color"` o `"text"`. |
| `max` | Columnas `number`: nota máxima o número de preguntas (por defecto 10). La celda guarda los puntos o aciertos (4 de 8 = `4`) y para la media se pasa a escala de 10 (4/8 → 5). Carpetas en modo `sum`: tope de la suma. |
| `rubricId` | Solo columnas `rubric`: id de la rúbrica de la biblioteca. |
| `options` | Solo `icon` y `color`: `[{ "key": "😀", "label": "Muy bien", "value": 10 }]`. `value: null` = no cuenta. En `color`, `key` es el color (`"#2e7d32"`). |
| `date?`, `description?` | Opcionales. |
| `round?` | Redondeo propio: `{ step: 1 \| 0.5 \| 0.25 \| 0.1, mode: "nearest" \| "up" \| "down", useInCalc?: true }`. Se ve en la tabla; con `useInCalc`, la media de arriba usa el valor redondeado. |

### `grades`: notas
`id` = `"<columnId>|<studentId>"`.

| Campo | Notas |
| --- | --- |
| `columnId`, `studentId` | |
| `value` | Número en columnas `number` (en la escala de `max`), o `"NP"` (no presentado: cuenta como 0); la `key` de la opción en `icon`/`color`; texto en `text`; `null` si solo hay comentario. |
| `comment?` | Comentario de la celda («No vino y no se pudo evaluar»). |
| `rubric?` | Columnas `rubric`: nivel elegido por criterio, `{ "<criterionId>": "<levelId>" }`. `value` guarda la nota 0-10 resultante. |

### `attendance`: asistencia
`id` = `"<groupId>|<AAAA-MM-DD>|<studentId>"`. `status`: `"P"` presente, `"F"` falta,
`"FJ"` falta justificada, `"R"` retraso. `comment?`.

### `rubrics`: biblioteca de rúbricas
Se reutilizan en cualquier columna de cualquier cuaderno.

| Campo | Notas |
| --- | --- |
| `name`, `subject?`, `description?`, `order`, `folder?` | `folder`: carpeta de la biblioteca. |
| `levels` | `[{ "id", "label": "Excelente", "score": 10, "color?": "#4caf50" }]`, de menor a mayor. Sin `color`, de rojo a verde según la puntuación. |
| `criteria` | `[{ "id", "name": "Pronunciación", "weight": 1, "descriptors": { "<levelId>": "Pronuncia con claridad" } }]` |

Nota de una rúbrica: en cada criterio elegido, `score / score máximo × 10`; luego media
ponderada por `weight`. Los criterios sin elegir no cuentan.

### `requests`: peticiones a Claude
`groupId?`, `notebookId?`, `text`, `createdAt` (ISO), `status` (`"pendiente"`, `"hecho"`, `"no se pudo"`), `answer?`.

### Currículo LOMLOE
Las columnas pueden llevar `criteria?: string[]`, los códigos de los criterios de evaluación que evalúan («2.1»),
del área y curso del cuaderno. La nota de un criterio es la media (0-10) de las columnas que lo evalúan; la de una
competencia específica («2»), la media de sus criterios con nota. Los textos están en
`src/data/curriculo-madrid-primaria.json` (Decreto 61/2022 de la Comunidad de Madrid), no en el archivo de datos.

### `periods`: franjas del horario
`start` («09:00»), `end`, `label?` (si tiene, p. ej. «Recreo», no es de clase), `order`.

### `slots`: horario semanal
id = `${day}|${periodId}` (day 1 = lunes … 5 = viernes). `notebookId?` o `text?` («Guardia»).

### `sessions`: planificador y cuaderno de clase
id = `${date}|${periodId}`; las sesiones fuera del horario usan `periodId = "nb:<notebookId>"`.
`date`, `periodId`, `notebookId?` (solo si ese día difiere del horario: el horario de `slots` se repite todas las semanas), `title?` (título corto: «Examen», «Pág. 52»), `plan?` (detalle opcional), `homework?`, `links?` (`[{ url, title? }]`, recursos de la sesión), `diary?` (qué se hizo), `done?`. Al retrasar o adelantar se mueven `title`, `plan`, `homework` y `links`.

### `days`: días no lectivos
id = fecha `AAAA-MM-DD`. `note?` («Fiesta local»).

### `juntas`: junta de evaluación
`scope`, `ref`, `period` (`"T1"`, `"T2"`… o `"F"` = final del curso), `studentId?`, `grade?`, `text?`.
- `nb|<notebookId>|<period>|<studentId>`: `grade?` nota de junta puesta a mano (sustituye a la calculada) y `text?` observación.
- `nb|<notebookId>|<period>`: `text` = valoración de la asignatura para la junta.
- `group|<groupId>|<period>|<studentId>`: `text` = observación del alumno en la hoja de notas del grupo.
  Además, **informe por alumno**: `profiles?` (ids de plantilla: `bien`, `suspende`, `justo`, `comp`, `nee`, `altas`,
  `absentismo`, `convivencia`, `nuevo` o propias), `report?` (texto para la junta), `family?` (texto para la familia, sin notas) y
  `measures?` `[{ id, text, who?, area?, result?: "si" | "parte" | "no" }]` (medidas; `result` se rellena en la junta siguiente).
- `group|<groupId>|<period>`: acta de la junta: `text` = valoración general del grupo, `acta: { date?, who? (asistentes), agreements? }`.

Plantillas de informe: `settings.informes.reportTpls` (solo las cambiadas y las propias; las de serie están en `src/model/informe.ts`).

Nota de junta: la manual si existe; si no, 4 para los alumnos de compensatoria en esa
asignatura (la real se ve tachada) y, si no, la redondeada.

### `templates`: plantillas de estructura (y de colores: `scope: "colors"` con `bands`)
`name`, `scope` (`"topic"`: un tema que se añade numerado «Tema N»; `"term"`: una pestaña entera), `subject?`, `nodes`: árbol de
`{ kind, name, weight, calc?, type?, max?, rubricId?, options?, description?, criteria?, children? }`, sin ids ni notas.
Las plantillas «de serie» (Matemáticas 10/50/10/30, Sociales 70/30…) no se guardan: están en `src/model/templates.ts`.

Escalas de niveles de rúbrica: `scope: "levels"`, `levels: [{ label, score, color? }]` (de menor a mayor), `isDefault?`
(solo una; es la que llevan las rúbricas nuevas y la que se pide a Claude). Sin ninguna por defecto se usa la de serie:
Necesita mejora 2 · En proceso 5 · Satisfactorio 7 · Excelente 10 (`src/model/rubricLevels.ts`).

### `annotations`: anotaciones de la ficha del alumno
`studentId`, `date`, `kind` (`"positivo"`, `"negativo"`, `"familia"` = reunión o contacto con la familia, `"nota"`), `text`, `notebookId?`.

### `events`: calendario de eventos
Tutorías, exámenes, reuniones, salidas… Se sincronizan con Google Calendar en los dos sentidos.

| Campo | Notas |
| --- | --- |
| `title` | «Tutoría con la familia de …», «Examen tema 3», «Claustro». |
| `kind` | `"tutoria"`, `"examen"`, `"reunion"`, `"salida"`, `"formacion"` u `"otro"`. Da el color (también en Google Calendar). |
| `date` | Día (`AAAA-MM-DD`). |
| `start?`, `endTime?` | Horas `"16:30"`, `"17:15"`. **Sin `start` es de todo el día.** Sin `endTime`, dura una hora. |
| `end?` | Último día (incluido) si dura varios días. |
| `groupId?`, `notebookId?`, `studentId?` | Para quién es. Con `studentId`, la cita sale en la ficha del alumno. |
| `place?`, `notes?` | Lugar y notas. |
| `remind?` | Avisos, en **minutos antes** del inicio: `[1440, 30]` = un día antes y media hora antes. En los de todo el día, minutos antes de las 0:00 de ese día (`900` = la víspera a las 9:00). `[]` = sin aviso. |
| `gcalId?` | Solo en eventos creados en Google Calendar: su id allí. No lo pongas en los que crees. |

Avisos habituales: tutoría `[1440, 30]`, examen `[1440]`, reunión `[30]`, salida (todo el día) `[900]`.

**Claude añade un evento** escribiendo un archivo de cambios en «Cuaderno del profesor – Claude» con el registro completo
(id nuevo, p. ej. `"ev_claude_20261218_tutoria"`, `_ts` = ahora y `_dev: "claude"`). Al sincronizar, la app lo fusiona y lo
sube a Google Calendar. Para cambiar uno, se copia el registro entero, se cambia lo necesario y se pone `_ts` nuevo; para
borrarlo, `_del: true`.

```json
{
  "schema": "cuaderno-del-profesor/v1",
  "events": {
    "ev_claude_20261218_tutoria": {
      "id": "ev_claude_20261218_tutoria", "title": "Tutoría con la familia", "kind": "tutoria",
      "date": "2026-12-18", "start": "16:30", "endTime": "17:15", "place": "Aula de 3.º",
      "remind": [1440, 30], "_ts": 1797500000000, "_dev": "claude"
    }
  }
}
```

### Datos de familia del alumno (en `students`)
`contacts?: [{ name, relation?, phone?, phone2?, email?, canPickUp?, notes? }]` (familia y personas de contacto;
`canPickUp` = autorizado a recogerle), `health?` (alergias, medicación), `family?` (con quién vive, situación familiar),
`birthDate?` (`AAAA-MM-DD`), `nia?`, `fileNo?` (nº de expediente), `address?`, `phone?`, `phoneUrgent?`, `email?`,
`history?: [{ text, author?, course?, date? }]` (lo que cuentan otros profesores o de cursos anteriores).
En `contacts`, `guardian?` = tutor legal y `phone2` es el teléfono de urgencias.
Son datos sensibles: no salen en los PDF ni en los informes.

`extra?: [{ label, value }]`: «Más datos» de la ficha (ficha inicial). En `groups`, `fichaFields?: string[]` son los
apartados que salen en la ficha de todos los alumnos del grupo.

### `notes` y `noteFolders`: apartado «Anotaciones»
`notes`: `folder` (nombre de la carpeta), `title?`, `text`, `date`, `tags?: string[]` (minúsculas, sin #), `groupId?`,
`studentIds?` (salen también en su ficha), `pinned?`. `noteFolders`: carpetas creadas por el maestro (`name`, `order`);
las de serie (Tutoría, Reuniones de ciclo, Claustro, CCP, Formación, Familias, Ideas para clase, Otros) no se guardan.

### `tutorias`: tutorías con la familia
`studentId`, `date`, `with?` (con quién), `summary?`, `photos?: string[]`. Las fotos no van en el cuaderno: son ids de
archivo (`f_…`) guardados en el dispositivo (IndexedDB `cuaderno-archivos`) y, con Drive, en
`Cuaderno del profesor/archivos/<id>.jpg` (ver `src/model/files.ts`).

### Órdenes de Claude
Además de archivos con colecciones para fusionar, en la carpeta «Cuaderno del profesor – Claude» puede haber archivos de
órdenes (`"cuaderno-acciones": 1`) que usan nombres en vez de ids. Ver `docs/CLAUDE-CHAT.md`.

### `holidays`: vacaciones y festivos
`{ id, name, from, to }` (fechas `AAAA-MM-DD`, `to` incluido; igual que `from` si es un solo día). Sus días son no lectivos
igual que los de `days`: salen sombreados con el nombre y el planificador se los salta al retrasar o adelantar.

### Nota del evento en la ficha del alumno
Si un evento tiene alumno y nota, y se marca «Guardar la nota también en la ficha», la app mantiene una anotación con id
`a_ev_<id del evento>` (tipo `familia` en tutorías, `nota` en lo demás; texto «título: nota»). Se actualiza al editar el evento
y se borra con él.

### `todos`: lista de tareas del maestro
`{ id, text, order, due?, time?, important?, done?, doneOn?, notebookId?, groupId?, phone? }`.
`due` es la fecha (`AAAA-MM-DD`; sin ella, «sin fecha»), `time` la hora del aviso. Con `phone: true` y fecha,
la app mantiene un evento en `events` con id `ev_t_<id de la tarea>` (título «✅ …», aviso a la hora o a las 08:00)
que viaja a Google Calendar; se quita al marcar la tarea como hecha o al borrarla. Si Claude añade una tarea,
basta con `text`, `order` y, si acaso, `due`: el evento lo crea la app al editarla.
`gtaskId` es el id de la tarea en la lista «Cuaderno» de Google Tasks (lo pone la app al subirla; no lo inventes).

## Archivos en Google Drive

| Carpeta | Quién escribe | Contenido |
| --- | --- | --- |
| `Cuaderno del profesor/` | la app | `cuaderno.json` (el cuaderno completo) y `copias/cuaderno-AAAA-MM-DD.json` (30 últimas). |
| `Cuaderno del profesor – Claude/` | Claude | `cambios-*.json`: archivos de cambios. `LEEME.txt`. |

Un **archivo de cambios** tiene la misma forma que el cuaderno pero solo con los registros
que cambian (completos), cada uno con `_ts` nuevo y `_dev: "claude"`. La app los fusiona al
sincronizar y no vuelve a aplicar uno que ya aplicó (salvo que se modifique). Como la fusión
es por registro y gana el más reciente, aplicarlo dos veces no cambia nada.

Para responder a una petición, el archivo de cambios incluye el registro de `requests`
con `status: "hecho"` y `answer` con un resumen de lo hecho.

## Cómo se calcula la nota

1. Cada columna da un valor de 0 a 10, o **nada** si la celda está vacía, es de texto
   o la opción no tiene valor. **Vacío no es 0.**
2. Una carpeta o categoría combina los hijos **que tienen valor** (y peso > 0) según `calc`:
   media ponderada (los pesos se reparten entre los que tienen nota), media aritmética,
   suma (las columnas aportan su nota tal cual, en sus puntos, con tope `max`), máxima o mínima.
3. La nota final de la pestaña es la media ponderada de lo que cuelga directamente de ella.
4. La nota final del curso es la media ponderada (por `weight` de cada pestaña) de las pestañas con nota.
5. La nota redondeada aplica `rounding` del cuaderno sobre la decimal.

Ejemplo: Tema 1 con Exámenes (60) y Trabajo (40). Un alumno sin ningún examen
puntuado tiene como nota del tema su media de Trabajo, no un 0 ponderado.

## Ejemplo mínimo

```json
{
  "schema": "cuaderno-del-profesor/v1",
  "groups": { "g1": { "id": "g1", "name": "3.º A", "order": 0, "_ts": 1765880000000, "_dev": "claude" } },
  "students": { "s1": { "id": "s1", "groupId": "g1", "firstName": "Ana", "lastName": "López", "order": 0, "_ts": 1765880000000, "_dev": "claude" } },
  "notebooks": { "nb1": { "id": "nb1", "groupId": "g1", "subject": "Inglés", "order": 0, "rounding": "half-up", "_ts": 1765880000000, "_dev": "claude" } },
  "terms": { "t1": { "id": "t1", "notebookId": "nb1", "name": "2.º trimestre", "order": 1, "_ts": 1765880000000, "_dev": "claude" } },
  "nodes": {
    "n1": { "id": "n1", "termId": "t1", "parentId": null, "kind": "folder", "name": "Tema 2", "weight": 1, "order": 0, "_ts": 1765880000000, "_dev": "claude" },
    "n2": { "id": "n2", "termId": "t1", "parentId": "n1", "kind": "column", "name": "Speaking: verb to be", "weight": 10, "order": 0, "type": "number", "max": 10, "_ts": 1765880000000, "_dev": "claude" }
  },
  "grades": { "n2|s1": { "id": "n2|s1", "columnId": "n2", "studentId": "s1", "value": 7.5, "comment": "Mejora la pronunciación", "_ts": 1765880000000, "_dev": "claude" } },
  "attendance": {}
}
```

## Cambios de esquema

Si el formato cambia, `schema` pasará a `v2` y la app incluirá un conversor.
La app rechaza archivos con un `schema` que no conoce, sin tocar los datos que ya tiene.

## resources (biblioteca de recursos)
`{ id, folder, title, url?, fileId?, fileName?, size?, notes?, tags?, subject? }`. Un recurso es un enlace (`url`) o un archivo (`fileId`). Los archivos se guardan en el dispositivo y se suben a la carpeta `archivos` de Drive; las fotos tienen id `f_xxx` (en Drive `f_xxx.jpg`) y el resto `f_xxx.ext` (mismo nombre en Drive). En una sesión del planificador, un archivo se enlaza como `recurso:<id>`.

## checklists y checks (listas de control)
`checklists`: `{ id, groupId, name, order, items: [{ id, name, date?, subs? }], states: [{ key, symbol, label, color, done? }] }`. Las casillas (`items`) se añaden, renombran, mueven o quitan durante el curso. Con `subs` (p. ej. `["Entregada","Devuelta"]`) una casilla tiene un paso por columna.
`checks`: `{ id: "<columna>|<alumno>", listId, itemId, studentId, value, note? }`. `itemId` es el id de la casilla o, con pasos, `"<casilla>~<n.º de paso>"`. `value` es la `key` de un estado (o null).

## sanctions (castigos)
`{ id, studentId, groupId, date, what, reason?, seriesId, notebookId? }`: un registro por alumno y día. Su tarea es `todos["td_cs_<id>"]` (importante, con fecha); el castigo está **cumplido** si esa tarea está `done`. La anotación 👎 de la ficha es `annotations["a_cs_<seriesId>_<studentId>"]`.

## watchRules (reglas de vigilancia)
`{ id, name, groupId?, studentId?, what: 'faltas'|'injustificadas'|'justificadas'|'retrasos'|'negativos', count, period: 'mes'|'seguidas'|'dias', days?, task?, important?, phone?, off? }`.
Al saltar, la app crea la tarea `todos["td_w_<regla>_<alumno>_<clave>"]` (clave = mes, inicio de la racha o fecha en que se cruzó el umbral) solo si no existe ni existió.
Avisos automáticos de «A vigilar» (no se guardan): umbrales por grupo en `groups[id].alertRules`; vistos en `students[id].alertsSeen`.

## prints (🖨 Imprimir)

`prints[id]` con id `pr_<eventId>` (los pedidos: `pr_…` o `pr_c_<orden>`): `{ kind: 'tutoria' | 'junta' | 'absentismo' | 'dia' | 'seguimiento' | 'libre' | 'archivo' | 'clases', fileId?, fileName? (documento subido: el archivo va aparte, como las fotos de las tutorías), eventId?, tplId?, from?, to?, studentId?, groupId?, period? (T1/T2/T3/F), date, time?, title,
text? (guion de la tutoría cambiado a mano), printed? (AAAA-MM-DD), created }`. Lo crea la app sola; uno quitado (`_del`) no vuelve.
La tarea que lo acompaña es `todos['td_pr_<eventId>']`. Ajustes en `settings.imprimir.prints` = `{ tutoria, junta, days, remindAt, clases?, clasesAt? }`. Informe de clases del día: `prints['pr_cl_<fecha>']` (kind `clases`; el texto sale de `sessions[].plan` y `.diary`) y tarea `todos['td_cl_<fecha>']` con aviso a `clasesAt`; plantillas propias en `settings.imprimir.docTpls` = `[{ id, name, text }]`.

Correos (src/model/mail.ts): correos de EducaMadrid ya atendidos por órdenes de Claude en `settings.correo.mail` = `{ seen: { <id de Gmail>: { st: "hecho"|"ignorado", at } } }` (se olvidan a los 90 días). Lo creado desde un correo lleva ids `…_c_m<id>_<tipo>` (p. ej. `ev_c_m19a2…_evento`), los mismos venga de la app o de Claude.

## settings de entrenar
`plan-semana`: `{ days: [1..7], gym, run, at: 'HH:MM', notify }`, lo que se elige en «Proponer mi semana». `entrenador`: `{ text, date }`, el último mensaje del entrenador. Los récords, la racha y el calendario no se guardan: se calculan (`src/model/entreno.ts`). En `health.acts`, `k1` y `k5` son el kilómetro y los 5 km más rápidos de esa carrera, en segundos.

## health (Mi día › Yo)
`health['h_<fecha>']`: lo que dice el reloj de ese día, sacado de la API personal oficial de Garmin (`src/model/health.ts`, `src/sync/garmin.ts`). `{ date, steps, stepGoal, rhr (pulso en reposo), bb / bbHigh / bbLow (Body Battery), stress, intense (min), sleep / deep / light / rem / awake (min), score, bed, wake, need, hrv, hrvLow, hrvHigh, hrvStatus, acts: [{ id, type, name, start, min, km, hr, kcal, load, vo2, sets: [{ c (tipo de Garmin), s (series), r (reps en total), kg (máximo) }] }] }`. Lo escribe solo la app nativa del móvil; la clave está en su localStorage y nunca en el cuaderno. Uso personal: Garmin no permite el comercial.
