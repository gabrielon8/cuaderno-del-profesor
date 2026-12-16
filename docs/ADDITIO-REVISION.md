# Revisión de Additio: uso real, comparativa con la app e ideas

Fecha: 16-12-2026.

**Fuente.** La revisión la hizo Claude in Chrome en el navegador del maestro, solo mirando. No se cambió, exportó ni descargó nada. La comparación con la app se ha comprobado leyendo el código de este repositorio (`src/model/*.ts`, `src/ui/*.tsx`), no solo el README.

Este documento no contiene nombres de alumnos, notas, observaciones ni comentarios de celda: solo estructura y cifras.

---

## (a) Qué uso de verdad en Additio

### 1. Grupos y asignaturas

- Hay **7 grupos** de Additio dentro de una carpeta de curso «26-27»:
  - Tutoría 3.º
  - Lengua 3.º
  - Matemáticas 3.º
  - Inglés 3.º
  - Sociales 3.º
  - Inglés 4.º
  - MAE 3.º
- Los cinco grupos de 3.º comparten los **mismos 23 alumnos**. Inglés 4.º tiene otros 23. MAE es un **subgrupo de 5** alumnos de 3.º.
- En Additio cada «grupo» es en realidad *grupo + asignatura*. En la app eso equivale a **3 grupos de alumnos** (3.º, 4.º y el subgrupo MAE) con **7 cuadernos**.
- Uso real:
  - Tutoría: sí. Tiene 9 columnas de iconos y texto, unas 100 marcas de icono y 3 comentarios.
  - Las 5 asignaturas con notas: sí, en el 1.er trimestre.
  - MAE: está vacío, sin columnas.

### 2. Estructura de los cuadernos

| Elemento | Uso real |
|---|---|
| Pestañas | Una por trimestre (3 por asignatura). Lengua e Inglés 4.º tienen además una «Primera pestaña» con pocas columnas. En Sociales, la «Primera pestaña» hace de 1.er trimestre. En Matemáticas, el 1.º se llama «Prueba 1.º trimestre». |
| Pestañas con datos | Solo la del **1.er trimestre** de cada asignatura. 2.º y 3.º están vacíos o solo tienen estructura (Matemáticas tiene datos sueltos de prueba). |
| Carpetas | «Tema N». En el 1.er trimestre hay unos 4 en Lengua y Matemáticas y unos 2 en Inglés y Sociales. |
| Categorías por tema | Trabajo · Exámenes · categoría propia (Lectura / Cálculo mental / Speaking) · Participación. Sociales solo usa Examen y Participación. |
| Columnas | Unas 20-30 por trimestre y asignatura. Ejemplos: «Deberes», «Deberes 2», «Examen unidad N», «Participación 1», «Actividad del tema». |
| Tipos de columna | Casi todo es **numérico 0-10 con decimales**. Los iconos solo se usan en Tutoría. Hay algunas banderas o iconos sobre celdas numéricas en Inglés 3.º. |
| Pesos | Trabajo 10 %, Exámenes 50 %, categoría propia 10 %, Participación 20 %. **Suman 90 % por error.** |
| Cálculo | La categoría es la media de sus columnas. El tema es la media ponderada de sus categorías. El trimestre es la media aritmética de sus temas. |
| Celdas vacías | **No cuentan** (no son un 0). Los «no presentado» se marcan con un comentario. |
| Redondeo | Hay una columna final sin redondear y otra **redondeada a entero**; esta segunda es la que va al boletín. |
| Comentarios en celdas | **15** en total, de tipo «no hace el examen», «sin acabar» o «no vino». |
| Compensatoria | Regla imprescindible. En el informe, algunos alumnos salen con un 4 y su nota real tachada. La marca va **por alumno y asignatura**. |

Restos que no se deben importar:
- Pestañas de 2.º y 3.º trimestre vacías.
- Un «Tema 1» duplicado dentro de Lengua.
- Una columna vacía «k» en Matemáticas.
- Erratas («Exámen», «LEctura»).
- Datos de prueba.

### 3. Rúbricas

