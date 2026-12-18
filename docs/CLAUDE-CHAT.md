# Trabajar con Claude desde el chat

El maestro le dice a Claude cosas como «hoy en 3.º A no han venido Nerea, Javi y Pepe» o le manda una foto
con los datos de las familias, y Claude lo apunta en la app. **Claude no toca la app ni sus datos directamente:**
deja un archivo de órdenes en el Drive del cuaderno y la app lo aplica al sincronizar (en cada dispositivo en el
que esté abierta, sin duplicar nada) y enseña un aviso con lo que ha hecho y lo que no ha podido hacer.

## Qué hace falta

- La app conectada a Google Drive (Copias y datos › Google Drive) con la Gmail del cuaderno.
- **El conector de Google Drive de Claude conectado a esa misma Gmail** (claude.ai › Configuración › Conectores).
  Mientras esté conectado a otra cuenta, Claude no ve el cuaderno ni puede dejar órdenes.
- Antes de usarlo con datos reales: el visto bueno del centro (datos de menores y de sus familias).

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
- `tarea`: el texto se entiende igual que al escribirlo en la app («mañana», «el lunes», «a las 9», «!»).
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
- `casilla`: listas de control del grupo (☑ Listas). `{ "tipo": "casilla", "grupo": "3.º A", "lista": "Autorizaciones", "casilla": "Granja escuela", "paso": "devuelta", "alumnos": ["Lucía", "Mateo"] }`. Con `"todosMenos": [...]` marca a todos menos esos (y `"restoEstado": "no"` o `"pendiente"` a los que quedan). `estado`: «sí» (por defecto), «no», «pendiente» o el nombre de un estado propio de la lista. Si la lista o la casilla no existen se crean; `"pasos": true` (o un `paso`) la crea con Entregada / Devuelta.
- `recurso`: enlace en la biblioteca «📎 Recursos»: `{ "tipo": "recurso", "titulo": "…", "enlace": "https://…", "carpeta": "Inglés", "etiquetas": ["tema 3"], "notas": "…" }`. Los archivos se suben desde la app.
- `apunte`: anotación del maestro en el apartado «📒 Anotaciones» (carpeta, título, texto, etiquetas). `grupo` y
  `alumnos` son opcionales; si se ponen, sale también en la ficha de esos alumnos.
- `tutoria`: guarda una tutoría (resumen) en la pestaña «📝 Tutorías» de la ficha. Las fotos de las hojas hechas a mano
  se añaden en la propia app; no van en las órdenes.

El código está en `src/model/claudeActions.ts` y se aplica desde `src/sync/sync.ts`.

## Sin el conector de Drive

Cualquier bloque de órdenes que Claude dé en el chat se puede **pegar** en la app: botón «✦ Pegar lo que te dé Claude»
en Alumnos o en Copias y datos. Acepta el bloque con o sin las comillas de código, una lista de acciones o una sola
acción. La app dice qué ha hecho y qué no.

Para los datos de familia hay un camino que no necesita que Claude vea el Drive: en Alumnos › «👪 Datos de familias»,
el botón «Abrir Claude con la petición» abre un chat nuevo con las instrucciones; se adjunta la foto, Claude devuelve
la tabla y se pega en la app, que enseña cómo queda antes de guardar.
