# Trabajar con Claude desde el chat

El maestro le dice a Claude cosas como «hoy en 3.º A no han venido Nerea, Javi y Pepe» o le manda una foto
con los datos de las familias, y Claude lo apunta en la app. **Claude no toca la app ni sus datos directamente:**
deja un archivo de órdenes en el Drive del cuaderno y la app lo aplica al sincronizar (en cada dispositivo en el
que esté abierta, sin duplicar nada) y enseña un aviso con lo que ha hecho y lo que no ha podido hacer.

## Qué hace falta

- La app conectada a Google Drive (Copias y datos › Google Drive) con la Gmail del cuaderno.
- **El conector de Google Drive de Claude conectado a esa misma Gmail** (claude.ai › Configuración › Conectores).
  Mientras esté conectado a otra cuenta, Claude no ve el cuaderno ni puede dejar órdenes.
- Visto bueno del centro para usarlo con datos reales (datos de menores y de sus familias): **concedido**; la app se usa con datos reales desde el 8 de enero de 2027.

## Sin conector de Drive (p. ej. con Claude gratis)

En la app, **Alumnos** o **💾 Copias y datos** › **«📋 Instrucciones para Claude»** › Copiar. Se pega al principio de un chat
nuevo: lleva las órdenes (resumidas en `src/model/claudeGuide.ts`), la fecha de hoy y, si se marca, los grupos, alumnos y
columnas del trimestre. Claude contesta con un bloque y el maestro lo pega en «✦ Pegar lo que te dé Claude».
Si se añade una orden nueva, añádela también en `claudeGuide.ts`.

## Qué hace Claude (instrucciones para la sesión de Claude)

1. Lee `Cuaderno del profesor/cuaderno.json` (solo lectura) para saber los grupos y los nombres completos de los
   alumnos. Esquema en `docs/ESQUEMA.md`. **No lo modifiques.**
2. Busca la carpeta `Cuaderno del profesor – Claude` (créala si no existe) y crea dentro un archivo **JSON normal**
   (no un documento de Google), con nombre `AAAA-MM-DD-hhmm-lo-que-es.json`, por ejemplo `2027-09-15-0915-asistencia-3A.json`.
3. Usa los nombres completos de `cuaderno.json`. Si dudas de a quién se refiere el maestro («Javi» y hay dos Javier),
   pregúntaselo antes de escribir el archivo. La app no se inventa a nadie: lo que no encaje lo deja en el aviso.
4. Dile al maestro qué has dejado y que se aplica la próxima vez que la app sincronice (al abrirla, al volver a ella o
   cada 5 minutos con ella abierta).

## Formato del archivo de órdenes

```json
{
  "cuaderno-acciones": 1,
  "acciones": [
    { "tipo": "asistencia", "grupo": "3.º A", "fecha": "2027-09-15",
      "faltan": ["Nerea López", "Javier Sanz"], "justificadas": [], "retrasos": ["José Pérez"] },
    { "tipo": "familia", "grupo": "3.º A",
      "tabla": "| Alumno | Contacto | Parentesco | Teléfono | Teléfono 2 | Correo | Puede recoger | Alergias y salud | Situación familiar | Fecha de nacimiento | Observaciones |\n| Lucía Gil | Marta Gil | Madre | 600 111 222 | | marta@ejemplo.es | sí | Alergia a frutos secos | Vive con su madre | 12/03/2019 | |" },
    { "tipo": "tarea", "texto": "Fotocopias del examen mañana a las 8 !" },
    { "tipo": "evento", "titulo": "Tutoría con la familia de Lucía", "fecha": "2027-09-20", "inicio": "16:00", "fin": "16:30",
      "clase": "tutoria", "grupo": "3.º A", "alumno": "Lucía Gil", "nota": "Hablar de la lectura", "lugar": "Aula" },
    { "tipo": "anotacion", "grupo": "3.º A", "alumno": "Javier Sanz", "clase": "positivo", "texto": "Ayuda a un compañero", "fecha": "2027-09-15" },
    { "tipo": "alumno", "grupo": "3.º A", "nombre": "Lucía", "apellidos": "Gil Ruiz", "nacimiento": "12/03/2019",
      "nia": "…", "expediente": "…", "direccion": "…", "telefono": "…", "telefonoUrgencias": "…", "correo": "…",
      "salud": "Alergia a frutos secos", "situacionFamiliar": "Vive con su madre", "observaciones": "…",
      "contactos": [ { "nombre": "Marta Gil", "parentesco": "Madre", "telefono": "…", "telefonoUrgencias": "…",
                       "correo": "…", "tutorLegal": true, "recoge": true } ],
      "otrosProfesores": [ { "texto": "Necesita que le anticipen los cambios", "autor": "Tutora de 2.º", "curso": "2.º" } ],
      "otrosDatos": { "Nivel de lectura": "Bueno", "Comedor": "Sí" } },
    { "tipo": "tutoria", "grupo": "3.º A", "alumno": "Lucía Gil", "fecha": "2027-10-05", "con": "Madre",
      "resumen": "Lo hablado y los acuerdos" },
    { "tipo": "apunte", "carpeta": "Reuniones de ciclo", "titulo": "Ciclo 14/10", "texto": "Acuerdos…",
      "etiquetas": ["lectura"], "fecha": "2027-10-14", "grupo": "3.º A", "alumnos": ["Lucía Gil"] }
  ]
}
```

