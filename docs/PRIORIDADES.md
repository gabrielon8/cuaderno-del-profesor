# Funciones de Additio que uso de verdad (para diseñar mi cuaderno del profesor)

> **20-12-2026:** el maestro usa la app **con datos reales desde el 2.º trimestre del curso 2026-27 (8 de enero de 2027)**, con el **visto bueno del centro**. Más adelante pasará a la versión gratis de Claude: todo lo importante tiene que funcionar dentro de la app. Los cambios se publican directamente en `main` y hay que comprobar que GitHub los publica bien.

> **Esta es la lista que manda.** La escribió el maestro. Los cuadernos del 1.er trimestre se traen de Additio con la orden `estructura` (ver `CLAUDE-CHAT.md`). El orden de trabajo es el de «Prioridades para mi app» (al final). `ADDITIO-REVISION.md` queda como detalle técnico.

Revisión del 16-12-2026, hecha solo mirando y apartado por apartado del menú lateral. El objetivo es construir **mi propia app para el curso que viene**, con lo que uso y mejor. No importan ni mis alumnos ni cómo están montadas mis asignaturas este año. Aquí no hay nombres, notas ni observaciones.

Leyenda: ✅ lo uso · 🟡 lo uso poco o a medias · ⬜ existe, pero no lo uso

## Menú lateral de Additio (lo que hay)

- Hoy…
- Evaluación y grupos
- Unidades didácticas y proyectos
- Programación y seguimiento
- Instrumentos de evaluación: Tipos de evaluación, Rúbricas, Quizzes, Valores condicionales, Competencias clave, Competencias específicas, Criterios de evaluación
- Calendario y recursos: Horario, Calendario, Anotaciones, Recursos
- Informes
- Configuración
- Ayuda (no revisada)

## Lo que uso: hay que construirlo

### ✅ Cuaderno de notas (grupos y pestañas)
- Unos 7 grupos por curso: tutoría, asignaturas y un grupo pequeño de apoyo (MAE). Cada grupo tiene su color, que se ve en todas partes (Hoy, horario, programación).
- Una pestaña por trimestre. Dentro, carpetas por tema, categorías (Trabajo, Exámenes, Participación, más una propia de la asignatura) y columnas.
- **Cálculos que uso:** media ponderada por pesos (%) en temas y categorías, con la opción de omitir celdas sin nota; nota final del trimestre como media de los temas; columna final redondeada aparte.
- Additio ofrece estos tipos de cálculo: media, media ignorando vacías, media ponderada, suma, media con distintas bases y ninguno.
- **Redondeo configurable por columna** (por ejemplo, hacia arriba a 0,5), con la opción de usar el valor redondeado en las fórmulas.
- **Introducir notas rápido:** al tocar una celda sale una ventanita con el nombre del alumno y el valor, y una casilla para «saltar al siguiente alumno». Al pulsar Intro se guarda y pasa al siguiente.
- **Comentarios en celdas** con clic derecho («no hizo el examen», «examen sin acabar», «no vino»…). El menú de clic derecho de una celda tiene: Nota, Icono, Comentario, Recursos y Enviar nota.
- **Iconos o marcas en celdas**, sobre todo en Tutoría (casillas tipo lista de control: material, ficha de datos, autorizaciones de excursión…).
  - ✅ **Hecho (18-12-2026):** pestaña «☑ Listas» en cada grupo: listas de control con casillas editables durante el curso (añadir, renombrar, mover, quitar), estados propios (✓ ✗ ⏳…), notas por alumno y casillas con dos pasos (**Entregada** / **Devuelta**). También desde el chat (orden `casilla`).
- **Colores por nota** (colores condicionales).
- Columnas de texto libre (Tutoría).
- Copiar una estructura de un grupo a otro. Ojo: me dejó subcarpetas basura copiadas; mi app debe permitir copiar una **plantilla limpia**.

### ✅ Hoy
- Pantalla de inicio con las sesiones del día sacadas del horario, con el color de cada grupo y botones para ir directamente a la programación y al cuaderno de esa clase.
- Tiene pestañas Ayer, Hoy y Mañana.

### ✅ Horario
- Horario semanal de sesiones por grupo: unas 23 a la semana. Es la base de Hoy y de la programación.

### ✅ Programación y seguimiento (diario de sesiones)
- **Vista Semana:** cada sesión del horario tiene un título de lo que se hace (examen, página del libro, Plickers, juego…).
- **Detalle de cada sesión:** Objetivos, Recursos, Actividades (con «añadir actividad»), Seguimiento, «Añadir sección» y un botón «Generar sesión con IA».
- **Vista Unidades:** una columna por grupo con las fechas del curso y todas las sesiones numeradas a lo largo del año, cada una con fecha y hora.
- **Uso real:** solo lo relleno desde finales de noviembre. Ahí relleno el título de casi todas las sesiones (15-21 de 23 por semana); antes, nada. Uso sobre todo el **título** y casi nada el detalle.

