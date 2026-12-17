# Revisión de Additio: qué uso, qué tiene ya la app y qué construir

> **Orden de prioridades: el de [PRIORIDADES.md](PRIORIDADES.md)**, escrito por el maestro. Aquí queda el detalle técnico; donde las prioridades no coincidan, manda PRIORIDADES.md.

Fecha: 16-12-2026.

**Fuentes.** Dos revisiones de Additio, hechas por Claude in Chrome en el navegador del maestro, solo mirando:
1. Una auditoría de la estructura (grupos, pestañas, pesos).
2. Una revisión apartado por apartado del menú lateral: qué uso de verdad.

La comparación con la app está comprobada en el código (`src/model/*.ts`, `src/ui/*.tsx`), no solo en el README.

**Objetivo:** una app propia para **el curso que viene**, con lo que uso de Additio y mejor. No hace falta importar los alumnos ni las asignaturas de este año.

Este documento no contiene nombres de alumnos, notas, observaciones ni comentarios de celda.

Leyenda: ✅ lo uso · 🟡 lo uso poco o a medias · ⬜ existe, pero no lo uso

---

## (a) Qué uso de verdad en Additio

### ✅ Cuaderno de notas

**Grupos**
- Unos 7 «grupos» de Additio por curso: Tutoría 3.º, Lengua 3.º, Matemáticas 3.º, Inglés 3.º, Sociales 3.º, Inglés 4.º y MAE 3.º.
- En realidad son 2 alumnados de 23 (3.º y 4.º) y un **subgrupo de apoyo de 5** (MAE).
- **Cada grupo tiene un color**, que se ve en Hoy, en el horario y en la programación.

**Estructura de cada asignatura**

```
Pestaña = trimestre
 └─ Carpeta «Tema N»
     ├─ Trabajo        (10 %)  → Deberes, Deberes 2
     ├─ Exámenes       (50 %)  → Examen unidad N
     ├─ Propia         (10 %)  → Lectura · Cálculo mental · Speaking
     └─ Participación  (20 %)  → Participación 1, Actividad del tema
 └─ Nota final del trimestre = media de los temas
 └─ Nota final redondeada (va al boletín)
```

- Los pesos suman **90 %** por error: Additio no avisa.
- Sociales es más simple: solo Examen y Participación.

**Cálculos**
- Media ponderada en temas y categorías.
- Las celdas vacías no cuentan.
- La nota final del trimestre es la media de los temas.
- Hay una columna final redondeada aparte.
- Additio también ofrece: media, media ignorando vacías, suma, media con distintas bases y ninguno.

**Redondeo**
- Se configura **por columna** (por ejemplo, hacia arriba a 0,5).
- Se puede elegir que las fórmulas usen el valor redondeado.

**Introducir y marcar celdas**
- **Introducción rápida:** al tocar una celda sale una ventanita con el alumno y el valor, y la casilla «saltar al siguiente alumno». Al pulsar Intro, guarda y pasa al siguiente.
- **Comentarios en celdas** (unos 15) con clic derecho. Las celdas también admiten iconos y marcas.
- **Tutoría como lista de control:** material, ficha de datos, autorizaciones de excursión… Usa iconos o casillas y columnas de texto.
- **Colores por nota** (colores condicionales). Un valor condicional pasa la nota a texto (Insuficiente…Sobresaliente).

**Copiar estructura**
- Se usa, pero arrastra subcarpetas basura. Hace falta **copiar una plantilla limpia**.

### ✅ Hoy

- Es la pantalla de inicio: las sesiones del día según el horario, con el color de cada grupo.
- Tiene botones para ir a la programación y al cuaderno de esa clase.
- Pestañas **Ayer · Hoy · Mañana**.

### ✅ Horario

- Unas **23 sesiones a la semana**: Lengua 6, Matemáticas 5, Inglés 3.º 4, Inglés 4.º 4, Sociales 2 y MAE 2.
- Es la base de Hoy y de la programación.

### ✅ Programación y seguimiento