- `fecha`: `AAAA-MM-DD` o `"hoy"` (el día en que la app lo aplica; mejor poner la fecha).
- `asistencia`: los no nombrados quedan **presentes** (`"restoPresentes": false` para no tocarlos).
- `familia`: la misma tabla que devuelve Claude a partir de una foto (Alumnos › «👪 Datos de familias»). Una fila por persona
  de contacto. Los contactos con el mismo nombre y parentesco se actualizan; los demás se añaden.
- `tarea`: el texto se entiende igual que al escribirlo en la app («mañana», «el lunes», «a las 9», «!»). Para **cambiar** una que ya existe: `"cambiar": "<id de la tarea en cuaderno.json>"` con el `texto` y la `fecha` nuevos.
- **«Mi día» (lo personal del maestro):** `"personal": true` en `tarea` o `evento` lo deja fuera del cole.
  - `entreno`: `{ "tipo": "entreno", "fecha": "AAAA-MM-DD", "deporte": "gym", "titulo": "Full body A", "detalle": "…" }`.
    `deporte`: gym, series, carrera, carrera larga, boxeo, comba, bici, abierto, descanso u otro. Hay uno por día y deporte (se actualiza). `"hecho": true` lo marca; `"borrar": true` lo quita.
    `"mover": "AAAA-MM-DD"` lo pasa a otro día (con `"cambiar": true`, lo que hubiera ese día sin hacer se viene a este).
    **`abierto`** = «ese día haré algo, ya veremos qué»: al mirar Garmin, manda lo que hizo de verdad con `"hecho": true` y rellena el abierto.
  - `rutina`: `{ "tipo": "rutina", "nombre": "Full body A", "ejercicios": ["Jalón neutro 2x6-8 RIR1", "Prensa 3x7-9 RIR1"] }`. Pone la rutina **entera** (todos los ejercicios, uno por elemento); `"borrar": true` la quita.
  - `objetivo`: `{ "tipo": "objetivo", "cinco": "25:00" }`, el tiempo que quiere en 5 km.
  - `entrenador`: `{ "tipo": "entrenador", "texto": "…" }`: el mensaje que se ve en Mi día › Yo › «Mi entrenador» (sustituye al anterior; vacío lo quita).
  - `dato` («🔖 Para no olvidar»): `{ "tipo": "dato", "titulo": "Revisión del taller", "categoria": "coche", "fecha": "…", "km": 45000, "proxima": "…", "proximosKm": 60000, "nota": "…" }`. `categoria`: coche, salud, casa, papeles, deporte u otros. Con el mismo título es «lo ha vuelto a hacer».
  - `compra`: `{ "tipo": "compra", "cosas": ["patatas", "leche"] }`.
  - `gasto`: `{ "tipo": "gasto", "importe": 12.5, "concepto": "café", "fecha": "AAAA-MM-DD" }`.
  - `cumple` (`nombre`, `fecha`) y `tope` (`seccion`, `importe` al mes; 0 lo quita).
  - Cuando el maestro pida «mira mi semana», se leen sus actividades en `health` de cuaderno.json (lo trae la app con la API oficial; la app ya marca las hechas) y, solo si faltan, con el conector de Garmin, se marcan las hechas (también las que no estaban previstas, con distancia y tiempo en `titulo`; si hay dos del mismo deporte en un día, juntas en una) y se proponen los entrenos que tocan; se cargan con `entreno` cuando los acepte.