### ✅ Calendario de eventos
- Vistas Semana y Mes. Los días de vacaciones salen sombreados (se configuran en Ajustes).
- **Uso real:** 3 eventos en septiembre, 3 en octubre, 23 en noviembre y 12 en diciembre (hasta hoy). De enero en adelante está vacío.
- **Qué meto:** tutorías con familias (con diferencia lo que más), exámenes, reuniones (ciclo, evaluación…), salidas o excursiones, formación y otros.
- Cada evento tiene título, fecha y hora de inicio y fin, y un botón para **crearle una anotación ligada** (con título, etiquetas y texto con formato).
- Los eventos no se ven vinculados a un grupo, ni hay tipos o colores de evento. Eso hay que mejorarlo en mi app.

### ✅ Anotaciones (notas del profesor)
- Organizadas en 6 carpetas.
- **Uso real:** la carpeta de Tutoría tiene unas 24 notas, casi todas de principios de septiembre (una por alumno, información inicial). Hay 2 notas de reuniones de ciclo y unas pocas más sueltas. Dos carpetas tipo «tareas pendientes» están **vacías**.
- Cada nota lleva título, etiquetas, texto con formato y fecha y hora. Tienen buscador.

### 🟡 Recursos (archivos)
- Unos 46 recursos en 4 carpetas (Imprimir, Compensatoria, Profesor y por asignatura) y sueltos.
- **Tipos:** PDF (~12), PowerPoint (5), Word, imágenes y **enlaces** (~9: vídeos, Wordwall…).
- Los recursos se pueden vincular a sesiones y a celdas.
- **Uso real:** la mayoría son del curso pasado. Este curso apenas he subido nada.

### 🟡 Rúbricas
- 30 rúbricas en 5 carpetas; unas 8 son de este curso y 5 están generadas con IA.
- **Estructura:** filas de criterios (nombre y descripción) × columnas de niveles con puntuación (Excelente 10, Satisfactorio 7, En proceso 5, Necesita mejora 2), con una barra de color de verde a rojo.
- **Para qué las hago:** expresión oral (la mayoría), evaluación inicial, listas de control de material y escritura (redacción, carta, dictado).
- No he comprobado si alguna está vinculada a una columna del cuaderno. Sí sé que las creo, sobre todo con IA.

### 🟡 Tipos de evaluación y valores condicionales
- Tipos de evaluación que uso: numérico 0-10 (casi todo), iconos o casillas (Tutoría) y texto.
- Additio trae también: selector 0-10, selector 0-100, Insuficiente…Sobresaliente, A-E, caras, Asistencia y Sí/No.
- Valores condicionales: 1, que convierte la nota numérica en texto (Insuficiente…Sobresaliente).

## Lo que no uso: se puede dejar fuera o para el final

- ⬜ **Informes:** hay 3 creados en septiembre, pero los 3 están **vacíos**. Los informes de la junta los hago fuera de Additio (PDF con colores, resumen por asignatura y por alumno, y regla de compensatoria). **Mi app sí necesita un buen generador de informes de junta**, porque es justo lo que Additio no me resuelve.
- ⬜ **Asistencia / pase de lista:** no hay pase de lista; solo existe el tipo «Asistencia» sin usar.
- ⬜ **Plano de clase:** sin configurar.
- ⬜ **Competencias y criterios LOMLOE:** están cargados como pestañas especiales, pero no están vinculados a ninguna columna.
- ⬜ **Quizzes:** 2, de prueba.
- ⬜ **Unidades didácticas y proyectos:** 8, casi todas de prueba.
- ⬜ **Contactar con familias, Enviar nota.**
- ⬜ **Google Classroom, Moodle, Teams.**
- ⬜ **Grupos de trabajo e importar notas.**
- ❔ **Alumno aleatorio y Magic Box (IA):** están en el menú de cada grupo, pero no se puede saber si los uso.
- ❔ **Exportar datos, copiar o compartir grupo:** existen. Copiar estructura sí lo he usado.