- **Sí se usan:** unas **29 rúbricas** en **5 carpetas** (Lengua, Matemáticas, Inglés, Educación Física y general). **5** se hicieron con la IA de Additio.
- La revisión no detalla cuántas están vinculadas a columnas ni con qué niveles o puntos. Hay que comprobarlo al importar.

### 4. Criterios y competencias LOMLOE

- **Están cargados pero sin usar:** 1 grupo de competencias clave, 7 grupos de competencias específicas y 8 de criterios (Matemáticas, Lengua, Ciencias, Inglés y EF de 1.º-3.º).
- Inglés 3.º tiene las pestañas de competencias clave, competencias específicas y criterios.
- **Ninguna columna está vinculada a criterios**, así que no sale ningún informe por competencias.

### 5. Asistencia, anotaciones y comentarios

- **Asistencia:** no se usa. Existe un tipo «Asistencia», pero no hay ningún pase de lista.
- **Anotaciones:** sí se usan. Hay **4 carpetas** (tareas pendientes, centro, tutoría y recursos) y algunas anotaciones por alumno. Son notas del profesor, no solo del alumno.
- **Comentarios en celdas:** sí (15, ver punto 2).
- **Comportamiento con positivos y negativos:** la revisión no lo recoge como usado.

### 6. Planificador, horario, diario y recursos

- **Horario:** sí. **23 sesiones a la semana**:
  - Lengua 6
  - Matemáticas 5
  - Inglés 3.º 4
  - Inglés 4.º 4
  - Sociales 2
  - MAE 2
- **Programación semanal (diario de sesiones):** sí. Cada sesión lleva su actividad (páginas del libro, examen, Plickers…).
- **Calendario:** sí. Unos **4 eventos por semana** (exámenes, tutorías y salidas).
- **Recursos (archivos):** sí. Unos **35 archivos** en carpetas: Imprimir, Compensatoria, Profesor y una por asignatura.
- **Unidades didácticas y proyectos:** poco (8, varias de prueba).
- **Quizzes:** casi vacío (2, uno de prueba).
- **Fuera de Additio:** se usa **Plickers**. Sus medias se pasan a mano a la columna de examen.

### 7. Informes y exportaciones

- **Informes:** sí. Hay **3 informes guardados** de evaluación trimestral por grupo.
- **Tipos de evaluación:**
  - 7 de serie: texto, numérico, selector 0-10, selector 0-100, Insuficiente–Sobresaliente, A–E y caras.
  - Propios: Asistencia, Sí/No y Deberes, más 2 de prueba.
- **Valores condicionales:** 1, que convierte la nota numérica en texto (Insuficiente…Sobresaliente).
- **Exportar, copiar o compartir grupo e importar alumnos o notas:** existen, pero no se ve si se han usado.

### 8. Otras funciones

| Función | Estado |
|---|---|
| Plano de clase | Vacío: cuadrícula por defecto, sin pupitres ni fotos. |
| Alumno aleatorio | Existe; no consta que se use. |
| Familias (contactar, enviar nota) | No se usa. |
| Google Classroom, Moodle y Teams | Sin vincular. |
| Magic Box (IA) | Existe; solo se ha usado para crear rúbricas. |

**Resumen del uso real:** cuaderno numérico con la plantilla por temas, comentarios en celdas, compensatoria en informes, rúbricas (biblioteca grande), horario, programación por sesión, calendario, anotaciones del profesor, archivos e informes trimestrales.

---

## (b) Additio tiene | mi app ya lo tiene | falta

Las rutas indican dónde está en el código. «✔︎» significa que está comprobado en el código.