- **El entrenador (chat aparte):** en Mi día › Yo › «📋 Mis datos para el entrenador» se copia el texto con sus normas y sus datos. Si el chat llega a Drive, lee de cuaderno.json
  solo `workouts`, `health` y, de `settings`, `rutina_*`, `peso_*`, `marca5k_*`, `habito_*`, `objetivo-5k` y `entrenador` (nada del cole); enseña el plan y, con su sí, lo deja como archivo de órdenes. Si no llega, el maestro pega el bloque en «✦ Pegar su plan».
- `restaurar`: recupera tareas borradas por error: `{ "tipo": "restaurar", "tareas": ["<id>", …] }` (ids de cuaderno.json). Vuelven sin hacer.
- `apoyos`: lo que recibe cada alumno, para las actas y los informes: `{ "tipo": "apoyos", "grupo": "3.º", "alumnos": ["Sonia", "Carlos"], "comp": true }`. Campos (true o false; solo se cambian los que vienen): `acnee`, `dea`, `refLengua`, `refMate`, `comp` (compensatoria) y `absentismo` (protocolo abierto).
- `evento`: `clase` es `tutoria`, `examen`, `reunion`, `salida`, `formacion` u `otro`.
- `anotacion`: `clase` es `positivo`, `negativo`, `familia` o `nota`.
- `alumno`: crea el alumno si no existe en el grupo (por nombre y apellidos) o completa su ficha. Los contactos se juntan
  por nombre, lo de otros profesores por texto y `observaciones` se añade a lo que ya hubiera. Sirve para pasar a la app
  la hoja de datos de Raíces de principio de curso. **No se guardan DNI/NIE de los adultos**: no hacen falta en el aula.
  `tutorLegal` marca a los tutores legales y `recoge` a los autorizados a recogerle.
- `otrosDatos` (en `alumno`): apartados de «📋 Más datos» de la ficha; un apartado que ya existe se cambia.
- `rubrica`: rúbrica nueva en la biblioteca. Formato:
  `{ "tipo": "rubrica", "nombre": "…", "asignatura": "…", "carpeta": "…", "descripcion": "…",
     "niveles": [ { "nombre": "Necesita mejora", "puntos": 2 }, … ],   // opcional: sin él, los niveles por defecto del maestro
     "criterios": [ { "nombre": "…", "peso": 1, "descriptores": ["del nivel más bajo", …, "del más alto"] } ] }`.
  Antes de crearla, enséñale la rúbrica al maestro en el chat (tabla) y espera su visto bueno.
- `lista`: cambiar el nombre de una lista de control (`{ "tipo": "lista", "grupo": "3.º", "lista": "Tutoría", "nombre": "Tutoría 1.er trimestre" }`) o borrarla (`"borrar": true`).
- `casilla`: listas de control del grupo (☑ Listas). `{ "tipo": "casilla", "grupo": "3.º A", "lista": "Autorizaciones", "casilla": "Granja escuela", "paso": "devuelta", "alumnos": ["Lucía", "Mateo"] }`. Con `"todosMenos": [...]` marca a todos menos esos (y `"restoEstado": "no"` o `"pendiente"` a los que quedan). `estado`: «sí» (por defecto), «no», «pendiente» o el nombre de un estado propio de la lista. Si la lista o la casilla no existen se crean; `"pasos": true` (o un `paso`) la crea con Entregada / Devuelta.
- `recurso`: enlace en la biblioteca «📎 Recursos»: `{ "tipo": "recurso", "titulo": "…", "enlace": "https://…", "carpeta": "Inglés", "etiquetas": ["tema 3"], "notas": "…" }`. Una carpeta dentro de otra se escribe con «/»: `"carpeta": "Sociales/Tema 3 (Anaya)"`. Para guardar un **archivo** (un Word, un PDF…): súbelo a la carpeta «Cuaderno del profesor/archivos» con el nombre `f_<algo>.<ext>` (p. ej. `f_acta1ev3.docx`) y usa `"archivo": "f_acta1ev3.docx", "nombreArchivo": "Acta 1.ª evaluación 3.º.docx"` en lugar de `enlace`.
- `apunte`: anotación del maestro en el apartado «📒 Anotaciones» (carpeta, título, texto, etiquetas). `grupo` y
  `alumnos` son opcionales; si se ponen, sale también en la ficha de esos alumnos.