## Otras opciones de Additio (referencia)
- **Menú de cada grupo:** Programación, Magic Box, Plano de clase, Alumno aleatorio (con «reiniciar ciclo»), Editar grupo, Deshacer/Rehacer, Alumnos (importar alumnos y fotos, edición masiva, importar notas, grupos de trabajo, contactar), Compartir/Copiar (copiar grupo, compartir grupo, compartir o importar estructura, exportar datos), Classroom/Moodle/Teams, Ordenar/Mostrar (ordenar elementos, columnas y pestañas ocultas) y Calendario y eventos del grupo.
- **Ajustes:** datos de usuario, exportar datos, idioma, cómo se muestran los alumnos, alumno aleatorio de ciclo completo, opciones de calendario y **periodos de vacaciones**.

## Prioridades para mi app

1. **Cuaderno:** grupos con color, trimestres → temas → categorías → columnas, pesos que sumen 100 %, cálculos, redondeo configurable, introducción rápida de notas, comentarios e iconos en celdas, colores por nota y **plantillas limpias reutilizables**.
2. **Horario y Programación semanal:** con título por sesión y detalle opcional. ✅ *Hecho (17-12-2026): título por sesión, detalle opcional y horario que se repite todas las semanas (al cambiar la asignatura de una sesión se elige «todas las semanas» o «solo este día»).* *(La pantalla «Hoy» completa —Ayer/Hoy/Mañana— baja a prioridad baja: el maestro no la quiere de momento, 17-12-2026.)*
3. **Calendario de eventos:** mejor que el de Additio, con tipos y colores (tutoría, examen, reunión, salida, formación…), vínculo a grupo y, si quiero, a un alumno; nota ligada al evento; vacaciones y festivos; sincronización con Google Calendar. ✅ *Hecho (17-12-2026): periodos de vacaciones y festivos (sombreados con su nombre; el planificador se los salta) y nota en cada evento, que en tutorías con alumno se guarda también en su ficha.*
4. **Anotaciones:** carpetas, etiquetas, buscador y ficha inicial por alumno. ✅ *Hecho (18-12-2026): apartado «📒 Anotaciones» con carpetas (de serie y propias), etiquetas, fijar arriba y buscador que mira también en las fichas del alumnado; anotaciones ligadas a alumnos (salen en su ficha). Ficha inicial de la clase (apartados comunes rellenados en una tabla), botón «＋ Añadir a la ficha» y PDF de la ficha eligiendo qué sale.*
5. **Informes de junta en PDF** (lo que hoy hago fuera): colores, resúmenes, observaciones y regla de compensatoria.
   - ✅ **Hecho (20-12-2026):** pestaña «📋 Junta» del grupo con tres partes: «📊 Hoja de notas» (la de antes),
     «📝 Informes por alumno» y «📄 Acta». Cada alumno tiene plantillas por perfil, que la app sugiere con sus datos: ✅ va bien,
     ⚠️ suspende, 🟠 aprueba justo o baja, 🧩 compensatoria, 🧩 DEA/ACNEE, ⭐ ampliación, 📅 faltas, 🤝 convivencia y 🆕 recién llegado.
     Puede llevar varias, una o ninguna. Hay dos textos, uno **para la junta** y otro **para la familia**, y **medidas con
     responsable**, que en la junta siguiente se revisan («¿ha funcionado?»). Los **fallos que se repiten** (de los exámenes y
     anotaciones 🎯) salen primero, también en «Preparar tutoría». Las plantillas se pueden cambiar y crear (🧩 Plantillas). Hay
     PDF de los informes, de las familias (una hoja por alumno, sin notas) y del acta. Desde el chat, orden `informe`.
   - ✅ **«Aventura en el Cole» en el informe (20-12-2026):** botón «🎮 Juego» en los informes. Con la clave de profe del juego
     (guardada solo en ese dispositivo), la app trae los aciertos de todos los alumnos y los une con el «Usuario juego» de su ficha.
     Al abrir los informes se actualiza solo (cada 6 h como mucho). Los temas flojos (< 60 % con ≥ 10 preguntas) y los fuertes
     salen en el informe de la junta (con %), en el de la familia (sin %) y en «Preparar tutoría». En el juego: `GET /api/teacher?export=1`
     con lectura permitida solo desde `gabrielon8.github.io`, y el botón «📋 Para el cuaderno» para copiar y pegar si no hay conexión.
6. **Rúbricas** (criterios × niveles) creadas con ayuda de IA y vinculables a columnas. ✅ *Hecho (18-12-2026): carpetas en la biblioteca; niveles de serie Excelente 10 · Satisfactorio 7 · En proceso 5 · Necesita mejora 2 con colores de verde a rojo; «🎚 Mis niveles» para crear y editar escalas propias (nombre, puntos y color) y elegir la de por defecto; cambiar la escala de una rúbrica conservando los descriptores; Claude y la importación usan esos niveles y colores.*
7. **Recursos:** archivos y enlaces, vinculables a sesiones.
   - ✅ **Hecho (18-12-2026):** biblioteca «📎 Recursos» con carpetas (Imprimir, Compensatoria, Profesor, por asignatura…), enlaces y archivos (se guardan en Drive), buscador y etiquetas; se enlazan a sesiones del planificador con «📎 De Recursos…». Claude puede añadir enlaces desde el chat (orden `recurso`).
