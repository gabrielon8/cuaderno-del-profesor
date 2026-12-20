# Conectar la app con Google Drive y Google Calendar · pasos en Google Cloud

Se hace **una sola vez**, con la cuenta de Google del maestro. Unos 10 minutos.
Al final tendrás un **ID de cliente**, que se pega en la app (Copias y datos › Google Drive).
No es secreto: no da acceso a nada por sí solo.

## 1. Crear el proyecto
1. Entra en <https://console.cloud.google.com/> con tu cuenta.
2. Arriba, selector de proyectos › **Proyecto nuevo** › nombre «Cuaderno del profesor» › **Crear**.

## 2. Activar las API de Drive, Calendar y Tasks
1. Menú › **APIs y servicios › Biblioteca**.
2. Busca **Google Drive API** › **Habilitar**.
3. Vuelve a la Biblioteca, busca **Google Calendar API** › **Habilitar**.
4. Y otra vez: busca **Google Tasks API** › **Habilitar** (para el widget de tareas del móvil).
5. Y otra vez: busca **Gmail API** › **Habilitar** (para «📥 Correo»: leer la etiqueta «EducaMadrid»).

## 3. Pantalla de consentimiento
1. Menú › **APIs y servicios › Pantalla de consentimiento de OAuth** (o «Google Auth Platform»).
2. Tipo de usuario: **Externo**. Nombre de la app: «Cuaderno del profesor». Correo de asistencia: el tuyo.
3. **Acceso a datos / Ámbitos** › Añadir:
   - `.../auth/drive.file` (ver y modificar solo los archivos que crea la app)
   - `.../auth/drive.readonly` (leer los cambios que deja Claude en su carpeta)
   - `.../auth/calendar.events` (ver y cambiar los eventos de tus calendarios)
   - `.../auth/calendar.calendarlist.readonly` (ver la lista de tus calendarios, para elegir cuál sincronizar)
   - `.../auth/tasks` (crear y leer la lista de tareas «Cuaderno» de Google Tasks)
   - `.../auth/gmail.readonly` (leer el correo, solo para «📥 Correo»; se pide aparte al pulsar «Conectar Gmail»)
4. **Público / Usuarios de prueba** › añade tu propio correo. Deja la app en modo **Prueba**.

> Como la app no está «verificada» por Google, la primera vez verás «Google no ha verificado esta app».
> Es normal en una app propia: pulsa **Configuración avanzada › Ir a Cuaderno del profesor**.

## 4. Crear el ID de cliente (para el portátil / navegador)
1. **APIs y servicios › Credenciales › Crear credenciales › ID de cliente de OAuth**.
2. Tipo: **Aplicación web**. Nombre: «Cuaderno web».
3. **Orígenes de JavaScript autorizados**: la dirección desde la que abras la app, por ejemplo
   - `http://localhost:5173` (para probar)
   - `https://TU-USUARIO.github.io` (si la publicamos en GitHub Pages)
4. **Crear** › copia el **ID de cliente** (`…apps.googleusercontent.com`) y pégalo en la app.

## 5. Para el APK (más adelante)
En la app de Android, el inicio de sesión de Google no funciona dentro de una página web: se usará
el inicio de sesión nativo de Android. Para eso hará falta un segundo ID de cliente de tipo
**Android**, con el nombre del paquete de la app y la huella SHA-1 de la clave con la que se firma
el APK. Lo preparamos cuando hagamos el APK.

> Si ya habías conectado Drive antes de que hubiera calendario, la app pedirá permiso otra vez
> («Dar permiso» en Copias y datos › Google Calendar). Marca la casilla del calendario en la ventana de Google.

## Qué ve la app en tu Google Calendar
- Sincroniza **un calendario**: el principal de tu cuenta, o el que elijas en Copias y datos › Google Calendar.
- Baja los eventos de ese calendario desde 2 meses atrás hasta 13 meses adelante, y sube los que crees en la app,
  con su color según el tipo (tutoría morado, examen rojo, reunión azul, salida verde, formación amarillo) y sus avisos.
- Si borras un evento en la app, se borra en Google Calendar, y al revés.
- Funciona mientras la app está abierta en algún dispositivo (cada 5 minutos y al volver a ella). Los avisos
  del móvil los da Google Calendar aunque la app esté cerrada.

## Qué ve la app en tu Drive
- Puede **crear y modificar solo sus propios archivos** (la carpeta «Cuaderno del profesor»).
- Puede **leer** el resto, pero solo busca la carpeta «Cuaderno del profesor – Claude».
- No borra nada que no haya creado ella (solo las copias diarias de más de 30 días).

## Qué ve la app en tu Gmail («📥 Correo»)
- Solo si pulsas **Conectar Gmail** en «📥 Correo». Permiso de **solo lectura**: no envía, no borra, no marca nada.
- Lee los correos de los últimos 30 días de la etiqueta **«EducaMadrid»** (los copia ahí el móvil con Termux), en el propio
  dispositivo; no se mandan a ningún otro sitio. Lo que la app propone no se hace sin el «Sí» del maestro.