- `tutoria`: **acta de una tutoría** (historial con la familia y ficha). Si ese alumno ya tiene una tutoría ese día
  (p. ej. la que se apuntó sola al crear el evento «Tutoría con…» en el calendario), el resumen se **añade a esa**; si no,
  se crea. Para otros contactos: `"via": "Llamada"` (o «Nota en la agenda», «Correo», «Videollamada», «A la entrada o
  salida»), con `"motivo"`. Si la familia estaba citada y **no acudió**: `"noAcudio": true` (pon también `"resumen": "La madre no acudió a la tutoría."`); sale «🚫 No acudió», no cuenta como contacto del trimestre y el informe de la junta lo dice. Si no sabes el grupo exacto, basta con el alumno si su nombre no se repite. Las fotos de las hojas hechas a mano se añaden en la propia app.
  Cuando el maestro manda el acta (foto o texto): léela, resume lo hablado y los acuerdos en pocas líneas, enséñale el
  resumen y, con su visto bueno, deja la orden con la **misma fecha** que la tutoría.
- `notas`: notas de una columna (examen, control…). Ejemplo:
  `{ "tipo": "notas", "grupo": "4.º A", "asignatura": "Matemáticas", "trimestre": 1, "columna": "Tema 3 > Exámenes > Examen tema 3", "sobre": 8,
     "notas": [ { "alumno": "Pepe Martín", "nota": "6", "fallos": "divisiones con resto", "fuertes": "cálculo mental" }, { "alumno": "Rosa Vidal", "nota": "NP" } ] }`.
  `nota`: número («7,5»), aciertos sobre el total de la columna («6/8»), «NP» (cuenta 0) o `null` para borrarla; sin `nota`
  solo se añaden comentarios. `columna` es su nombre o la ruta Tema > Categoría > Columna (mira en `cuaderno.json` cómo se
  llaman: `nodes` con `kind` folder/category/column). Si no existe y la ruta lleva carpeta, se crea dentro, sobre `sobre`
  (por defecto 10) y con un % que encaja con los demás. `trimestre`: 1, 2 o 3 (sin él, el de la fecha de hoy).
  `fallos` y `fuertes` van al comentario de la celda (salen en la junta como sugerencia de observación) y a la ficha del
  alumno como «🎯 A mejorar» y «💪 Punto fuerte», con la asignatura, para los informes.
- `observacion`: observación de evaluación para la **junta**: `{ "tipo": "observacion", "grupo": "4.º A", "alumno": "Pepe",
  "asignatura": "Matemáticas", "trimestre": 1, "texto": "…" }`. Se añade a lo que hubiera (`"sustituir": true` para
  cambiarla). Sin `asignatura`, va a la observación general del grupo (Hoja de junta).
- `informe`: **informe del alumno para la junta** (pestaña «📋 Junta › 📝 Informes por alumno» del grupo):
  `{ "tipo": "informe", "grupo": "3.º A", "alumno": "Pepe", "trimestre": 2, "plantillas": ["suspende", "absentismo"],
     "junta": "texto para los maestros", "familia": "texto para el boletín, sin notas y en positivo",
     "medidas": [ { "texto": "Refuerzo de divisiones en clase", "responsable": "Tutor" } ] }`.
  Plantillas de serie: `bien`, `suspende`, `justo`, `comp`, `nee` (DEA/ACNEE), `altas`, `absentismo`, `convivencia`, `nuevo`
  (o el nombre de una propia del maestro). Con `"rellenar": true` y sin textos, la app los escribe con las plantillas. Las medidas
  no se duplican. Antes de dejar la orden, enséñale al maestro los dos textos y espera su visto bueno.
- `juego`: aciertos de «Aventura en el Cole» (lo que copia el botón «📋 Para el cuaderno» del panel del profe del juego):
  `{ "tipo": "juego", "alumnos": [ { "codigo": "LUNA-4827", "apodo": "…", "stats": { "Matemáticas": { "Dividir": [4, 12] } } } ] }`.
  Se une por el «Usuario juego» de cada alumno; los códigos que no encajan salen en el aviso.
  Si se **cambia un código** en el panel del juego: `{ "tipo": "juego", "cambios": [ { "de": "LUNA-4827", "a": "FARO-1234" } ] }` (busca la ficha por el código antiguo; es lo que copia «Copiar para el cuaderno»).
  Para **poner los códigos** en las fichas (de la hoja de códigos del juego): `{ "tipo": "juego", "grupo": "3.º A",
  "codigos": [ { "alumno": "Almagro Ruiz, Dario", "codigo": "HADA-1001" } ] }`. Con `"renombrar": true` deja además el nombre y los apellidos como en la lista («Apellidos, Nombre»; busca primero por el código y luego por el nombre parecido). En la app: Alumnos › «🎮 Juego…» › pegar la lista (y marcar «Cambiar también los nombres»).