8. **Más adelante:** pantalla «Hoy» completa (Ayer · Hoy · Mañana, con color por grupo y botones a programación y cuaderno); asistencia, plano de clase, alumno aleatorio, LOMLOE y familias.

## Hecho fuera de la lista
- **🖨 Imprimir** (20-12-2026): apartado en el menú. Unos días antes (2 por defecto) de cada **tutoría con un alumno** y de cada
  **junta de evaluación** del calendario (título con «junta» o «evaluación»), la app deja preparado lo que hay que llevar en papel:
  tutoría → guion (editable, sale de «Preparar tutoría») y hoja de acta para firmar con la familia; junta → rellena con las
  plantillas los informes vacíos y da los PDF de la junta, las familias y el acta. Crea la tarea «🖨 Revisar e imprimir» con
  aviso en el móvil la víspera (20:00 por defecto, vía Google Calendar). Se prepara al abrir la app (`src/model/prints.ts`).
  **Documentos que se piden** («+ Preparar un documento», o desde el chat con la orden `documento`): 📝 **lo que te pidan**
  (documento libre: título + alumno + fechas → borrador con todo lo apuntado: asistencia, áreas, anotaciones, notas, castigos,
  familia, lo que se repite), 📅 absentismo, 📆 lo que pasó un día, 📈 seguimiento. Todos se revisan y cambian antes del PDF.
  **💾 Guardar como plantilla** cualquier documento: el alumno, el grupo y las fechas pasan a huecos (`{alumno}`, `{faltas}`…) y la
  próxima vez sale hecho para otro alumno (`src/model/studentDocs.ts`, `settings.imprimir.docTpls`). Para lo muy raro: Claude
  lo redacta con esos datos y lo deja con `texto`.
  Siguiente paso: que el correo de EducaMadrid (etiqueta de Gmail) cree esos eventos y documentos.
- **Lista de tareas siempre a la vista** (17-12-2026): contador en la barra de arriba (rojo si hay atrasadas), tablero de colores en Inicio, alta escribiendo como se habla y aviso opcional en el móvil vía Google Calendar. En el planificador, botón «✅ Tareas» junto a Horario.
- **Google Tasks conectado** (17-12-2026): las tareas van a la lista «Cuaderno» (widget de Tasks en el móvil), en los dos sentidos. Google Keep no se puede con una Gmail normal (su API es solo para Workspace).

- **Datos de familia en la ficha** (17-12-2026): contactos (teléfonos, correo, quién puede recogerle), alergias y salud, situación familiar y fecha de nacimiento; pegar los de toda la clase de una vez (también la tabla que saca Claude de una foto).
- **Ficha completa y tutorías** (17-12-2026): datos de Raíces (NIA, expediente, dirección, teléfonos, tutores legales y autorizados), «lo que cuentan otros profesores», pestaña «📝 Tutorías» con resumen y fotos de las hojas a mano (se guardan en Drive, carpeta `archivos`), y botón «✦ Pegar lo que te dé Claude» para crear o completar alumnos desde el chat.
- **Trabajar desde el chat de Claude** (17-12-2026): órdenes como «hoy faltan Nerea, Javi y Pepe» que Claude deja en el Drive y la app aplica sola. Conector de Drive de Claude ya conectado a la Gmail del cuaderno (comprobado el 20-12-2026). Sin conector (Claude gratis): botón «📋 Instrucciones para Claude» y pegar el bloque. Ver `docs/CLAUDE-CHAT.md`.

