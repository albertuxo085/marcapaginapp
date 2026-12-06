# Marcapaginapp — guía del proyecto para Claude Code

App web (PWA) para llevar tus lecturas, estilo Goodreads pero más sencilla y pensada para el móvil,
con parte social entre amigos. Todo en español (interfaz, textos y comentarios del código).

- **Web publicada:** https://marcapaginapp.pages.dev (Cloudflare Pages, plan gratis)
- **Antigua:** https://marcapaginapp.netlify.app (Netlify, sin actualizar; se puede borrar)
- **Backend:** Supabase, proyecto `marcapaginas`, URL `https://lstppsvqsucaxdilniiv.supabase.co`
- **Dueño y administrador:** cuenta `amrubioinfor@gmail.com` (tabla `public.admins`)

## Portada (presentación)

`conoce.html` es la portada para quien llega por primera vez: un script al principio de `index.html` le redirige allí,
salvo si ya tiene sesión o biblioteca guardada, usa la app (Android o instalada), llega con `?entrar` / `?entrar=crear`
(«Iniciar sesión» / «Crear cuenta» del menú) o viene de un correo (`#access_token`, `?code=`). **Si se añaden nuevos
enlaces que deban abrir la app directamente, que lleven `?entrar`.** Las capturas de `conoce/` se hicieron con una cuenta
y amigos ficticios (montaje local `_captura.*`, fuera del repositorio).

## Cómo está hecha

Sin framework ni compilación: HTML + CSS + JavaScript plano. Se publica la carpeta tal cual.

| Archivo | Qué es |
|---|---|
| `index.html` | Estructura: pantallas de entrada, menú (Leyendo, Biblioteca, Amigos, Mensajes, Buscar, Progreso), lector EPUB |
| `app.js` | Toda la lógica (~125 KB). Estado global `S` = biblioteca del usuario |
| `styles.css` | Estilos con variables de color (`--bg`, `--fg`, `--primary`…) y modo claro/oscuro por `data-theme`. Paleta naranja y cálida (primario `#C2410C`, oscuro `#FB923C`); sin verdes salvo el de «correcto» |
| `config.js` | URL y clave pública (anon) de Supabase + clave de Google Books. Son claves públicas de cliente |
| `sw.js` | Service worker: caché «red primero» y notificaciones push. **Sube `CACHE` (`marcapaginas-vNN`) en cada publicación** |
| `manifest.webmanifest`, `icons/` | App instalable. Logo: gafas de lector sobre un libro abierto, fondo coral `#E4704F` (`icons/icon.svg`; todas las variantes salen de un mismo dibujo) |
| `supabase/*.sql` | Esquema de la base de datos, ya ejecutado (orden: schema, amistades, cuenta, libros, chat, avisos, admin) |
| `supabase/functions/notify` | Edge Function: avisa de mensajes nuevos (Web Push sin contenido + correo por Gmail) |
| `supabase/functions/admin` | Edge Function: panel de administración (listar, cambiar correo, enviar reseteo, borrar cuenta) |

Librerías por CDN: supabase-js 2.45.4, html5-qrcode 2.3.8 (escáner ISBN), JSZip 3.10.1 + epub.js 0.3.93 (lector).
Se cargan solo cuando hacen falta.

## Datos (Supabase)

- `profiles` (nombre, `nick`, `avatar_url`, `notify_email`), `libraries` (un JSON por usuario con `books`, `goal`, `log`, `removed`)
- `feed`, `likes`, `comments` (actividad), `friendships` (solicitudes que hay que aceptar; amigos solo por @nick o correo exacto)
- `messages` (chat solo entre amigos aceptados), `push_subs` (dispositivos con notificaciones), `app_keys` (clave VAPID, privada)
- `admins` (quién es administrador; solo se añade por SQL)
- Almacenes: `avatars` (público) y `ebooks` (privado, cada usuario solo ve su carpeta `<id>/`)
- RLS activado en todo. Funciones SQL: `is_friend`, `find_users`, `nick_taken`, `delete_my_account`
- Secretos de las Edge Functions: `GMAIL_USER`, `GMAIL_APP_PASSWORD` (puestos por el dueño; no pedirlos ni escribirlos)
- Auth: correo + contraseña, «Confirm email» desactivado, SMTP de Gmail para el correo de recuperar contraseña