- `reunion`: lo tratado en una reunión del cole: `{ "tipo": "reunion", "titulo": "Claustro", "fecha": "2027-01-14", "hora": "14:00", "acuerdos": "…" }`. Si ese día ya está en el calendario, se añade a ella; si no, se crea. Sale en «📁 Documentación › Cuaderno de reuniones». Para el diario de una clase, `sesion` con `diario`.
- `hora`: cambia **una** hora del horario semanal sin tocar el resto: `{ "tipo": "hora", "dia": "lunes", "inicio": "12:30", "texto": "MAE" }` (o `grupo` + `asignatura`; `"quitar": true` la deja libre). Úsala en vez de `horario`, que lo sustituye entero.
- `sesion`: planificador: `{ "tipo": "sesion", "grupo": "3.º A", "asignatura": "Inglés", "fecha": "2027-10-04", "hora": "10:30",
  "titulo": "Pág. 52", "detalle": "…", "deberes": "…", "diario": "lo que se hizo", "hecha": true }`. Sin `hora`, la primera
  sesión de esa asignatura ese día según el horario.
- `limpiar`: borra tareas (`tareas`), anotaciones de ficha (`anotaciones`) y anotaciones del maestro (`apuntes`) por id (leídos de cuaderno.json). `{ "tipo": "limpiar", "tareas": ["td_…"], "anotaciones": ["a_…"] }`. Solo con el visto bueno del maestro.
- `estructura`: carpetas, categorías y columnas de un trimestre, con sus notas dentro (para traer cuadernos de Additio). `{ "tipo": "estructura", "grupo": "3.º", "asignatura": "Matemáticas", "trimestre": 1, "nodos": [ { "nombre": "Nota 1.er trimestre (Additio)", "tipo": "columna", "peso": 100, "notas": [ { "alumno": "…", "nota": "7,25" } ] }, { "nombre": "Detalle Additio", "tipo": "carpeta", "peso": 0, "hijos": [ … ] } ] }`. `tipo`: carpeta, categoria o columna; `valores: "texto"` para columnas de texto; `calculo`: ponderada, media o suma. Aplicarla dos veces no duplica nada.
- `cuaderno` con `"borrar": true`: borra la asignatura, sus notas y sus horas del horario (solo con el sí del maestro).
- `cuaderno`: asignatura dentro de un grupo. `{ "tipo": "cuaderno", "grupo": "3.º", "asignatura": "Matemáticas", "color": "#d4a5a5" }`
  (si ya existe, solo cambia el color).
- `horario`: **sustituye** el horario semanal entero (franjas y casillas; se repite todas las semanas).
  `{ "tipo": "horario", "franjas": [{ "inicio": "09:00", "fin": "10:00" }, { "inicio": "12:00", "fin": "12:30", "nombre": "Recreo" }],
  "clases": [{ "dia": "lunes", "inicio": "09:00", "grupo": "3.º", "asignatura": "Matemáticas" }, { "dia": "viernes", "inicio": "12:30", "texto": "Guardia" }] }`.
  Antes, los grupos y cuadernos tienen que existir (mándalos antes en la misma orden). Enseña el horario al maestro y espera su sí.
- `grupo`: crear, renombrar o borrar un grupo. `{ "tipo": "grupo", "grupo": "4.º A", "crear": true, "curso": "4.º Primaria" }`,
  `{ "tipo": "grupo", "grupo": "3.º A", "nombre": "3.º B" }`, `{ "tipo": "grupo", "grupo": "3.º A", "borrar": true }`.
  Borrar quita también sus alumnos, cuadernos, notas, asistencia, castigos, listas, tutorías, anotaciones, tareas y eventos
  (se puede deshacer con ↶ en ese dispositivo). **Antes de borrar, enseña al maestro qué grupo y cuántos alumnos, y espera su sí.**
  Si hay dos grupos con el mismo nombre, añade `"id"` (el de `groups`).
- `vigilancia`: regla que el maestro manda vigilar. La app la comprueba sola y, al saltar, el alumno sale en rojo en
  «🔔 A vigilar» y se crea **una sola vez** la tarea (importante; con `"aviso": true`, también aviso a las 9:00 en el móvil).
  `{ "tipo": "vigilancia", "nombre": "Absentismo", "que": "faltas injustificadas", "cuantas": 5, "periodo": "mes", "tarea": "Llamar a la familia" }`
  (sin `grupo`: todos los grupos). Solo un alumno: `"grupo": "3.º A", "alumno": "Pepe", "cuantas": 3, "periodo": "seguidas"`.
  `que`: faltas (F y FJ) · faltas injustificadas · faltas justificadas · retrasos · negativos. `periodo`: `"mes"` (mes natural),
  `"seguidas"` (días seguidos en que se pasó lista) o un número de días (`30` = últimos 30 días). `cuantas` es «a partir de»:
  si dice «más de 5», confirma si quiere 5 o 6. Misma `nombre` + grupo + alumno = se edita esa regla; `"quitar": true` la borra;
  `"activa": false` la pausa. Las reglas están en `watchRules`.