- **Vista Semana:** cada sesión lleva un **título** de lo que se hace (examen, páginas del libro, Plickers, juego…).
- **Detalle de la sesión:** Objetivos, Recursos, Actividades, Seguimiento, secciones propias y un botón «Generar sesión con IA».
- **Vista Unidades:** las sesiones numeradas a lo largo del curso, por grupo.
- **Uso real:**
  - Solo desde finales de noviembre: el título de 15 a 21 de las 23 sesiones semanales.
  - El detalle, casi nada.

### ✅ Calendario de eventos

- **Uso real:** 3 eventos en septiembre, 3 en octubre, 23 en noviembre y 12 en diciembre (hasta el 16).
- **Qué se apunta:** tutorías con familias (la mayoría), exámenes, reuniones (ciclo, evaluación), salidas, formación y otros.
- **Cada evento:** título, fecha, hora de inicio y fin, y una **anotación ligada**.
- **Fallos de Additio:**
  - No hay tipos ni colores de evento.
  - Los eventos no se vinculan a un grupo ni a un alumno.
- Las vacaciones salen sombreadas y se configuran en Ajustes.

### ✅ Anotaciones del profesor

- **6 carpetas.** Cada nota lleva título, etiquetas, texto con formato y fecha y hora. Hay buscador.
- **Uso real:**
  - Tutoría: unas 24 notas, casi todas de septiembre, una por alumno con la información inicial.
  - 2 notas de reuniones de ciclo y algunas sueltas.
  - Las 2 carpetas de «tareas pendientes» están vacías.

### 🟡 Recursos

- Unos **46 recursos** en 4 carpetas (Imprimir, Compensatoria, Profesor y asignaturas).
- Tipos: unos 12 PDF, 5 PowerPoint, Word, imágenes y unos **9 enlaces** (vídeos, Wordwall…).
- Se pueden vincular a sesiones y a celdas.
- **Uso real:** casi todos son del curso pasado.

### 🟡 Rúbricas

- **30 rúbricas en 5 carpetas.** Unas 8 son de este curso y 5 están hechas **con IA**.
- **Formato:** criterios (nombre y descripción) × niveles con puntos (Excelente 10, Satisfactorio 7, En proceso 5, Necesita mejora 2), con una barra de color de verde a rojo.
- **Para qué:** sobre todo **expresión oral**. También evaluación inicial, listas de control de material y escritura (redacción, carta, dictado).
- No consta que estén vinculadas a columnas.

### 🟡 Tipos de evaluación

- Se usan: numérico 0-10 (casi todo), iconos o casillas (Tutoría) y texto.
- Additio trae además: selectores 0-10 y 0-100, Insuficiente…Sobresaliente, A–E, caras, Asistencia y Sí/No.

### ⬜ Lo que no uso

- **Informes:** los 3 que hay (de septiembre) están **vacíos**. Los informes de junta se hacen **fuera de Additio** y son justo lo que Additio no resuelve.
- **Asistencia:** no hay ningún pase de lista.
- **Plano de clase:** sin configurar.
- **Competencias y criterios LOMLOE:** cargados, pero sin vincular a columnas.
- **Quizzes y unidades didácticas:** solo datos de prueba.
- **Familias, Classroom, Moodle, Teams, grupos de trabajo, importar notas:** no se usan.
- **Alumno aleatorio y Magic Box:** no se puede saber si se usan.
- **Fuera de Additio:** **Plickers** para pruebas rápidas; sus medias se pasan a mano al cuaderno.

---

## (b) Additio | mi app ya lo tiene | falta

Las rutas indican dónde está en el código. «✔︎» significa que está comprobado en el código; «✘», que no existe.