- **Historial con familias** (18-12-2026): las tutorías del calendario con alumno se apuntan solas en su ficha («👪 Tutorías e historial»); el acta (resumen o foto) se añade a esa misma tutoría, también desde el chat. Otros contactos (llamada, agenda, correo…). Pestaña «👪 Familias» en el grupo: último contacto, contactos del trimestre, próximas tutorías y tutorías sin acta. La comunicación con las familias desde la app queda fuera por ahora.
- **Preparar tutoría** (18-12-2026): botón «🗒 Preparar tutoría» con un guion cualitativo (lo que va bien, cómo va en cada área en palabras, lo que hay que trabajar, actitud y asistencia, acuerdos anteriores, pendientes, preguntas, y «solo para ti»). En el chat, «prepárame la tutoría de…» y Claude lo redacta.
- **Alumnos a vigilar y reglas de vigilancia** (18-12-2026): avisos solos en Inicio y en la pestaña «🔔 A vigilar» de cada grupo (faltas, retrasos, negativos, notas seguidas por debajo de 5, castigos sin cumplir, autorizaciones que faltan antes de la fecha), con «✓ Visto» y umbrales por grupo; y reglas propias («5 faltas injustificadas en un mes → tarea Llamar a la familia») que crean la tarea solas. También desde el chat.
- **Castigos** (18-12-2026): pestaña «⛔ Castigos» en el grupo; cada día de castigo es una tarea importante (contador rojo, widget, aviso a las 9:00), sale en el recreo del planificador, en la asistencia y en un botón ⛔ arriba; «sin cumplir» si pasa el día sin marcarlo; queda en la ficha. También desde el chat.
- **Todo desde el chat** (18-12-2026): además de lo anterior, notas de exámenes cantadas (con fallos y puntos fuertes para informes), observaciones de la junta, sesiones del planificador y vacaciones. Tabla completa en `docs/CLAUDE-CHAT.md`.

- **Exportar datos del alumnado** (20-12-2026): Alumnos › «⬇ Exportar datos…», en Excel o PDF, del grupo o de todos. Se elige qué
  sale (nacimiento, DEA y compensatoria, usuario del juego, observaciones, más datos y, marcados con 🔒, secretaría, familia,
  salud y situación familiar). En Excel, los contactos van también en una hoja aparte, una fila por persona.

## Decisiones del 18-12-2026
- **MAE:** se quita del cuaderno (no se usa).
- **Pantalla «Hoy»:** no, de momento.
- **IA dentro de la app:** guardada para más adelante.
- ✅ **Correo de EducaMadrid funcionando (20-12-2026):** en el **móvil Android del maestro** (siempre encendido, en España) con Termux: `curl … /public/correo/movil.sh | bash` (repositorio `correo-educamadrid`, carpeta `android/`). Primera prueba: 50 correos copiados a la etiqueta «EducaMadrid» de la Gmail del cuaderno; luego cada 30 min. El instalador de Windows queda de reserva. **Los correos los lee y decide Claude** (20-12-2026): se probó «📥 Correo» en la app con reglas fijas y decidía mal, así que se quitó. Tareas programadas de Claude (lunes a viernes, 7:28 y 17:58; falta que el maestro les añada los conectores de Gmail y Drive) y, en el chat, «lee mis correos de…». Las órdenes llevan `correo` para no duplicar.
- *Historia:* **Correo de EducaMadrid (en pausa desde el 18-12):** el programa ya está hecho en el repositorio privado `gabrielon8/correo-educamadrid` (copia por IMAP los correos nuevos a la etiqueta «EducaMadrid» de la Gmail del cuaderno), con sus 4 secretos puestos en GitHub. **Bloqueo:** EducaMadrid no acepta IMAP/SMTP desde fuera de España (desde GitHub: `imap.educa.madrid.org:993` y `smtp:465` dan timeout; la web y Gmail sí responden). **Plan:** ejecutarlo en el servidor del padre del maestro, en España: primero probar `timeout 10 bash -c '</dev/tcp/imap.educa.madrid.org/993'` (Linux) o `Test-NetConnection imap.educa.madrid.org -Port 993` (Windows); si llega, instalador con cron cada 30 min y contraseñas en un archivo solo legible por su usuario. Alternativas: el PC con Windows del maestro, un servidor pequeño en España, un Android viejo. Después falta la parte de Claude: tarea programada cada hora que lea esa etiqueta, cree eventos/tareas y mande el resumen del día. Mientras tanto, desactivar la ejecución programada en GitHub para que no falle.

## En pausa (17-12-2026)
- **APK para Android** (18-12-2026): en pausa; el maestro prueba antes «Instalar aplicación» desde Chrome. Plan si se retoma: Trusted Web Activity construida por GitHub Actions, firmada con clave guardada como secreto del repositorio; se actualiza sola con cada publicación.
- **Correo de EducaMadrid → eventos y resumen diario.** Idea: leer los correos que llegan a la cuenta de EducaMadrid, crear en el calendario las reuniones que convoquen y mandar al final del día un resumen. Está en pausa porque EducaMadrid solo deja redirigir el correo a cuentas @madrid.org o @educa.madrid.org, no a Gmail. El maestro quiere retomarlo más adelante; antes hay que tener el visto bueno del centro (el correo lleva datos de alumnos y familias). ✅ **Hecho (20-12-2026):** botón «📋 Pegar convocatoria» en el Calendario: lee el texto pegado en el propio dispositivo (día, hora, lugar, tipo y orden del día; no toma las fechas de la cabecera del correo) y abre el evento para revisarlo (`src/model/convocatoria.ts`).
- **Google Drive y Calendar:** ya conectados con una Gmail dedicada (17-12-2026).