**Libros ocultos** (`b.hidden`): se guardan en `private_books` (solo su dueño puede leerla, `supabase/ocultos.sql`)
y no en `libraries`, que ven los amigos. `flush` separa (`pubPart`/`privPart`) y `loadAll` junta (`joinParts`).
Ocultar borra la actividad de ese libro en `feed`, y los libros ocultos no publican actividad nueva (`bookEv`, `publishReview`).

Los libros se fusionan entre dispositivos por libro (`t` = última modificación, `removed` = borrados): ver `mergeInto`.

## Funciones principales (para orientarse en app.js)

`renderAll`, `go(vista)`, `renderSheet` (fichas/modales por `openId`), `sheetBook`, `setStatus`, `setProgress`,
`renderFriends`, `renderMessages`, `sheetChat`, `openBook` (lector EPUB), `noticesHTML` / `pushOn` (avisos),
`sheetAdmin` / `adminCall`, `importGoodreads`, `sheetKindle` / `KINDLE.parse`, `findCover` (portadas: Open Library → Google Books → Apple Books).

**Portada propia** (`coverPickHTML` → `ownCoverHTML`, `setOwnCover`): en «Cambiar portada» se puede subir una imagen (se reduce a
≤ 600 px y va al almacén público `avatars`, carpeta `<id>/portadas/`, con las mismas reglas que la foto de perfil; sin cuenta, como
data URL dentro de la biblioteca) o pegar la URL de una imagen (se comprueba que carga). Al cambiarla se borra la subida anterior.

## Probar en local

Es una web estática: sirve la carpeta con cualquier servidor, por ejemplo `npx serve .` o
`python -m http.server 5173`, y abre http://localhost:5173. Usa la base de datos real de Supabase.

## Publicar

El código está en GitHub (repositorio privado). **Cada `git push` a `main` publica solo**: lo hace
`.github/workflows/publicar.yml`, que copia solo los archivos de la web y pone en `CACHE` de `sw.js`
el código del commit (no hace falta subirlo a mano). Necesita el secreto `CLOUDFLARE_API_TOKEN` en GitHub.

1. Hacer el cambio, `git commit` y `git push`.
2. Ver que la acción «Publicar en Cloudflare Pages» sale en verde (pestaña Actions de GitHub).
3. Comprobar en la web publicada que `sw.js` tiene el commit nuevo.

Plan B a mano: Cloudflare → Workers y Pages → `marcapaginapp` → «Crear una nueva implementación» → arrastrar la carpeta.

Las Edge Functions se cambian en el panel de Supabase (Edge Functions → la función → Code) o con la CLI de Supabase.

**Supabase gratis se pausa** si pasa unos días sin actividad. Lo evita `.github/workflows/mantener-supabase.yml`: cada 3 días
hace una consulta pequeña con la clave pública (anon). Si el repositorio lleva 45 días sin cambios, deja un commit vacío para que
GitHub no desactive las tareas programadas (lo hace a los 60 días sin actividad).

## Importar de Google Play Libros

`importPlayBooks` en `app.js`: OAuth de Google en el navegador (Google Identity Services, permiso `books` de solo lectura),
lee `mylibrary/bookshelves` y sus libros. ID de cliente público en `config.js` (`googleClientId`); el secreto del cliente no se usa.
- Proyecto de Google Cloud «Marcapaginapp» (`marcapaginapp-514812`), cuenta del dueño. Orígenes autorizados: la web y `http://localhost:5173`.
- Está **en producción** (desde el 15/11/2026) pero **sin verificar**: el permiso `books` es «sensible», así que Google muestra
  «Google no ha verificado esta aplicación» (se sigue con Configuración avanzada → Ir a…) y hay un límite de 100 usuarios.
  La app lo explica antes de abrir Google (`sheetGplay`).
- **Verificación de Google en curso:** marca (nombre, logotipo, página principal `/conoce`, privacidad `/privacidad`) y acceso a datos
  (permiso `books` declarado con su justificación). Falta el vídeo de demostración en YouTube para enviar el acceso a datos.
- Dominio verificado en **Google Search Console** (propiedad `https://marcapaginapp.pages.dev/`, cuenta del dueño) con el archivo
  `google1e448d7c616bc11d.html`, que `publicar.yml` copia a la web. **No borrarlo**: sin él se pierde la verificación.