| Additio (lo que uso) | Mi app ya lo tiene | Falta |
|---|---|---|
| Grupos y alumnos | ✔︎ `Group`, `Student`, importar CSV/Excel (`importStudents.ts`) | — |
| **Color por grupo** | ✘ | `Group.color` (o por cuaderno) usado en Hoy, horario, planificador y pestañas |
| Varias asignaturas por alumnado | ✔︎ Grupo con varios cuadernos (`Notebook.groupId`) | — |
| **Subgrupo** (MAE: 5 de 23) | ✘ `Student.groupId` es único | Alumnos por cuaderno (`Notebook.studentIds?`) |
| Trimestres → temas → categorías → columnas | ✔︎ `Term`, `Node` (folder/category/column), `createNotebook` | — |
| Pesos en % | ✔︎ Pesos relativos y % mostrado (`weightPercent`, `NodeEditor.tsx`) | **Aviso si no suman 100 %**. La plantilla crea las categorías con peso igual (1), no 10/50/10/20 (`DEFAULT_CATEGORIES`). |
| Media ponderada, media, suma; vacías no cuentan | ✔︎ `CalcMode` + `combine()` en `grading.ts` | El trimestre siempre usa media ponderada (`termValue`): no se puede elegir otro modo |
| **Redondeo por columna** (a 0,5…) y usarlo en fórmulas | Parcial: redondeo por cuaderno, solo a entero (`Notebook.rounding`: half-up / floor) | Redondeo por columna o carpeta: paso (1, 0,5, 0,25), dirección y «usar redondeado» |
| Final y final redondeada | ✔︎ En la tabla y en Excel (`export.ts`) | — |
| **Introducción rápida** (ventanita + siguiente alumno) | Parcial: se escribe en la celda y con Intro baja al siguiente (`Grid.tsx`) | Modo «columna a columna» en el móvil: tarjeta grande con nombre, teclado numérico, Intro = siguiente, saltar a los vacíos |
| Comentarios en celdas | ✔︎ `Grade.comment`, clic derecho o pulsación larga | — |
| Icono o marca sobre una celda numérica | ✘ | `Grade.flag` (⚑, ⭐, ❗…) que se muestre en la esquina |
| Tutoría como lista de control | ✔︎ Columnas de iconos o texto con peso 0 | Una casilla ✓/✗ de un solo toque; cuaderno «lista» sin finales |
| **Colores por nota** en las celdas | Parcial: solo la columna final redondeada (`calOf` en `Grid.tsx:378`) | Colorear cualquier celda o media numérica (activable) |
| Nota → texto (IN…SB) | ✔︎ `calOf` (`junta.ts`), `achievement` (`curriculum.ts`) | Mostrarlo en la tabla (opcional) |
| Copiar estructura | ✔︎ `copyNode`, `copyTermStructure` (`actions.ts`) | **Plantillas guardadas con nombre** («Plantilla Lengua») que se aplican limpias a cualquier pestaña o cuaderno |
| **Hoy** (Ayer/Hoy/Mañana, accesos directos) | Parcial: tarjeta «Hoy» en el inicio que abre el planificador (`TodayCard`, `App.tsx:280`) | Ayer y Mañana, color del grupo, título de la sesión y botones «Programación» y «Cuaderno» por sesión |
| Horario semanal | ✔︎ `Period`, `Slot`, `Planner.tsx` | — |
| Programación: título por sesión | ✔︎ `Session.plan` (con adelantar y retrasar), deberes, diario y enlaces | Campo de **título corto** separado del detalle; vista de unidades o sesiones numeradas (opcional) |
| Detalle de sesión (objetivos, actividades…) y «generar con IA» | Parcial: `plan`, `diary`, `homework`, `links` | Secciones opcionales; IA vía «Pedir a Claude» (`Requests.tsx`) |
| **Calendario de eventos** | ✘ Solo días no lectivos (`DayOff`) | Eventos con tipo, color, hora, grupo y alumno, nota ligada, vista semana y mes; Google Calendar |
| Vacaciones | ✔︎ `DayOff` con nota (`toggleDayOff`) | Periodos (del… al…) en vez de día a día |
| **Anotaciones en carpetas** con etiquetas y buscador | Parcial: `Annotation` ligada a un alumno (positivo, negativo, familia, nota) | Notas del profesor: carpetas, etiquetas, buscador; ficha inicial por alumno |
| Recursos (archivos y enlaces) | Parcial: enlaces por sesión (`SessionLink`) | Biblioteca de recursos en carpetas (enlaces y archivos de Drive), vinculables a sesiones |
| Rúbricas con IA | ✔︎ Biblioteca, columnas de rúbrica, IA (`rubricAI.ts`), importar de Excel (`rubricImport.ts`) | **Carpetas**; niveles por defecto como los tuyos (10/7/5/2); colores de nivel |
| **Informes de junta** (los haces fuera) | ✔︎ Junta por asignatura y hoja del grupo con colores, compensatoria (real tachada + 4), observaciones, borrador de valoración y PDF (`junta.ts`, `Junta.tsx`, `export.ts`) | Probarlo con un trimestre real; guardar el informe con fecha |
| Asistencia, plano, alumno aleatorio, LOMLOE | ✔︎ Todo hecho (`Attendance.tsx`, `seating.ts`, `curriculum.ts`) | — (no lo usas) |
| Familias, Classroom, Moodle, Teams, quizzes, unidades | ✘ | No hace falta |