## Avisos y versión gratis (18-12-2026)
- El maestro acabará usando la **versión gratis de Claude**: todo lo importante debe funcionar sin Claude
  (reglas de vigilancia, castigos, tareas y avisos van dentro de la app).
- **Avisos de tareas a horas fijas** (Tareas › «🔔 Avisos en el móvil»): eventos de Google Calendar con aviso,
  rehechos por la app; funcionan con la app cerrada y en el APK. Más adelante: avisos nativos en un APK con Capacitor.
- APK actual: Trusted Web Activity construida en el repo privado `gabrielon8/cuaderno-apk` (Actions › Crear APK).
- ✅ **Hecho (21-12-2026): quitar la barrita del APK.** Repositorio público `gabrielon8.github.io` creado con `.well-known/assetlinks.json`; APK 1.1 rehecho. Antes: Falta crear el repositorio público `gabrielon8.github.io`
  con `.well-known/assetlinks.json` (paquete `io.github.gabrielon8.cuaderno`, huella SHA-256 en el README de
  `cuaderno-apk`) y un `.nojekyll`.
- **Servidor propio del maestro (anunciado 19-12-2026):** desbloquea el correo de EducaMadrid (está en España) y
  permite avisos push de verdad y un puente de chat con la API de Claude para la versión gratis.

- 21-12-2026: «🖨 Imprimir» › «📎 Subir documento»: subir PDF, Word o fotos propios para imprimirlos (se guardan aparte y se suben a la carpeta del cuaderno en Drive).
- 21-12-2026: «🖨 Imprimir» abre directamente la ventana de imprimir. «📝 Informe de clases del día» (lo pidieron en el centro): contenidos de la planificación + «cómo ha ido», con recordatorio a las 14:00 cada día lectivo con clases.

- 21-12-2026: **Apoyos del alumno** (ACNEE, compensatoria, refuerzo de Lengua/Matemáticas, absentismo) en Alumnos › Editar y con la orden `apoyos`. **Acta del centro**: Grupo › 📋 Junta › 📄 Acta › «Rellenar el Word del centro…» rellena el Word que manda el centro (grupo, fecha, n.º de alumnos, características del alumnado y resultados IN/SU/BI/NT/SB por área, del cuaderno o pegando la tabla de Raíces) y lo guarda en Recursos. No se guarda ningún modelo del centro en el repositorio.
- 21-12-2026: **Pantalla de bienvenida para otros coles** (`src/ui/Welcome.tsx`, `src/model/profile.ts`): sale en un dispositivo sin grupos y sin perfil. Pasos: bienvenida (empezar / conectar Drive / ejemplo), datos del maestro (nombre, centro, localidad: salen en «Centro:» y la firma de los documentos, y como huecos {centro} {maestro}), fechas de los trimestres (`termRanges` usa las propias de ese curso), vacaciones y horario típico, primer grupo con alumnos pegados y asignaturas. Se cambia en 💾 Copias y datos › «🏫 Mis datos y curso». Al maestro que pasa por la bienvenida no se le pone la dirección del juego de Gabriel. Pendiente para otros coles: cada maestro nuevo tiene que estar como usuario de prueba en Google Cloud (máx. 100) o verificar la app.
- 21-12-2026: **App nativa (Capacitor)** en `cuaderno-apk/nativa/` (Actions › «Crear app nativa»): paquete `io.github.gabrielon8.cuaderno.nativa`, carga la web publicada y se actualiza sola. Plugin propio «Cuaderno»: token de Google con AuthorizationClient de Android (`nativeTokenProvider` en `src/sync/drive.ts`), guardar en Descargas y abrir, e imprimir (`src/native.ts`). Falta: cliente OAuth de tipo Android en Google Cloud (huella SHA-1 en el README de `cuaderno-apk`) y probarla en el móvil. Después: avisos propios del móvil.

- 21-12-2026: app nativa 2.1 con widget «Hoy» para el escritorio (clases del día, tareas urgentes, botón «Pasar lista»). Arreglado: un dispositivo nuevo volvía a aplicar las órdenes antiguas de Claude (ahora la lista de aplicadas va en el cuaderno).