- La política de privacidad debe seguir mencionando Google Play Libros y el «uso limitado» de la Política de Datos de las APIs de Google.
- Google devuelve `volumeCount: 0` aunque haya libros: se leen las páginas hasta que no llegan más. Las estanterías
  «Leyendo/Leídos/Para leer» suelen llegar vacías, así que casi todo entra como «Quiero leer».
- Los archivos de los libros comprados no se pueden traer (DRM).

## Un libro, un registro (sin duplicados)

**Requisito del dueño:** el mismo libro que llega por varios caminos (Goodreads, Google Play Libros, Kindle, búsqueda, escáner,
un amigo) no se duplica nunca. Todo pasa por el bloque `LIBROS` de `app.js` (entre `const LIBROS=` y `LIBROS-FIN`, sin DOM):
- `LIBROS.same/find/index`: mismo libro si comparten ISBN (10 y 13 convertidos), ASIN (si es un ISBN-10 también cuenta como ISBN),
  `gbid` u `olid`; si no, mismo `tkey(título)` (sin tildes, subtítulo, serie, «(Spanish Edition)», «Edición Kindle», artículo inicial)
  y algún apellido en común (vale «Apellido, Nombre»; si un lado no tiene autor basta el título). Así se juntan papel y Kindle.
  El número de parte/tomo («1 de 4», «Tomo 3», «Vol. 2», «#1») distingue libros si los dos lo tienen, y el título solo se corta
  en «:» (no en « - »). Ojo con relajarlo: hay bibliotecas reales con PDFs por partes.
- `LIBROS.merge`: completa lo que falta, junta el formato (papel + electrónico = `both`) y se queda el estado más avanzado
  (quiero leer < leyendo < no terminado < leído) y la fecha de fin. Nunca retrocede.
- `LIBROS.mergeAll`: lo usan todos los importadores vía `importBooks(src, books)`; si algo se junta, `sheetImpPrev` lo enseña antes de guardar
  (Kindle lo enseña en su propia revisión). `addWant`, la búsqueda, el escáner y «+ Quiero leer» usan `ownBook`/`haveBook`.
- Duplicados antiguos: en la cuenta sale «Juntar libros repetidos (N)» (`sheetDupes`/`joinDupes`) solo si hay; el lector lo revisa
  y confirma. Los que sobran se quitan como un borrado normal (`removed`). **No borrar duplicados de los testers desde Supabase.**

## Importar de Amazon Kindle

Amazon no tiene API: el lector pide «Solicitar tus datos» (categoría Kindle) y sube aquí el ZIP que le manda Amazon
(o los CSV/JSON de dentro). Todo en el navegador, sin enviar el archivo a ningún sitio; JSZip se carga desde la misma URL que el lector EPUB.
- `KINDLE` (bloque entre `const KINDLE=` y `KINDLE-FIN` en `app.js`, sin DOM): reconoce columnas por su nombre, no por rutas fijas,
  porque Amazon cambia carpetas y columnas según región y época. Cruza por ASIN títulos (Digital.Content.Ownership, Digital Items.csv),
  autores (UnifiedLibraryIndex), terminados (ReadingInsights …Completed…), sesiones (Kindle.Devices.ReadingSession) y whispersync.
  Descarta apps, música, Audible, documentos personales y la carpeta `Retail` (pedidos de la tienda física).
  Estado: terminado o ≥ 97 % → leído; leído en los últimos 120 días → leyendo; el resto → quiero leer. El lector lo revisa antes de guardar.
- UI: `sheetKindle` (pasos intro / leyendo / revisar), `kindleRead`, `kindleEnrich` (Google Books → Open Library, 1 por segundo),
  `kindleSave` (duplicados con `LIBROS`, ver arriba). Los libros guardan `asin` y `format: 'ebook'`.
- **Pruebas:** `pruebas/kindle.html` (sirve la carpeta y ábrela) con archivos inventados en `pruebas/kindle/`
  (variantes: JSON por libro y en lista, CSV con coma, punto y coma y tabulador, BOM, cabecera tras una línea de título, ZIP anidado).
  `pruebas/` no se publica (no está en la lista de `publicar.yml`).
- **Sin verificar con un archivo real de Amazon**: los nombres salen de fuentes públicas. Si un tester lo prueba y no salen libros,
  pedirle la lista de carpetas del ZIP y las cabeceras (sin datos) y añadir los nombres a `COL` en el bloque `KINDLE`.

## App nativa de Android (carpeta `android/`)

App propia en Kotlin (sin navegador): una WebView que carga la web publicada, así que **los cambios de la web le llegan solos**.
Funciona desde **Android 7** (`minSdk 24`). La APK lleva las firmas v1, v2 y v3: sin la v1, algunos instaladores de Android 7–9 dicen «App no instalada». Si el «Android System WebView» del móvil es anterior a la versión 100, avisa una vez para actualizarlo (`comprobarVisorWeb`).
Mismo paquete (`dev.pages.marcapaginapp.twa`) y misma clave de firma que la APK anterior: se instala encima.
- `MainActivity.kt`: WebView, subir archivos, cámara (ISBN), enlaces externos en pestaña del navegador (Custom Tab),
  botón atrás (`window.MarcapaginappBack`), y el puente `window.MarcapaginappNative` (version, pushState, requestPush,
  openNotificationSettings, share, saveFile, openExternal). Respuestas a la web: `onNativePush`, `onNativePushToken`,
  `onNativeResume`, `onNativeGoogle`.
- `PushService.kt`: notificaciones por **Firebase Cloud Messaging** (canales «mensajes» y «anuncios»).
  En `push_subs` el dispositivo se guarda como `fcm:<token>`; `notify` las envía con el secreto `FCM_SERVICE_ACCOUNT`.
- Firebase: proyecto `marcapaginapp-514812` (el mismo de Google Cloud), Analytics desactivado. `google-services.json` es público.
- Google Play Libros desde la app: se abre Google en una Custom Tab y `google-volver.html` devuelve el permiso con
  `marcapaginapp://google#...`.
- **Compilar:** lo hace GitHub (`.github/workflows/android.yml`) al cambiar algo en `android/` o a mano («Run workflow»,
  con notas). Firma con los secretos `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`; copia la APK a
  `descargas/` y sube `apk` en `version.json` (= versionCode), y la web se vuelve a publicar sola. Las apps instaladas
  ven entonces «Nueva versión de la app · Actualizar».

## App de Android anterior (APK de PWABuilder, versión 1)

Es una TWA (la web dentro de una app) generada con PWABuilder: paquete `dev.pages.marcapaginapp.twa`.
Como abre la web publicada, **los cambios de la web llegan solos a la app**; no hace falta volver a generarla.
- La APK se descarga desde la web: `descargas/marcapaginapp.apk` (cabeceras en `_headers`). El botón solo sale en la web,
  nunca dentro de la app ni en iPhone: lo decide `IN_APP` en `app.js` (referrer `android-app://` o display-mode standalone).
- `privacidad.html`: política de privacidad (contacto: el correo del dueño). Si cambian los datos que se guardan, actualizarla.
- `.well-known/assetlinks.json` (en el repositorio) une la web con la app para que se abra sin barra del navegador.
- La clave de firma (`signing.keystore` + contraseñas) la guarda el dueño en `Documentos\Marcapaginapp-android`.
  **Nunca al repositorio** (está en `.gitignore`). Sin ella no se pueden publicar actualizaciones en Google Play.
- **Actualizaciones:** los cambios de la web llegan solos; si la app estaba abierta sale «Hay una versión nueva · Actualizar»
  (`watchUpdates` en `app.js`). Para publicar una **APK nueva** (versión N):
  1. En PWABuilder, en las opciones de Android, poner **Start URL = `/?apk=N`** y **firmar con la clave existente**.
  2. Copiar la APK a `descargas/marcapaginapp.apk` y poner `"apk": N` (y unas notas) en `descargas/version.json`.
  3. Subir a GitHub. Las APK antiguas verán «Nueva versión de la app · Actualizar».
  4. Opcional: en el panel de administración, «📣 Avisar a todos» manda una notificación a todos los dispositivos.
- Para regenerarla: pwabuilder.com → URL de la web → Package For Stores → Google Play, **usando la clave existente**
  («Use mine» en la firma) para que la huella de `assetlinks.json` siga valiendo.

## Normas acordadas con el dueño

- No compartir archivos de libros con derechos de autor entre usuarios (los EPUB/PDF son privados de cada uno).
- Las contraseñas nunca las escribe ni las genera Claude: cada persona elige la suya (registro o «¿Olvidaste tu contraseña?").
- No usar ni mostrar la clave `service_role` de Supabase.
- Textos de la app en español cercano y claro.
