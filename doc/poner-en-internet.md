# Poner IronLog en internet

Al terminar tendrás una dirección web donde cualquiera puede crear su cuenta y usar la app, sin que tu ordenador esté encendido. Hacen falta tres cosas, y las tres se pueden empezar gratis:

| Qué | Quién lo hace | Para qué |
|---|---|---|
| Cuentas y datos | Supabase | Guarda los usuarios y lo que apunta cada uno |
| Correos | Una cuenta de correo | Envía los enlaces para activar la cuenta y cambiar la contraseña |
| La web | GitHub Pages | Sirve los archivos |

## Cómo está ahora

Está en **https://ajimenezh11.github.io/ironlog-app/**. A 29 de diciembre de 2026:

| Paso | Estado |
|---|---|
| 1. Proyecto de Supabase | Hecho (Irlanda) |
| 2. Tablas y reglas | Hecho, también la de la clasificación. Comprobado en la base de datos real con cuentas inventadas que no se guardaron |
| 3. Contraseñas y direcciones | **Site URL** es la dirección de arriba. **Confirm email** está apagado hasta que haya correo propio (paso 4). Falta poner 8 como longitud mínima de la contraseña |
| 4. Correos | **Falta.** Mientras tanto la cuenta se crea sin activarla y la contraseña no se puede recuperar |
| 5. `js/environment.js` | Conectado. **Falta** el nombre y el correo de contacto del aviso de privacidad |
| 6. La web en GitHub | Hecho |
| 7. Prueba con dos cuentas | Hecho en la web el registro con correo de activación, desde un móvil Android. **Falta** el resto de la lista |
| 8. Antes de dársela a la gente | **Falta** la revisión del aviso de privacidad |

El resto de la guía sirve para montarla desde cero o en otra cuenta. Reserva una hora larga y sigue este orden.

**Antes de nada, pruébala en tu ordenador:** `npm install` y `npm start`. En http://localhost:3000 funciona todo, también las cuentas. Los correos no salen a internet: se leen en http://localhost:3000/_correo.

> **Contraseñas y claves secretas.** En estos pasos vas a crear tres: la de la base de datos, la de aplicación del correo y la tuya de cada servicio. Van solo en el panel de cada servicio. No las escribas en los archivos del proyecto ni se las des a nadie, tampoco a una IA. Los únicos datos de Supabase que van en el código son dos y son públicos (paso 5).

## 1. Crea el proyecto en Supabase

1. En https://supabase.com, crea una cuenta y pulsa **New project**. Nombre: `ironlog`.
2. **Database password:** genera una y guárdala en tu gestor de contraseñas. La app no la usa.
3. **Region:** elige una ciudad concreta de la Unión Europea: **Frankfurt**, **Ireland** o **Paris**. La opción general «Europe» puede acabar en Londres o Zúrich, que no son de la UE. No se puede cambiar después.

## 2. Crea las tablas y sus reglas