Todo lo demás que dice el README existe en el código: deshacer y rehacer, copias, Drive (`src/sync/`), pegar notas de Excel, ficha del alumno, diario y PDF.

**Conclusión:** el núcleo del cuaderno y la junta ya están, y la junta es justo lo que Additio no te resuelve. Lo que falta está en el **día a día**: Hoy, calendario, anotaciones, colores y rapidez al poner notas.

---

## (c) Qué construir y en qué orden

### Prioridad alta (lo usas cada semana)

**1. Calendario de eventos.** ✅ Hecho (16-12-2026): `src/model/calendar.ts`, `src/sync/gcal.ts`, `src/ui/Calendar.tsx`, con sincronización con Google Calendar y avisos.
- Por qué: 23 eventos en noviembre y 12 en diciembre (la mayoría, tutorías con familias). Es lo más usado que la app no tiene, y Additio lo hace mal (sin tipos, colores ni grupo).
- Qué:
  - Tipos con color: tutoría, examen, reunión, salida, formación, otro.
  - Fecha, hora de inicio y fin, grupo o cuaderno y alumno (opcionales).
  - Nota ligada al evento.
  - Vistas semana y mes, y periodos de vacaciones.
- Dónde:
  - Nueva colección `events` en `types.ts` (y en `COLLECTIONS`, `emptyDoc`, `merge.ts` y `docs/ESQUEMA.md`).
  - Funciones en `src/model/calendar.ts` con su test.
  - Vista nueva `src/ui/Calendar.tsx`; los eventos también aparecen en `Planner.tsx` y en Hoy.
  - Si un evento lleva alumno, se ve en la ficha (`StudentFile.tsx`).
  - Un examen puede crear su columna en el cuaderno.
  - Google Calendar, más adelante.

**2. Introducción rápida de notas.** ✅ Hecho (16-12-2026): `src/ui/QuickEntry.tsx`.
- Por qué: es lo que más se hace en el cuaderno (casi todo numérico 0-10), y en el móvil la tabla es estrecha.
- Qué: un modo «poner notas a una columna», con una tarjeta grande con el nombre del alumno, teclado numérico, Intro = guardar y siguiente, saltar a los vacíos, y comentario o NP a mano.
- Dónde: componente en `Grid.tsx` (o `QuickEntry.tsx`), reutilizando `parseGradeInput` y `setGrade`.

**3. Plantillas limpias y pesos que sumen 100 %.** ✅ Hecho (17-12-2026): `src/model/templates.ts`, `src/ui/Templates.tsx`.
- Por qué: cada trimestre y asignatura repite la misma estructura, y copiar en Additio deja basura y pesos que suman 90 %.
- Qué:
  - Plantillas guardadas con nombre (temas, categorías, columnas y pesos, sin notas), que se aplican a una pestaña o a un cuaderno nuevo.
  - Plantillas por defecto con 10/50/10/30 o lo que elijas.
  - Aviso visible cuando los pesos no suman 100.
- Dónde: colección `templates` (o en `DEFAULT_CATEGORIES`), `copyTermStructure` como base (`actions.ts`), y el aviso en `NodeEditor.tsx` y en la cabecera de la tabla.

**4. Anotaciones del profesor.**
- Por qué: hay 6 carpetas, unas 24 notas de información inicial de tutoría y actas de reuniones de ciclo.
- Qué:
  - Notas con carpeta, etiquetas, fecha, texto y buscador.
  - Opcionalmente, ligadas a un alumno (la ficha inicial), a un evento o a un grupo.