- 22-12-2026: «☀️ Mi día» (lo personal, separado del cole): las 3 de hoy, agenda, tareas, compra, entrenos de la semana y apuntar con una frase. Con gastos y voz; widget e icono propios en la app nativa 2.7. Pendiente: «Casa» compartida.

- 22-12-2026: «👫 Casa» (compra, planes y gastos comunes con su pareja, que usa iPhone → web) queda **para más adelante**: primero el maestro pule lo suyo. Diseño hablado: compartir solo un archivo de Casa; ella nunca ve el cole ni lo personal; recomendado que su app acceda solo a ese archivo (Google Picker), sin decidir.

- 22-12-2026: Mi día › Gastos: «Subir extracto» (CSV/Excel del banco, en el dispositivo), categorías que aprenden y sin duplicados. Pendiente de probar con el extracto real de su banco.

- 22-12-2026: Gastos por secciones (con secciones propias), por mes, año o todo; el extracto también en PDF (sin escaneos). Pendiente de probar con su banco.

- 22-12-2026: Mi día completo: panel con 4 círculos, topes por sección, gastos fijos, hábitos, menú, cumpleaños, gráfica 5K y resumen semanal, con avisos en la app nativa. Falta que el maestro lo pruebe.

- 22-12-2026: Mi día › rutinas de gym (A, B, A2…) con pesos por día. Cargadas Full body B y A2 (orden de sus capturas, por confirmar). Falta que pase la Full body A.

- 22-12-2026: Rutinas: cronómetro de descanso (con aviso en la app), gráfica de progreso y cambiar un ejercicio por otro parecido (solo ese día o siempre).

- 22-12-2026: Mi día: calendario del mes (y widget «Mi calendario», app 2.9), colores por apartado y «Objetivos» (diarios, semanales o mensuales) en lugar de «Hábitos».

- 22-12-2026: reuniones sobre alumnos concretos (orientación, fundaciones…): la app deja un borrador de qué contar en «🖨 Imprimir» y en el propio evento. Las reuniones generales no.