1. Abre **SQL Editor** (https://supabase.com/dashboard/project/_/sql/new).
2. Pega todo el contenido de `supabase/esquema.sql` y pulsa **Run**. Tiene que decir que ha ido bien, sin filas.

Esas reglas son las que impiden que una persona vea los datos de otra. `npm test` las comprueba con dos cuentas. El archivo se puede ejecutar las veces que haga falta: no borra nada. Hay que repetirlo cuando una versión nueva de la app lo cambie, **antes** de publicarla.

## 3. Contraseñas y direcciones

Tu dirección será `https://TU-USUARIO.github.io/ironlog-app/`, con tu usuario de GitHub y el nombre del repositorio del paso 6.

1. **Authentication → Sign In / Providers** (https://supabase.com/dashboard/project/_/auth/providers): deja encendido **Confirm email** y, dentro de **Email**, pon 8 como longitud mínima de la contraseña.

   Si todavía no vas a hacer el paso 4, apaga **Confirm email** mientras tanto. Sin correo propio, los enlaces solo te llegan a ti y nadie más puede registrarse. Con él apagado, cualquiera puede usar un correo que no es suyo: sirve para probarla con conocidos, no para abrirla al público.
2. **Authentication → URL Configuration** (https://supabase.com/dashboard/project/_/auth/url-configuration): en **Site URL** pon tu dirección completa, con la barra del final, y pulsa **Save changes**. Los enlaces de los correos vuelven ahí.

## 4. Conecta los correos

Sin este paso solo te llegan correos a ti: el servicio que trae Supabase es para pruebas, envía dos por hora y únicamente a miembros del proyecto.

Para empezar sirve una cuenta de Gmail **creada solo para la app** (la contraseña de aplicación da acceso a todo ese buzón, así que no uses la tuya):

1. En esa cuenta, activa la verificación en dos pasos.
2. En https://myaccount.google.com/apppasswords crea una contraseña de aplicación llamada `IronLog`.
3. En Supabase, https://supabase.com/dashboard/project/_/auth/smtp, activa el SMTP propio y rellena:

   | Campo | Valor |
   |---|---|
   | Sender email | la dirección de esa cuenta |
   | Sender name | IronLog |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | Username | la dirección de esa cuenta |
   | Password | la contraseña de aplicación |

4. En https://supabase.com/dashboard/project/_/auth/templates cambia los dos correos que usa la app. Pega el asunto y el texto de:
   - **Confirm sign up:** `supabase/correos/activar-cuenta.html`
   - **Reset password:** `supabase/correos/cambiar-contrasena.html`

   Además de estar en español, su enlace no se gasta si un programa de correo lo abre para revisarlo.
5. Enciende **Confirm email** si lo habías apagado (paso 3) y escribe `Gmail` en `OWNER.MAIL` (paso 5).

Con esto caben unos 500 correos al día (límite de Gmail) y 30 por hora (de Supabase, que se puede subir en **Rate Limits**). Cuando tengas un dominio propio, cambia Gmail por un servicio de envío como Resend o Brevo: es menos probable que los correos acaben en spam.

## 5. Rellena js/environment.js

1. `SUPABASE.URL`: la dirección del proyecto, `https://xxxxxxxx.supabase.co`. Sale en el botón **Connect** del panel.
2. `SUPABASE.KEY`: la clave **publicable**, `sb_publishable_…`, de **Settings → API Keys**. Nunca la secreta (`sb_secret_…` o `service_role`): esa se salta las reglas del paso 2.
3. `OWNER`: tu nombre, un correo de contacto, la ciudad del paso 1 y el servicio de correo (vacío mientras no hagas el paso 4: el registro avisa entonces de que la contraseña no se puede recuperar). Sale en el aviso de privacidad, porque quien da sus datos tiene derecho a saberlo.
4. Comprueba que no falta nada: `npm run revisar`.

`npm run web` abre en http://localhost:5500 la app con tu Supabase de verdad. Para que ahí funcionen los enlaces de los correos, añade esa dirección a **Redirect URLs**.

## 6. Súbela a GitHub

1. Crea en GitHub un repositorio llamado `ironlog-app`, vacío y **público** (con el plan gratuito, GitHub Pages solo funciona en repositorios públicos). Que se vea el código no es un problema: no lleva nada secreto.
2. En la carpeta del proyecto:

   ```bash
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/ironlog-app.git
   git push -u origin main
   ```

3. En el repositorio, **Settings → Pages → Build and deployment**: en **Source** deja **Deploy from a branch**, elige la rama **main** y la carpeta **/ (root)**, y pulsa **Save**.
4. En un par de minutos está en tu dirección. A partir de ahí, lo que entra en `main` se publica solo, aunque las pruebas fallen: pasa `npm test` y `npm run revisar` antes.

El archivo vacío `.nojekyll` tiene que estar en el repositorio. Sin él, GitHub no sirve la carpeta `vendor` y la app no arranca.

## 7. Compruébala con dos cuentas

Con dos correos distintos y, si puedes, desde el móvil y el ordenador:

- [ ] Crea la primera cuenta. El correo llega (mira en spam) y su botón la activa.
- [ ] Crea un plan y apunta un peso. Entra desde otro dispositivo: está todo.
- [ ] Crea la segunda cuenta. Empieza vacía: no ve nada de la primera.
- [ ] Pide cambiar la contraseña. La vieja deja de valer.
- [ ] Borra la segunda cuenta. Ya no se puede entrar con ella.

## 8. Antes de dársela a la gente

- **Privacidad.** La app guarda peso, molestias y comidas, que la ley trata como datos de salud. El aviso (`#/privacidad`) y la casilla del registro son un **borrador**: que los revise alguien que sepa de protección de datos. Pregúntale también por el contrato con quien guarda los datos (Supabase tiene uno, el *Data Processing Addendum*) y por el registro de actividades. La Agencia Española de Protección de Datos publica guías gratuitas en https://www.aepd.es.
- **Plan gratuito de Supabase.** 500 MB y 50.000 usuarios al mes. Si casi nadie la usa durante una semana, pueden pausar el proyecto: se reactiva desde el panel y no se pierde nada, pero mientras tanto la app no carga.
- **Copias de seguridad.** El plan gratuito no las ofrece. Cada persona puede descargar lo suyo en Ajustes. Para copiarlo todo hay que usar la herramienta de línea de comandos de Supabase o pasar al plan de pago.
- **Apodos.** Quien se apunta a la clasificación elige el que quiere. Si alguno ofende, bórralo en Supabase, **Table Editor → ranking**: la persona deja de salir y sus datos siguen igual.
- **GitHub Pages** no permite alojar un negocio. Si algún día cobras por la app, la misma carpeta se puede subir a otro alojamiento (y habrá que cambiar las direcciones del paso 3).

## Si algo falla

| Lo que pasa | Qué mirar |
|---|---|
| «Todavía no se pueden crear cuentas» | `SUPABASE` está vacío en `js/environment.js` (paso 5) o no se ha publicado el cambio |
| «Falta poner al día la base de datos» | Paso 2: ejecuta otra vez `supabase/esquema.sql` |
| «La base de datos no ha podido hacerlo (42501…)» | Las reglas no están completas: vuelve a ejecutar `supabase/esquema.sql`, se puede repetir |
| «Todavía no se pueden enviar correos a esa dirección» | Falta el paso 4. Para que se registre gente mientras tanto, apaga **Confirm email** (paso 3) |
| No llega el correo | Spam primero. Después, **Authentication → Logs** en Supabase: dice si Gmail ha rechazado la contraseña |
| El enlace del correo abre `localhost` | **Site URL** (paso 3) |
| «Se han pedido muchos correos seguidos» | El límite por hora: **Rate Limits** |
| Has subido un cambio y se ve lo de antes | El navegador guarda los archivos unos 10 minutos. Espera o recarga sin caché |
| La pantalla se queda en el logotipo | Falta `.nojekyll` (paso 6) o un archivo que no se ha subido |

## De dónde sale lo que dice esta guía

Consultado el 29 de diciembre de 2026: [correo propio](https://supabase.com/docs/guides/auth/auth-smtp), [plantillas](https://supabase.com/docs/guides/auth/auth-email-templates), [direcciones](https://supabase.com/docs/guides/auth/redirect-urls), [contraseñas](https://supabase.com/docs/guides/auth/password-security), [claves](https://supabase.com/docs/guides/api/api-keys), [regiones](https://supabase.com/docs/guides/platform/regions), [límites del plan gratuito](https://supabase.com/docs/guides/platform/org-based-billing), [copias](https://supabase.com/docs/guides/platform/backups) y [contratos](https://supabase.com/legal/customer-resources/data-processing-addendum) de Supabase; [contraseñas de aplicación](https://support.google.com/mail/answer/185833?hl=es) y [límites](https://support.google.com/mail/answer/22839?hl=es) de Gmail; [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Los nombres de los menús pueden cambiar.