| Additio tiene (y lo uso) | Mi app ya lo tiene | Falta |
|---|---|---|
| Grupos con alumnos | ✔︎ `Group`, `Student` (`types.ts`), importar CSV/Excel (`importStudents.ts`, `Students.tsx`) | — |
| Varias asignaturas con los mismos alumnos | ✔︎ Un grupo con varios cuadernos (`Notebook.groupId`) | — |
| Subgrupo (MAE: 5 de los 23) | ✘ `Student.groupId` es único: habría que crear otro grupo con copias de los alumnos | Elegir qué alumnos entran en un cuaderno (`Notebook.studentIds?`) |
| Pestaña por trimestre, «Tema N», categorías por asignatura | ✔︎ `createNotebook` + `DEFAULT_CATEGORIES` (`actions.ts`) | Las categorías se crean con **peso 1 cada una** (iguales), no con 10/50/10/20. Tampoco se crean columnas de plantilla («Deberes», «Examen unidad N»). |
| Pesos en % | ✔︎ Pesos relativos normalizados y % mostrado en `NodeEditor.tsx` (`weightPercent`) | **Aviso cuando no suman 100** (con pesos relativos, 10+50+10+20 se reparte sobre 90 sin avisar). |
| Media ponderada, aritmética, suma… | ✔︎ `CalcMode` en `grading.ts` | La pestaña (trimestre) siempre usa media **ponderada** de sus temas (`termValue`). Con temas de peso 1 sale igual que la aritmética, pero no se puede elegir otro modo. |
| Celdas vacías no cuentan | ✔︎ `combine()` en `grading.ts` | — |
| Final sin redondear y redondeado | ✔︎ `roundGrade` (half-up / floor); Excel con «Nota final» y «Redondeada» (`export.ts`) | — |
| Columnas numéricas, iconos, texto, colores | ✔︎ `ColumnType` | Selector 0-100, A–E y Sí/No como presets (se pueden hacer a mano con iconos o colores). |
| Banderas o iconos sobre una celda numérica | ✘ | Marca o bandera por celda, aparte del comentario |
| Comentarios en celdas | ✔︎ `Grade.comment`, clic derecho en `Grid.tsx` | — |
| «No presentado» | ✔︎ «NP» cuenta 0 (`parseGradeInput`) | Que «NP» pueda **no contar** (en Additio se deja vacía con comentario). |
| Compensatoria por alumno y asignatura en informes | ✔︎ `Student.compensatoria`, junta con nota tachada y 4 (`junta.ts`, `Junta.tsx`, `export.ts`) | — |
| Informe trimestral por grupo | ✔︎ Junta por asignatura y hoja del grupo con PDF (`exportJuntaPdf`, `exportGroupSheetPdf`) | Guardar informes como instantáneas con fecha (historial). |
| Nota → texto (Insuficiente…Sobresaliente) | ✔︎ `calOf` en `junta.ts` y `achievement` en `curriculum.ts` | Mostrarlo también en la tabla, si se quiere. |
| Rúbricas (29, en carpetas, algunas con IA) | ✔︎ Biblioteca, columnas de rúbrica, IA con Claude (`rubricAI.ts`), importar de Excel (`rubricImport.ts`) | **Carpetas** de rúbricas (hoy solo hay un campo `subject` y un buscador). |
| Criterios y competencias LOMLOE | ✔︎ Currículo de Madrid, vincular criterios a columnas y pestaña «Competencias» (`curriculum.ts`, `Curriculum.tsx`) | — (en Additio no se usan) |
| Horario semanal | ✔︎ `Period`, `Slot`, `Planner.tsx` | — |
| Programación por sesión | ✔︎ `Session.plan/homework/diary`, adelantar y retrasar | — |
| Calendario de eventos (exámenes, tutorías, salidas) | ✘ Solo días no lectivos (`DayOff`) | **Eventos con fecha** (y, más adelante, Google Calendar) |
| Anotaciones del profesor en carpetas | Parcial: `Annotation` va siempre **ligada a un alumno** | Notas del profesor en carpetas (tareas pendientes, centro, tutoría, recursos) |
| Recursos (35 archivos en carpetas) | Parcial: enlaces por sesión (`SessionLink`) | Biblioteca de recursos por carpeta (enlaces a Drive) |
| Tutoría: checklist con iconos (material, excursión…) | ✔︎ Cuaderno «Tutoría» con columnas de iconos y texto (peso 0 para que no cuenten) | Un cuaderno o pestaña de tipo «lista» sin nota final |
| Asistencia (no se usa) | ✔︎ P / F / FJ / R (`Attendance.tsx`) | — |
| Plano y alumno aleatorio (no se usan) | ✔︎ `seating.ts`, `Seating.tsx` | — |
| Familias, Classroom, Moodle, Teams (no se usan) | ✘ | No hace falta |
| Quizzes y unidades (casi vacíos) | ✘ | No hace falta |
| Importar desde Additio | ✘ (pendiente en el README) | Ver idea A6 |

