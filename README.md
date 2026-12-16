# Cuaderno del profesor

Cuaderno de notas propio, sin conexión, para un maestro de Primaria. Web (PWA) que
después se empaqueta como APK con Capacitor.

- Esquema de datos (para Claude y para la sincronización): [docs/ESQUEMA.md](docs/ESQUEMA.md)
- Brief original: [docs/BRIEF.md](docs/BRIEF.md)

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

Pendiente en Fase 1:
- **Copia automática y sincronización con Google Drive.** Necesita un ID de cliente OAuth de Google Cloud (ver abajo).
- Empaquetado APK con Capacitor y modo sin conexión completo (service worker).
- Importador de Additio (cuando haya un Excel de ejemplo exportado).

## Google Drive: lo que hace falta

1. Crear un proyecto en Google Cloud Console con la cuenta del maestro.
2. Activar la API de Google Drive.
3. Crear un ID de cliente OAuth (tipo «Aplicación web» para el portátil y «Android» para el APK).
4. Ámbito previsto: `drive.file` (la app solo ve los archivos que crea ella misma, no el resto del Drive).

Diseño previsto: la app sube `Cuaderno/cuaderno.json` a una carpeta visible de Drive.
Al abrir y cada pocos minutos con conexión: descarga, fusiona con `mergeDocs` y vuelve a
subir. Además deja una copia diaria con fecha en `Cuaderno/copias/`.