- `castigo`: `{ "tipo": "castigo", "grupo": "3.º A", "alumnos": ["Pepe", "Rosa"], "que": "Sin recreo", "motivo": "Pelea", "fecha": "2027-10-07", "dias": 2 }`
  (`dias` lectivos seguidos desde `fecha`, saltando el fin de semana; o `"fechas": [...]`). Cada día queda como tarea importante
  (contador rojo, widget de Google Tasks y aviso a las 9:00 salvo `"aviso": false`), en el recreo del planificador, en la
  asistencia y como 👎 en la ficha. «Pepe ya ha cumplido» → `{ "tipo": "castigo", "grupo": "3.º A", "alumnos": ["Pepe"], "fecha": "hoy", "cumplido": true }`.
  «¿Quién está castigado hoy?» → mira `sanctions` (y si su tarea `td_cs_<id>` está `done`).
- `documento`: papel para imprimir que queda en «🖨 Imprimir» (el maestro lo revisa y saca el PDF).
  `{ "tipo": "documento", "clase": "absentismo", "grupo": "3.º A", "alumno": "Pepe", "desde": "2027-01-08", "hasta": "2027-02-28" }`.
  `clase`: `absentismo` (faltas sin justificar, justificadas y retrasos con fechas, días lectivos, % y contactos con la familia),
  `seguimiento` (cómo va en cada área, puntos fuertes, lo que trabajar, lo que se repite, asistencia y conducta), `libre`
  (cualquier otra cosa, con `titulo`: borrador con todo lo apuntado en esas fechas), `"plantilla": "nombre"` (plantilla propia del
  maestro, guardada con «💾 Guardar como plantilla»; sus huecos `{alumno}`, `{faltas}`… se rellenan solos) o `dia`
  (con `fecha`: asistencia, clases y lo que se hizo, lo apuntado del alumno y hueco para contar lo que pasó). Con `texto`, ese
  texto sustituye al generado (p. ej. el informe de un incidente redactado con el maestro; enséñaselo antes).
- `vacaciones`: día o periodo no lectivo: `{ "tipo": "vacaciones", "nombre": "Navidad", "desde": "2027-12-23", "hasta": "2028-01-07" }`.

## Qué se puede pedir desde el chat (y qué no)

| En la app | Desde el chat |
|---|---|
| Asistencia | ✅ `asistencia` («hoy faltan todos menos…» = `restoPresentes`) |
| Notas, comentarios de celda, columnas nuevas | ✅ `notas` (las columnas se crean dentro de un tema/categoría que ya exista) |
| Fallos y puntos fuertes para informes | ✅ en `notas` (`fallos`, `fuertes`) o `anotacion` con `clase` `mejora` / `fuerte` |
| Observaciones de la junta | ✅ `observacion` |
| Informe por alumno para la junta y la familia, medidas | ✅ `informe` |
| Ficha del alumno, familia, otros profesores, más datos | ✅ `alumno`, `familia` |
| Tutorías, actas, llamadas (historial con familias) | ✅ `evento` (clase `tutoria` con alumno) y `tutoria` |
| Calendario | ✅ `evento` (también directamente en Google Calendar con el conector) |
| Tareas | ✅ `tarea` |
| Reglas de vigilancia (absentismo, faltas seguidas, retrasos, negativos → aviso + tarea) | ✅ `vigilancia` |
| Castigos (sin recreo…) y marcar cumplidos | ✅ `castigo` |
| Planificador (título, detalle, deberes, diario) y vacaciones | ✅ `sesion`, `vacaciones` |
| Listas de control (autorizaciones Entregada / Devuelta…) | ✅ `casilla` |
| Rúbricas (biblioteca) | ✅ `rubrica` (para evaluar con una rúbrica, da la nota con `notas`) |
| Anotaciones del maestro | ✅ `apunte` |
| Recursos | ✅ `recurso` (enlaces; los archivos se suben en la app) |
| Temas y categorías nuevos, pesos, plantillas, colores, horario, plano | ❌ en la app |
| Fotos (tutorías, alumnos) | ❌ en la app |