Todo lo demás que dice el README existe en el código: deshacer y rehacer, copias, Drive (`src/sync/`), pegar notas de Excel, ficha del alumno, diario y PDF.

---

## (c) Ideas priorizadas

### Alta

**A1. Plantilla con los pesos reales y aviso de 100 %.**
- Por qué: es la estructura de las 5 asignaturas con notas y la que más se usa. Hoy la app crea las categorías con peso igual. Además, el 90 % de Additio es un error que se ha arrastrado sin darse cuenta.
- Dónde:
  - En `DEFAULT_CATEGORIES` (`src/model/actions.ts`), poner pesos (Trabajo 10, Exámenes 50, propia 10, Participación 30, o lo que decida el maestro). Valorar también columnas de plantilla («Deberes», «Examen unidad N»).
  - En `NodeEditor.tsx`, avisar cuando los pesos de los hermanos no suman 100.

**A2. Subgrupos (alumnos por cuaderno).**
- Por qué: MAE es un subgrupo de 5 de los 23. Duplicar alumnos rompe la ficha y la hoja del grupo.
- Dónde:
  - Añadir `Notebook.studentIds?: string[]` en `types.ts` (si está vacío, entran todos los del grupo).
  - Filtrar en `Grid.tsx`, `Junta.tsx` y `seating.ts/studentsIn`.
  - Documentarlo en `docs/ESQUEMA.md`.

**A3. Calendario de eventos.**
- Por qué: se usa cada semana (unos 4 eventos: exámenes, tutorías, salidas).
- Dónde:
  - Nueva colección `events` (`id`, `date`, `time?`, `title`, `kind`, `groupId?`, `notebookId?`) en `types.ts`, `COLLECTIONS` y `merge.ts`.
  - Mostrarla en `Planner.tsx` (vista semana) y como lista de próximos eventos.
  - Más adelante, exportar a Google Calendar.

**A4. «No presentado» que no cuente y marca de celda.**
- Por qué: los 15 comentarios son casi todos «no hizo el examen» o «no vino». Hoy «NP» cuenta 0, y Additio deja la celda vacía con comentario.
- Dónde:
  - En `parseGradeInput` y `numericValue` (`grading.ts`): un valor «NE» (no evaluado) que no cuenta y se ve en la celda.
  - Opcionalmente, `Grade.flag` para la bandera (`Grid.tsx`).

**A5. Notas del profesor y recursos en carpetas.**
- Por qué: las anotaciones (4 carpetas) y los recursos (unos 35 archivos) se usan de verdad.
- Dónde:
  - Nueva colección `notes` (`folder`, `title`, `text`, `links?`, `done?` para las tareas pendientes), con una vista nueva `src/ui/Notes.tsx`.
  - Recursos como enlaces a Drive, reutilizando `SessionLink` y `normalizeUrl`. Si se quiere, subir a la carpeta de Drive con `src/sync/drive.ts`.

**A6. Importador de Additio (pendiente en el README).**
- Por qué: hace falta para empezar el 2.º trimestre con la app sin perder el 1.º.
- Qué hay que traducir (sin exportar nada todavía; se hará cuando el maestro saque el Excel):

