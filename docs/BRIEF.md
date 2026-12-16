# Cuaderno del profesor propio · Brief para empezar en Claude Code

## Qué es

Una app propia de cuaderno del profesor, al estilo de Additio e iDoceo, hecha a medida para un maestro de Primaria de la Comunidad de Madrid. Va **aparte de Profe 2.0**.

- **Funciona sin internet**, siempre.
- Va como **APK de Android** en varios dispositivos (móvil y tablet) y también como web en el portátil.
- Es para **un solo usuario**, el propio maestro: no hay familias, alumnos ni centro.
- Los datos se quedan en sus dispositivos y en **su Google Drive**. Son datos de menores, así que antes de usarla en serio hay que confirmar con el centro que se puede usar una herramienta propia.

## Contexto del usuario

- **Grupos actuales:** 3.º de Primaria (Matemáticas, Lengua, Inglés y Sociales, unos 23 alumnos) e Inglés de 4.º.
- **Herramientas que usa hoy:** Additio para las notas y Plickers para evaluaciones rápidas. Ha usado iDoceo y le gustaba.
- **Cómo está montado su Additio, que hay que poder reproducir:**
  - Una pestaña por trimestre: «1.º trimestre», «2.º trimestre» y «3.º trimestre».
  - En cada pestaña, carpetas por tema (Tema 1, Tema 2…).
  - Dentro de cada tema, categorías como Trabajo, Exámenes, Cálculo mental, Lectura, Speaking y Participación, cada una con sus columnas (por ejemplo, «Exámen unidad 1»).
  - Al final, «Nota final 1.º trimestre» en decimal y una nota final redondeada.
- Tiene alumnos con DEA y de compensatoria.

## Decisiones ya tomadas

- **No hacen falta:** portal de familias, mensajería, integraciones con Classroom, Teams o Moodle, ni escritura a mano.
- **Soporte técnico:** lo damos Claude y él.
- **Copias de seguridad:** automáticas en su Google Drive, sin que tenga que acordarse. Es la parte más delicada y va desde el primer día.
- **Organizador:** horario y planificación van dentro de la misma app, no en otra.
- **Pensada para trabajar con Claude:**
  - Los datos se guardan también como un archivo legible en una carpeta de su Drive (JSON con un esquema documentado).
  - Así Claude puede leer y escribir notas de golpe, crear columnas y rúbricas y sacar informes, sin ir casilla por casilla como en Additio.

## Funciones por fases

### Fase 1 · Base

- Grupos, alumnos (con foto opcional) e importación desde Excel o CSV.
- Pestañas por trimestre. Dentro de cada una, carpetas y categorías anidadas con pesos, y columnas.
- Nota final calculada sola, en decimal y redondeada.
- Tipos de nota: número, iconos, texto y colores.
- Celda en blanco = no cuenta para la media (no es un 0).
- **Comentario en cada nota** (como el clic derecho de Additio), por ejemplo «No hace el examen» o «No vino y no se pudo evaluar». Debe verse una marca en la celda.
- Asistencia diaria.
- Deshacer y rehacer.
- Almacenamiento local, sincronización entre dispositivos a través de Google Drive y copias automáticas.

### Fase 2 · Junta de evaluación

- **Colores por calificación**, fijos:

  | Calificación | Nota | Color |
  | --- | --- | --- |
  | Insuficiente | 0–4 | Rojo |
  | Suficiente | 5 | Naranja |
  | Bien | 6 | Amarillo |
  | Notable | 7–8 | Azul |
  | Sobresaliente | 9–10 | Verde |

- **Compensatoria:**
  - Se marcan alumnos de compensatoria **por asignatura**.
  - En los informes de la junta aparece su nota real tachada y un **4** al lado.
  - En el cuaderno se guarda la nota real.
- **Informe para la junta, por asignatura**, en PDF: media, aprobados y suspensos con porcentaje, reparto por calificación, lista de suspensos y tabla de alumnos con nota decimal, nota redondeada y calificación.
- **Hoja de notas del grupo:**
  - Una fila por alumno, una columna por asignatura, más media, número de suspensos y una columna de observaciones a mano.
  - Debajo, un resumen por asignatura (insuficientes, suficientes, bienes, notables, sobresalientes, aprobados y % de aprobados) y otro por alumno (cuántos aprueban todo y cuántos suspenden 1, 2, o 3 o más).
- Valoración del grupo para la junta, opcional, con puntos fuertes y débiles por bloque.

### Fase 3 · Organizador

- Horario semanal.
- Planificador y diario por sesión, con la posibilidad de adelantar o retrasar lecciones.
- Anotaciones con fecha.
- **Sincronización con Google Calendar:** lo que se apunta en la app aparece en el móvil con su aviso. Sin conexión, queda pendiente y se envía al recuperarla.

### Fase 4 · Evaluación LOMLOE

- Competencias clave, competencias específicas y criterios de evaluación. El currículo de Madrid se carga una vez.
- **Rúbricas enlazadas a columnas, creadas con Claude.** Ejemplo: el maestro pide «una columna de Speaking con un 10 % en el Tema 2, sobre el verbo *to be*», y Claude crea la columna, la rúbrica con sus niveles y las deja enlazadas.

### Fase 5 · Extras

- Plano de clase y alumno aleatorio.
- Recursos por sesión, con enlaces a Drive.

## Integración con «Aventura en el Cole»

Aventura en el Cole es su juego educativo, al estilo Pokémon, para 3.º.

- Cada niño entra al juego con su usuario, y ese usuario coincide con el alumno del cuaderno.
- El juego guarda qué preguntas falla cada alumno y de qué tema.
- El cuaderno lo muestra **como información aparte, no como nota**. Por ejemplo: «falla la tabla del 7».
- También en la valoración de grupo: «el grupo flojea en la tabla del 7».

## Importar desde Additio

- **Opción preferida:** exportar desde Additio a Excel o CSV (por grupo y pestaña) y escribir un importador que reconstruya pestañas, carpetas, categorías, columnas, pesos y notas.
- **Alternativa:** Claude puede leer Additio desde el navegador, como ya ha hecho, pero es más lento.
- Los comentarios de las celdas y las fórmulas de la nota final hay que comprobarlos a mano después de importar.

## Notas técnicas propuestas, a decidir en Claude Code

- Web app (PWA), empaquetada como APK con Capacitor.
- Datos locales en IndexedDB. Sincronización con Google Drive guardando un registro de cambios con fecha para resolver conflictos entre dispositivos.
- Un archivo JSON con esquema documentado en una carpeta visible de Drive, para que Claude pueda leerlo y escribirlo.
- Exportación a PDF y Excel.
