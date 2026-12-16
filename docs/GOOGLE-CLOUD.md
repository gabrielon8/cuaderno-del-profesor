# Conectar la app con Google Drive · pasos en Google Cloud

Se hace **una sola vez**, con la cuenta de Google del maestro. Unos 10 minutos.
Al final tendrás un **ID de cliente**, que se pega en la app (Copias y datos › Google Drive).
No es secreto: no da acceso a nada por sí solo.

## 1. Crear el proyecto
1. Entra en <https://console.cloud.google.com/> con tu cuenta.
2. Arriba, selector de proyectos › **Proyecto nuevo** › nombre «Cuaderno del profesor» › **Crear**.

## 2. Activar la API de Drive
1. Menú › **APIs y servicios › Biblioteca**.
2. Busca **Google Drive API** › **Habilitar**.

## 3. Pantalla de consentimiento
1. Menú › **APIs y servicios › Pantalla de consentimiento de OAuth** (o «Google Auth Platform»).
2. Tipo de usuario: **Externo**. Nombre de la app: «Cuaderno del profesor». Correo de asistencia: el tuyo.
3. **Acceso a datos / Ámbitos** › Añadir:
   - `.../auth/drive.file` (ver y modificar solo los archivos que crea la app)
   - `.../auth/drive.readonly` (leer los cambios que deja Claude en su carpeta)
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

## Qué ve la app en tu Drive
- Puede **crear y modificar solo sus propios archivos** (la carpeta «Cuaderno del profesor»).
- Puede **leer** el resto, pero solo busca la carpeta «Cuaderno del profesor – Claude».
- No borra nada que no haya creado ella (solo las copias diarias de más de 30 días).
