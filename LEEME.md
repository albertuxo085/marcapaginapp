# Marcapaginapp: cómo ponerla en internet gratis

> **Ya está publicada en <https://marcapaginapp.netlify.app>.**
> - Supabase: proyecto `marcapaginas`, configurado.
> - Netlify: proyecto `marcapaginapp`.
> - Para actualizar la web: Netlify → marcapaginapp → **Deploys** → arrastra la carpeta otra vez.

Son dos servicios gratuitos:

- **Supabase**: las cuentas de usuario y la base de datos compartida.
- **Netlify**: aloja la web y te da una dirección pública.

En total son unos 15 minutos.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html`, `styles.css`, `app.js` | La app |
| `config.js` | Aquí van los datos de tu proyecto de Supabase |
| `manifest.webmanifest`, `sw.js`, `icons/` | Para poder instalarla en el móvil como una app |
| `supabase/schema.sql` | Crea las tablas y las reglas de seguridad |

Si `config.js` está vacío, la app funciona igualmente, pero sin cuentas ni parte social: cada persona guarda sus libros solo en su navegador.

## 1. Crear la base de datos (Supabase)

1. Entra en <https://supabase.com>, crea una cuenta y pulsa **New project**.
   - Ponle de nombre `marcapaginas`.
   - Elige una región europea (por ejemplo, *West EU*).
   - Inventa una contraseña de base de datos y guárdala.
2. Cuando el proyecto esté listo, ve a **SQL Editor → New query**. Pega todo el contenido de `supabase/schema.sql` y pulsa **Run**. Debe responder *Success*.
3. Ve a **Authentication → Sign In / Providers → Email** y desactiva **Confirm email**.
   Así tus testers entran nada más registrarse. Si lo dejas activado, tendrán que confirmar con un correo, y el plan gratuito solo envía unos pocos correos por hora.
4. Ve a **Project Settings → API Keys** (o **Data API**) y copia dos datos:
   - **Project URL**, del tipo `https://abcd1234.supabase.co`.
   - **anon public key**, una cadena larga que empieza por `eyJ`. Si solo ves una *publishable key* (`sb_publishable_…`), también vale.
5. Pega ambos en `config.js`.

> ⚠️ No uses nunca la **service_role key** ni la **secret key**: dan acceso total a la base de datos. La *anon key* sí puede ir en la web, porque las reglas de `schema.sql` impiden que nadie toque lo que no es suyo.

## 2. Publicar la web (Netlify)

1. Entra en <https://app.netlify.com> y crea una cuenta gratuita.
2. Pulsa **Add new project → Deploy manually**.
3. Arrastra **la carpeta `marcapaginas` entera** a la zona de subida.
4. Netlify te da una dirección tipo `https://nombre-raro.netlify.app`. Puedes cambiarla en **Project configuration → Change project name**.
5. Vuelve a Supabase: **Authentication → URL Configuration** y pon esa dirección en **Site URL**.

Cuando cambies algo de la app, vuelve a **Deploys** y arrastra otra vez la carpeta.

## 3. Invitar a los beta testers

1. Mándales la dirección de Netlify.
2. Cada uno pulsa **Crear cuenta** y pone su nombre, correo y contraseña.
3. Cuando ya estéis todos, cierra la puerta: en Supabase, **Authentication → Sign In / Providers**, desactiva **Allow new users to sign up**. Así nadie más puede registrarse.

## 4. Instalarla en el móvil

- **iPhone (Safari):** botón Compartir → **Añadir a pantalla de inicio**.
- **Android (Chrome):** menú ⋮ → **Instalar aplicación** o **Añadir a pantalla de inicio**.

Se abre a pantalla completa, con su icono, como una app normal.

## Límites del plan gratuito

- **Supabase:** 500 MB de base de datos y 50.000 usuarios al mes, de sobra para la beta. Si nadie entra en 7 días, el proyecto se pausa; se reactiva desde el panel de Supabase con un clic.
- **Netlify:** 100 GB de tráfico al mes.
