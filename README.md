# Cuaderno del profesor

Cuaderno de notas propio, sin conexión, para un maestro de Primaria. Web (PWA) que
después se empaqueta como APK con Capacitor.

- Esquema de datos (para Claude y para la sincronización): [docs/ESQUEMA.md](docs/ESQUEMA.md)
- Brief original: [docs/BRIEF.md](docs/BRIEF.md)

- **Mis tickets** (`public/tickets/`): app aparte, en `/tickets/` de la misma web. Se hace una foto de un ticket y se guarda en
  Google Drive por año, trimestre, mes y categoría. Usa el mismo ID de cliente de Google, pero no toca los datos del cuaderno.

## Uso en desarrollo

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # pruebas del cálculo de notas, fusión, deshacer e importación
npm run build    # genera dist/
```

## Estructura

| Ruta | Qué hay |
| --- | --- |
| `src/model/types.ts` | Tipos del archivo de datos. |
| `src/model/grading.ts` | Cálculo de medias ponderadas y redondeo. |
| `src/model/store.ts` | Estado, deshacer/rehacer, guardado en IndexedDB, copias locales. |
| `src/model/merge.ts` | Fusión entre dispositivos (gana el más reciente, por registro). |
| `src/model/actions.ts` | Operaciones: crear grupo, cuaderno, columnas, notas, asistencia. |
| `src/model/importStudents.ts` | Importar alumnos de CSV o Excel. |
| `src/model/curriculum.ts` | Currículo LOMLOE de Madrid (1.º–6.º) y notas por criterio y competencia. |
| `src/model/planner.ts` | Horario, planificador semanal, adelantar/retrasar, enlaces y cuaderno de clase. |
| `src/model/junta.ts` | Junta de evaluación: nota de junta, calificaciones, medias por bloque, borrador de valoración, hoja del grupo. |
| `src/model/student.ts` | Ficha del alumno y anotaciones. |
| `src/model/calendar.ts` | Calendario de eventos: tipos y colores, avisos, traducción a Google Calendar. |
| `src/sync/gcal.ts` | Sincronización con Google Calendar en los dos sentidos. |
| `src/model/seating.ts` | Plano de clase, alumno al azar y equipos. |
| `src/model/pasteGrades.ts` | Pegar una columna de notas copiada de Excel. |
| `src/data/curriculo-madrid-primaria.json` | Competencias específicas y criterios de evaluación; se regenera con `scripts/build-curriculo.py`. |
| `src/ui/` | Interfaz (React). |

## Estado · Fase 1

Hecho:
- Grupos y alumnos (foto opcional, DEA, compensatoria por asignatura, usuario del juego), importación de CSV/Excel o pegando una lista.
- Cuadernos por asignatura con «1.º/2.º/3.º trimestre», carpetas «Tema N» y categorías por asignatura.
- Carpetas, categorías y columnas anidadas con pesos; nota final decimal y redondeada.
- Tipos de nota: número (con nota máxima), iconos, colores y texto. Celda vacía = no cuenta.
- Comentario por celda (clic derecho o pulsación larga) con marca naranja en la esquina.
- Asistencia diaria (P / F / FJ / R) con recuento.
- Deshacer y rehacer (botones y Ctrl+Z / Ctrl+Y).
- Guardado local inmediato, copia local diaria (30 días), exportar / fusionar / restaurar JSON.

- Modos de cálculo por carpeta o categoría: media ponderada, media aritmética, suma (con tope), nota más alta y más baja.
- Biblioteca de rúbricas reutilizables y columnas de tipo rúbrica (se evalúa tocando la celda).
- Medias de temas y categorías en la tabla (opcional), ordenar por apellidos o por nota.
- Pestaña «Final» con la nota del curso y pesos por trimestre.
- Copiar columnas, carpetas o la estructura de una pestaña a otra (sin notas); rellenar las celdas vacías de una columna.
- Ajustes: renombrar o borrar grupos, cuadernos y pestañas, añadir pestañas, tipo de redondeo.
- Exportar a Excel (todo el cuaderno) y PDF (una pestaña o la final).

- Sincronización con Google Drive (código hecho y probado con un Drive simulado; falta probarlo con el real): carpeta «Cuaderno del profesor» con `cuaderno.json` y copias diarias (30), cambios de Claude desde «Cuaderno del profesor – Claude». Ver [docs/GOOGLE-CLOUD.md](docs/GOOGLE-CLOUD.md).
- «✦ Pedir a Claude»: peticiones guardadas en el cuaderno que Claude atiende desde un chat.
- Funciona sin conexión en el navegador (service worker).

- Currículo LOMLOE de Primaria de la Comunidad de Madrid (Decreto 61/2022), de 1.º a 6.º y en todas las áreas: consulta, vincular criterios a columnas y pestaña «Competencias» con la nota por criterio y por competencia específica (PDF).
- Planificador semanal: horario configurable, qué toca y deberes por sesión, días no lectivos, retrasar/adelantar la planificación, PDF de la semana.
- Cuaderno de clase («Diario» en cada asignatura): qué se hizo en cada sesión, faltas del día, sesiones fuera del horario, PDF.

- Columnas sobre N puntos o N preguntas (4 de 8 → 5), y en la celda vale «4», «4/8», «50%» o «NP» (no presentado, cuenta 0).
- Junta de evaluación por asignatura (pestaña «Junta»): nota de junta, compensatoria con 4, ajuste manual, observaciones, medias por bloque, valoración con borrador automático, PDF. Hoja de notas del grupo con todas las asignaturas y PDF.
- Ficha del alumno (tocando su nombre): notas de todas las asignaturas, comentarios, asistencia y anotaciones (👍, 👎, familia/tutoría, nota), PDF.
- Plano de clase con pasillos, colocar por lista, apellidos o al azar; alumno al azar sin repetir y sin ausentes; equipos al azar.
- Pegar notas desde Excel en una columna (por orden o por nombre). Enlaces y recursos en cada sesión del planificador.

- Poner notas rápido (⚡): tarjeta alumno a alumno con el nombre en grande, teclado numérico, botones 0–10 y NP, Intro = guardar y siguiente, saltar los que ya tienen nota, comentario. Se abre con ⚡ en la cabecera de la columna, desde su editor o, en «modo rápido» (por defecto en el móvil), tocando cualquier celda.
- Calendario de eventos (📅): tutoría, examen, reunión, salida, formación y otro, cada uno con su color; con hora o de todo el día, de varios días, con grupo o asignatura, alumno (sale en su ficha), lugar, notas y avisos. Vistas mes, semana y próximos; también en Inicio y en el planificador.
- Sincronización con Google Calendar en los dos sentidos (lo de la app sale allí con su color y sus avisos; lo que se añade en Google Calendar llega a la app). Claude puede añadir eventos desde un chat con un archivo de cambios. Avisos en la app (notificación del sistema) mientras está abierta. Código probado con un Google Calendar simulado; falta probarlo con el real.

- Plantillas limpias (botón «Plantillas» en cada trimestre): guardar un tema o una pestaña sin notas ni carpetas vacías, añadir N temas numerados, usarlas al crear un cuaderno; de serie 10/50/10/30. Aviso cuando los pesos de un tema o categoría no suman 100 %, con botón para repartirlos.

- Color por cuaderno (menú, cabecera, horario, planificador, Hoy), colores por nota en todas las celdas y medias (se puede apagar), y redondeo propio por columna, categoría o tema (a 1, 0,5, 0,25 o 0,1; al más cercano, hacia arriba o hacia abajo; opcionalmente usado en las medias).

Pendiente en Fase 1:
- Probar Drive y Google Calendar con el ID de cliente real (activar también la API de Calendar, ver docs/GOOGLE-CLOUD.md).
- Publicar la versión web (p. ej. GitHub Pages) para usarla en el portátil con Drive.
- Empaquetado APK con Capacitor e inicio de sesión nativo de Google en Android.
- Importador de Additio (cuando haya un Excel de ejemplo exportado).

## Google Drive

Pasos para obtener el ID de cliente: [docs/GOOGLE-CLOUD.md](docs/GOOGLE-CLOUD.md).