- Dónde:
  - Ampliar `Annotation` (`studentId` opcional, `folder`, `title`, `tags`) o crear una colección `notes`.
  - Vista `src/ui/Notes.tsx`.
  - Mostrar en `StudentFile.tsx` las notas del alumno.

### Prioridad media (lo usas a menudo o la app lo hace a medias)

**5. Colores por nota en las celdas.**
- Por qué: los usas en Additio, y en la app solo se colorea la final redondeada.
- Dónde: reutilizar `calOf` (`junta.ts`) en las celdas numéricas y en las medias de `Grid.tsx`, con un interruptor en Ajustes.

**6. Redondeo por columna o carpeta.**
- Por qué: Additio lo permite (por ejemplo, a 0,5 hacia arriba) y se puede usar en las fórmulas.
- Dónde: `Node.round?: { step, mode, useInCalc }` y aplicarlo en `nodeValue` (`grading.ts`). Lo que hay ahora (`Notebook.rounding`) se queda para la final.

**7. Subgrupos.**
- Por qué: MAE (5 de 23) y apoyos.
- Dónde: `Notebook.studentIds?` y filtrar en `Grid.tsx`, `Junta.tsx`, `Attendance.tsx` y `seating.ts`.

**8. Lista de control y marcas en celdas.**
- Por qué: Tutoría (material, autorizaciones…) y las banderas sobre notas.
- Dónde:
  - Preset «✓ / ✗» de un toque en `ICON_PRESET` (`actions.ts`).
  - `Notebook.kind: 'list'` para ocultar finales y junta.
  - `Grade.flag`.

**9. Rúbricas: carpetas y tus niveles.**
- Por qué: 30 rúbricas en 5 carpetas, sobre todo de expresión oral, hechas con IA.
- Dónde:
  - `Rubric.folder?` y agrupar en `Rubrics.tsx`.
  - Niveles por defecto Excelente 10 · Satisfactorio 7 · En proceso 5 · Necesita mejora 2 en `newRubricTemplate` y `LEVEL_NAMES` (`rubricAI.ts`).
  - Colores de verde a rojo.

**10. Programación: título corto por sesión.**
- Por qué: rellenas el título de casi todas las sesiones y casi nunca el detalle.
- Dónde:
  - `Session.title` separado de `plan` (`planner.ts`, `Planner.tsx`), visible en Hoy.
  - «Generar sesión con IA» a través de «Pedir a Claude».

### Prioridad baja (poco uso o ya resuelto)

- **Pantalla «Hoy» completa y color por grupo** (bajada a baja a petición del maestro, 16-12-2026): Ayer · Hoy · Mañana, cada sesión con su color, título y botones «Programación» y «Cuaderno». Hoy ya hay una tarjeta «Hoy» en Inicio con las clases y los eventos de la semana. Dónde: `TodayCard` (`App.tsx`) y `Group.color` o `Notebook.color`.
- **Recursos:** biblioteca de enlaces y archivos de Drive en carpetas, vinculable a sesiones. Hoy casi no subes nada; los enlaces por sesión ya existen.
- **Pegar medias de Plickers:** ampliar `pasteGrades.ts`.
- **Informes de junta:** ya están hechos. Falta probarlos con el 1.er trimestre real y, si hace falta, guardar el informe con fecha.
- **Ya hechos y que no usas:** asistencia, plano, alumno aleatorio y LOMLOE. No tocar.
- **No hacer:** familias, Classroom, Moodle, Teams, quizzes y unidades didácticas.
- **Importador de Additio:** ya no hace falta, porque el curso que viene empieza de cero con plantillas (idea 4). Si alguna vez se quiere traer el 1.er trimestre o las rúbricas, la traducción sería:
  - grupo de Additio → `Group` (por alumnado) + `Notebook` (por asignatura);
  - pestaña → `Term`; carpeta → `Node` folder; categoría con % → `Node` category con `weight`;
  - columna → `Node` column; nota → `Grade.value`; comentario → `Grade.comment`;
  - las columnas de fórmula no se importan, porque se recalculan;
  - hace falta un Excel exportado de ejemplo.