**Para contestar** («pásame la lista de hoy», «¿quién no ha devuelto la autorización?», «¿qué notas lleva Pepe?»), lee
`cuaderno.json` y responde en el chat. Ojo: lo que acabas de dejar como orden **aún no está** en `cuaderno.json` hasta que la
app lo aplique y sincronice; si respondes justo después, cuéntalo tú a partir de la orden (p. ej. la lista de hoy = todos los
alumnos del grupo menos los que faltan).

El código está en `src/model/claudeActions.ts` y se aplica desde `src/sync/sync.ts`.

## Fallos de los exámenes y cómo trabaja cada alumno

Cuando el maestro cuente cómo ha ido un examen o una actividad («Pepe falla las divisiones con resto y no repasa»,
«Rosa lee muy bien en voz alta»), apúntalo **siempre**: con la nota, en `notas` (`fallos` y `fuertes`); sin nota, como
`anotacion` con `clase` `mejora` o `fuerte` y la asignatura en el texto («Matemáticas: divisiones con resto»).
Escribe cada fallo con pocas palabras y las mismas palabras clave cada vez («divisiones», «llevadas», «ortografía: b/v»):
así la app ve que **se repite** (2 veces o más) y lo pone primero en el informe de la junta («🎯 Se repite») y en
«🗒 Preparar tutoría» («Lo que se repite»). Si ves que algo se repite, díselo al maestro y propón una medida.

## Junta de evaluación (informe por alumno)

Para «prepárame la junta de 3.º A» o «el informe de Pepe»: lee `cuaderno.json` (notas, `annotations` 🎯/💪, asistencia,
`sanctions`, `tutorias`, las medidas del trimestre anterior en `juntas`) y, por alumno, elige las plantillas que le encajan
y redacta dos textos: **para la junta** (concreto: áreas, lo que se repite, medidas con responsable) y **para la familia**
(sin notas, empezando por lo positivo y con propuestas para casa). Enséñaselos y, con su sí, deja órdenes `informe`.
En la app, sin Claude: «✦ Rellenar los vacíos» hace lo mismo con las plantillas.

## «¿A quién tengo que vigilar?»

La app calcula sola los avisos de **alumnos a vigilar** (`src/model/alerts.ts`, sin guardarlos): faltas (F y FJ),
retrasos y negativos 👎 en los últimos `dias`; `suspensos` notas seguidas por debajo de 5 en una asignatura (NP cuenta);
castigos sin cumplir; y listas de control con fecha en los próximos `entregas` días a las que le falta un paso.
Umbrales por grupo en `groups[id].alertRules` (por defecto 30 días, 3 faltas, 3 retrasos, 3 negativos, 2 suspensos, 7 días).
Los que el maestro marcó como vistos están en `students[id].alertsSeen` (claves; no repetirlos).
Si lo pregunta en el chat, aplica esas mismas reglas al `cuaderno.json` y contesta con una lista corta por alumno,
y sugiere tutoría a quien tenga 2 o más avisos y ningún contacto con la familia en 2 meses.

## Preparar una tutoría (informe para hablar con la familia)

Cuando el maestro diga «tengo tutoría con Pepe» o «prepárame la tutoría de Pepe», Claude **no deja ninguna orden**:
lee `cuaderno.json` y le escribe en el chat un informe **cualitativo, no de notas**, para hablar con la familia.

Qué leer de ese alumno (ver `docs/ESQUEMA.md`): `annotations` (sobre todo `fuerte`, `mejora`, `positivo`, `negativo`,
`nota`, de los últimos meses), los `comment` de sus `grades` (los «💪…» y «🎯…» de los exámenes), `juntas` (observaciones
de evaluación), `attendance` del trimestre, `tutorias` anteriores (acuerdos y si se cumplieron), `checks` pendientes de las
listas de control, `extra` (nivel de lectura, información inicial…), `history` (lo que cuentan otros profesores),
`health` y `family`. Las notas sirven solo para saber si va bien o le cuesta en cada área: **no digas cifras**.

Cómo escribirlo (corto, para leerlo en 2 minutos antes de la reunión):
1. **Para empezar, lo positivo**: 2-3 cosas concretas que hace bien (con ejemplos de lo apuntado).
2. **Cómo va en cada área**, en palabras («en Lengua va bien; en Matemáticas le cuestan las divisiones»), y si mejora o baja.
3. **Lo que hay que trabajar**: 2-3 puntos, con el porqué (lo que se ha visto en los exámenes o en clase).
4. **Actitud, convivencia y asistencia**, si hay algo que decir.
5. **Acuerdos de la última tutoría**: si se han cumplido.
6. **Propuestas para casa**: concretas y realistas (p. ej. «leer 15 minutos al día y que os cuente lo leído»).
7. **Preguntas para la familia**.
8. **🔒 Solo para el maestro**: salud, situación familiar y lo que cuentan otros profesores, para tenerlo en cuenta y
   no leerlo tal cual. Tono respetuoso; nada que etiquete al niño.