| Additio | App |
|---|---|
| Carpeta de curso «26-27» | Se ignora (un `Doc` por curso) |
| Grupo «Lengua 3.º» | `Group` «3.º» (único por alumnado) + `Notebook` «Lengua» |
| Grupo «MAE 3.º» | `Notebook` en el grupo «3.º» con `studentIds` (A2) |
| Alumnos | `Student` emparejados **por nombre y apellidos** entre los 5 grupos de 3.º, para no duplicar |
| Pestaña de trimestre | `Term` (se importa **solo el 1.º**; «Primera pestaña» y «Prueba 1.º trimestre» se tratan como 1.º si es la que tiene datos) |
| Carpeta «Tema N» | `Node` folder |
| Categoría con % | `Node` category con `weight` = % |
| Columna numérica | `Node` column `type: 'number'`, `max` |
| Columna de iconos (Tutoría) | `type: 'icon'` con `options` del tipo de evaluación y `weight: 0` |
| Columna de texto | `type: 'text'` |
| Columnas de fórmula (nota de tema, final, redondeada) | **No se importan**: la app las calcula. Se comparan con lo calculado para detectar diferencias. |
| Nota | `Grade.value` |
| Comentario de celda | `Grade.comment` |
| Compensatoria | No viene en Additio: se marca a mano en `Students.tsx` |
| Rúbricas | `Rubric` (nombre, criterios, niveles, puntos, carpeta → `subject` o carpeta, según A7), con el formato de `rubricImport.ts` si se exportan a Excel |
| Horario | `Period` + `Slot` |
| Anotaciones y recursos | `notes` (A5), solo los que el maestro elija |

- Reglas del importador:
  - Saltar pestañas y columnas vacías y nombres basura («k», temas duplicados).
  - Ofrecer corregir erratas.
  - Mostrar una **vista previa** con lo que se crea antes de guardar.
  - Hacer todo en un solo `transact` para poder deshacerlo de una vez.
  - **Comprobar los pesos:** decidir si se importa el 90 % tal cual (la app lo normaliza y daría otra nota que Additio si Additio no normaliza) o si se corrige a 100. Comparar la nota final calculada con la columna de Additio y avisar de las diferencias.
- Dónde: `src/model/importAdditio.ts` (lectura con el mismo lector de Excel que `importStudents.ts`), su test `importAdditio.test.ts` con un Excel de ejemplo **inventado**, y un diálogo en `Settings.tsx` o `Backups.tsx`.
- Lo que falta para construirlo: **un Excel exportado de Additio de ejemplo** (o una copia con nombres falsos) para conocer el formato exacto de cabeceras y fórmulas.

### Media

**A7. Carpetas de rúbricas.**
- Por qué: hay 29 rúbricas en 5 carpetas. Con un buscador solo, se hace incómodo.
- Dónde: `Rubric.folder?` en `types.ts` y agrupar en `Rubrics.tsx`.

**A8. Modo de cálculo del trimestre.**
- Por qué: en Additio el trimestre es la media aritmética de los temas.
- Dónde: `Term.calc?` y usarlo en `termValue` (`grading.ts`). Hoy da lo mismo con temas de peso 1, pero un peso cambiado sin querer lo rompería.

**A9. Informes guardados con fecha.**
- Por qué: hay 3 informes guardados de evaluación trimestral.
- Dónde: guardar una instantánea de la junta (`JuntaNote` con `period` + fecha, o una colección `reports`) y listarla en `Junta.tsx`.

**A10. Presets de tipos de evaluación.**
- Por qué: Sí/No, Deberes (hecho / a medias / no), A–E e Insuficiente–Sobresaliente se usan en Tutoría y en las columnas de Deberes.
- Dónde: más presets junto a `ICON_PRESET` y `COLOR_PRESET` en `actions.ts`.

**A11. Pestaña o cuaderno «Tutoría» tipo lista.**
- Por qué: 9 columnas de control (material, excursión…) que no son nota.
- Dónde: `Notebook.kind?: 'list'` para ocultar finales, medias y junta en `Grid.tsx`.

**A12. Pegar las medias de Plickers.**
- Por qué: hoy se pasan a mano.
- Dónde: ampliar `pasteGrades.ts` para aceptar el CSV de Plickers (por nombre y en %).

### Baja (existe en Additio pero no se usa)

- Pase de lista, plano de clase, alumno aleatorio y vínculos LOMLOE: la app ya los tiene. No hace falta más trabajo ahora.
- Familias, Classroom, Moodle, Teams, quizzes y unidades didácticas: no se usan. **No añadir.**
- Google Calendar: solo cuando exista A3.