- 23-12-2026: «Mi día» solo se enseña a quien ya lo usa (tiene datos propios). A quien reciba la app para el cole no le sale. La APK nativa sí lleva el icono y los widgets «Mi día»: a compañeros, pasarles la web.
- 23-12-2026: Mi día › entrenos: boxeo, comba, bici y «Abierto» (se rellena con lo que diga Garmin); fuera fútbol. Botón ⇄ para pasar un entreno a otro día, cambiarlo por el de ese día o retrasar lo que queda de la semana. Órdenes `entreno` con `mover` y `cambiar`.
- 23-12-2026: «🔖 Para no olvidar» en Mi día: revisiones, caducidades y cosas propias, con aviso.
- 23-12-2026: «Mi día» en pestañas (Hoy, Entreno, Vida, Dinero), sin nada del cole. Fuera «las 3», menú, resumen semanal y 5K; cumpleaños solo si hay. Gastos se pueden traer de «Mis tickets». No añadir más funciones hasta mediados de enero de 2027.
- 27-12-2026: **📁 Documentación** (documentos de prácticas que pide Jefatura: programación, diario, registro de asistencia, cuaderno de reuniones y progreso por alumno): se hacen solos con lo apuntado, con lo que falta y PDF por trimestre. **Diario dentro del planificador** (pestaña «📖 Diario» y cuadro en la vista de día). Reuniones con «Qué se trató y acuerdos» (`acuerdos`). App nativa 3.4: widget «Planificador» y «Cole hoy» sin clases. Código: `src/model/practicas.ts`, `practicasPdf.ts`, `src/ui/Docs.tsx`.
- 27-12-2026: **Fotos en las clases** (📷 Foto en el planificador, vista de día y ventana de la sesión; JPG, PNG o PDF; se abren a pantalla completa). Van como enlaces `foto:<id>` de la sesión (`src/model/photos.ts`, `src/ui/Photos.tsx`).
- 27-12-2026: **🙈 Modo privacidad** (botón arriba): solo la clase, sin notas, o un solo alumno. Es una pantalla aparte (`src/ui/Privacy.tsx`): solo lo que se añada ahí lo ven los alumnos.
- 27-12-2026: modo privacidad **🌫 Notas borrosas**: la app normal con las notas desenfocadas y sin poder tocarlas. Si se añade otro sitio que enseñe notas, ponerle la clase `pv-nota` (o usar una tabla `.grid`, que ya se tapa).
- 27-12-2026: **MAE** vuelve al horario (lunes 12:30 y jueves 9:00) solo como hora con texto, sin cuaderno ni notas.
- 27-12-2026: **🏁 Cerrar el día** (Inicio, Planificador y su tarea): lista, qué se hizo (con dictado), deberes y lo que no dio tiempo, que pasa a la clase siguiente. Sustituye a la tarea «Rellenar el informe de clases»; aviso a las 14:00 los días con clase (lo da la app nativa). Acordado: no añadir más cosas hasta haberla usado un par de semanas en clase.
- 28-12-2026: widget «Mi día» **sin entrenos** (ni círculo ni línea); las citas de los próximos 60 días tienen sitio reservado (app nativa 3.5). «Mi calendario» avisa si se apunta algo en un día pasado y se entiende «día 13».
- 29-12-2026: botón **📚 Profe 2.0** en cada clase del planificador (vista Día y ficha de la clase): propone temas por el título, abre tema o examen y los deja como enlace. Si cambian los temas de Profe 2.0, rehacer el índice con `scripts/indice-profe20.cjs`. Descartado crear fichas, exámenes o «qué repasar» en el cuaderno: ya están en Profe 2.0 y en el juego.
- 30-12-2026: **Mi día › Yo**: panel personal con la API personal oficial de Garmin (sueño, VFC, pulso, estrés, pasos, semana y tendencias). Se conecta en la app del móvil pegando la clave (caduca como mucho al año); marca solo los entrenos hechos y rellena los «Abierto». Se oculta con cualquier modo privacidad. No puede ir en una versión que se venda (lo prohíbe Garmin).
- 30-12-2026: **mapa de músculos** en Mi día › Yo (`src/model/musculos.ts`): sale de los ejercicios de la rutina de la app o, si no hay, de los que registra el reloj. Funciona también sin Garmin. Si un ejercicio nuevo sale «sin músculo conocido», añadirlo a `NAMES`.
- 30-12-2026: **Mi día › Yo** reúne todo lo de entrenar y desaparece la pestaña «Entreno»: entreno de hoy, tu semana (previsto y hecho), mi entrenador, músculos, récords (fuerza, 5 km, 1 km y la más larga), sueño, recuperación plegada, calendario de 12 meses con racha, «Qué te sienta bien», tendencias y rutinas. Resumen el domingo y el lunes. Órdenes nuevas: `rutina`, `objetivo` y `entrenador`.
- Idea: mandar los entrenos al reloj con Daash (daash.run), un conector para Claude que no es de Garmin. La API oficial personal solo lee. Pendiente de que el maestro lo conecte.
- 30-12-2026: **«✨ Proponer mi semana»** en Mi día › Yo (reglas fijas en `src/model/planSemana.ts`, sin Claude): días que puede, cuántos de gym y de correr, rota las rutinas, sube el peso si salieron todas las repeticiones, series y carrera larga que avanzan poco a poco y semana suave cada cuatro o si se recupera mal. Aviso el domingo a las 19:00 desde la app nativa. El entrenador (Claude) queda plegado al final. Todas las tarjetas de «Mi día» se pliegan tocando el título.
- El maestro dejará Claude de pago hacia finales de enero de 2027: antes, guardar en Garmin (con Daash, si lo conecta) sus rutinas y las series con los mismos nombres que usa la propuesta (6 × 400 m, 5 × 600 m, 4 × 800 m, 4 × 1 km, 5 × 1 km).
- **30-12-2026: separar «Mi día» en su propia app (aprobado, con dos APK).**
  **Publicada el 30-12-2026** en https://gabrielon8.github.io/mi-dia/ (repositorio `mi-dia`, rama `main`; la rama `mi-dia-app` ya no se usa). Pendientes los pasos 3 a 5.
  Hecho: la app nueva está en la rama `mi-dia-app` de este repositorio (historial propio, solo código) y el segundo APK sale de
  `cuaderno-apk` («Crear app nativa», Qué app = `midia`). Falta: 1) el maestro crea el repositorio público `gabrielon8/mi-dia`;
  2) subir allí la rama como `main` y activar GitHub Pages (fuente «GitHub Actions»); 3) él conecta Drive y pulsa «Traer mis datos»;
  4) cliente OAuth de Android para `io.github.gabrielon8.midia` (misma huella SHA-1) e instalar `MiDia.apk`;
  5) **solo con su visto bueno expreso** y tras usarla unos días: quitar «Mi día» del Cuaderno, sus datos personales y sus widgets
  (antes, avisarle de que las copias antiguas los siguen llevando). Mientras tanto, «Google Tasks» desactivado en Mi día.
- **31-12-2026: separación hecha.** El Cuaderno ya no tiene «Mi día» (pantallas, avisos, Garmin, órdenes personales ni sus
  widgets). Lo personal que quedaba en los datos lo borra el maestro en «Copias y datos › Quitar lo personal».