Si casi no hay nada apuntado, dilo y propón qué observar o apuntar antes de la reunión. Ofrece guardarlo en
«📒 Anotaciones › Tutoría» con una orden `apunte` (solo si el maestro quiere).

En la app hay lo mismo sin redactar: ficha › «👪 Tutorías e historial» › «🗒 Preparar tutoría» (también en el evento de
tutoría del calendario y en la pestaña «👪 Familias» del grupo).

## Sin el conector de Drive

Cualquier bloque de órdenes que Claude dé en el chat se puede **pegar** en la app: botón «✦ Pegar lo que te dé Claude»
en Alumnos o en Copias y datos. Acepta el bloque con o sin las comillas de código, una lista de acciones o una sola
acción. La app dice qué ha hecho y qué no.

Para los datos de familia hay un camino que no necesita que Claude vea el Drive: en Alumnos › «👪 Datos de familias»,
el botón «Abrir Claude con la petición» abre un chat nuevo con las instrucciones; se adjunta la foto, Claude devuelve
la tabla y se pega en la app, que enseña cómo queda antes de guardar.

## Correos de EducaMadrid

El móvil del maestro copia el correo de EducaMadrid a la etiqueta **«EducaMadrid»** de la Gmail del cuaderno.

- **Los lee Claude, no la app** (decisión del maestro, 20-12-2026: las reglas fijas de la app decidían mal). Desde el
  chat o desde las tareas programadas (lunes a viernes, 7:28 y 17:58), Claude lee los correos nuevos de esa etiqueta con
  el conector de Gmail, decide qué hace falta y deja las órdenes en la carpeta de Drive. Por cada correo de familia:
  `tutoria` con `"via": "Correo"` (historial con la familia) y, si piden algo, una `tarea`.
- Con Claude gratis (sin conector de Gmail): el maestro pega el correo en el chat y Claude le da el bloque para
  «✦ Pegar lo que te dé Claude».
- **Cada orden que sale de un correo lleva `"correo": "<id del mensaje de Gmail>"`**: los ids de lo que se crea salen
  de ese id, así que si Claude lo hace dos veces (chat y tarea programada) no se duplica.
- `tarea` admite `"fecha": "AAAA-MM-DD"` (fecha límite).
- En `documento`, el `texto` puede llevar huecos (`{alumno}`, `{grupo}`, `{faltas}`, `{anotaciones}`, `{familia}`…, los mismos de las plantillas propias): la app los rellena con los datos del alumno.
- Ejemplo: `{ "tipo": "documento", "clase": "absentismo", "alumno": "Bruno Vidal", "desde": "2026-09-01", "hasta": "2027-01-10", "correo": "19a2b3c4d5e6f7a8" }`.

## Informe de clases del día

Cada día lectivo con clases, «🖨 Imprimir» tiene el «📝 Informe de clases»: por clase, los contenidos (el `plan` de la sesión en la planificación) y «cómo ha ido» (el `diary`). Si el maestro cuenta en el chat qué ha trabajado o cómo ha ido una clase, va a la sesión de ese día (`sesion` con `detalle` = contenidos o `diario` = cómo ha ido).

## Número de lista
Cada alumno tiene número de lista (`num` en `students`). En cualquier orden se puede nombrar a un alumno por su número dentro del grupo: `"5"`, `"el 5"` o `"nº 5"` (p. ej. `"faltan": ["5", "12"]`). Si el maestro dice un número, úsalo tal cual; si dice un nombre, usa el nombre.

- Ordenar la lista por apellidos (como Raíces) y numerarla 1, 2, 3…: `{ "tipo": "ordenar", "grupo": "3.º A" }`.

## Limpiar alumnos duplicados
`{ "tipo": "limpiar", "alumnos": ["<id>"], "renombrar": [{ "id": "<id>", "nombre": "…", "apellidos": "…" }] }`: quita esos alumnos con todo lo suyo (notas, asistencia, casillas…) y corrige nombres. Usa ids leídos de `cuaderno.json` y pide antes el visto bueno del maestro.
