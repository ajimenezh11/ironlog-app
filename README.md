# IronLog

![IronLog: el plan de la semana, la sesión de hoy y el diario de comidas](doc/img/portada.png)

App web de gimnasio y nutrición: escribes cómo quieres entrenar, te hace el plan, te guía mientras entrenas y te enseña si progresas. Cada persona tiene su cuenta y ve sus datos en cualquier dispositivo.

Está hecha con HTML, CSS y JavaScript, sin frameworks. Las cuentas y los datos se guardan en Supabase (PostgreSQL). Nació como proyecto de clase de Alberto Jiménez Hernández (2.º DAW, IES Castelar, Badajoz); esta es la versión para usarla en internet.

**Pruébala: https://ajimenezh11.github.io/ironlog-app/** (con «Probar sin cuenta» no hace falta registrarse). Está en pruebas: la app todavía no tiene correo propio, así que quien olvida la contraseña no puede recuperarla, y falta que alguien revise el aviso de privacidad. Cómo va, en [doc/poner-en-internet.md](doc/poner-en-internet.md).

## Probarla en tu ordenador

Necesitas [Node.js](https://nodejs.org) 20 o superior. En una terminal, dentro de esta carpeta:

```bash
npm install     # solo la primera vez
npm start
```

Abre **http://localhost:3000**. Funciona entera, también las cuentas: un programa hace de Supabase en tu ordenador, con PostgreSQL de verdad. Los correos no salen a internet, se leen en **http://localhost:3000/_correo**. Para pararla, **Ctrl + C**.

| Comando | Qué hace |
|---|---|
| `npm start` | La app con las cuentas y los datos en tu ordenador (carpeta `.nube-local`; si la borras, empiezas de cero) |
| `npm test` | 254 pruebas automáticas, incluidas las de las cuentas y las reglas de la base de datos |
| `npm run web` | La app en http://localhost:5500 con tu Supabase de verdad, como estará en internet |
| `npm run revisar` | Dice qué falta en `js/environment.js` antes de publicar y si se ha colado algo secreto |
| `npm run datos` y `npm run modelo` | Vuelven a generar los datos de ejemplo y el cuerpo 3D |

> En PowerShell, si npm da error de «ejecución de scripts deshabilitada», usa cmd o escribe `npm.cmd` en vez de `npm`.
>
> Desde el móvil, en la misma wifi: arranca en cmd con `set HOST=0.0.0.0&& npm start` y abre `http://IP-del-ordenador:3000`.

## Ponerla en internet

Los archivos se sirven desde la rama `main` de este repositorio: lo que entra en `main` se publica solo en un par de minutos. Antes de unir un cambio hay que pasar `npm test` y `npm run revisar`.

Paso a paso, con lo que ya está hecho y lo que falta, en **[doc/poner-en-internet.md](doc/poner-en-internet.md)**: crear el proyecto de Supabase, conectar los correos, rellenar `js/environment.js` y publicar la web con GitHub Pages.

## Qué se puede hacer

| Pantalla | Funciones |
|---|---|
| **Cuenta** | Crear cuenta con correo y contraseña, activarla, entrar, recuperar y cambiar la contraseña, cerrar sesión y borrar la cuenta con todos sus datos. También se puede probar la app sin cuenta y pasar después lo creado. |
| **Hoy** | La sesión que toca según tu plan, la semana y lo que llevas comido. |
| **Crear** | Escribe «4 días, una hora, más espalda y me molesta la rodilla»: subraya lo que entiende, rellena la ficha y arma la semana mirando tu historial. El plan se cambia pidiéndoselo o a mano. |
| **Entrenar** | Peso que toca según la última vez, discos que hay que poner en cada lado, superseries, descanso con cuenta atrás y notas. Lo que llevas no se pierde al recargar. |
| **Rutinas y ejercicios** | Rutinas propias y 109 ejercicios con su técnica. |
| **Nutrición** | Diario de comidas, 223 alimentos, productos envasados por código de barras y objetivo de calorías. |
| **Progreso** | En qué subes, recuperación de cada músculo en un cuerpo 3D, peso e historial. |
| **Rangos** | De Hierro a Iridio, uno por músculo y otro global, según lo que levantas, tu peso y tu sexo. Dice con qué marca subes al siguiente. Quien quiera se apunta con un apodo a la clasificación. |
| **Ajustes** | Barras de tu gimnasio, sonido, cuenta y copia de seguridad en JSON. |

Los planes los hacen reglas escritas en JavaScript, no una inteligencia artificial. Son orientativos y no sustituyen a un profesional.

## Seguridad y privacidad

- Cada persona solo puede leer y cambiar lo suyo. Lo impide la base de datos (`supabase/esquema.sql`), no el código del navegador.
- Lo único que ven los demás es el apodo y los puntos de quien se apunta a la clasificación.
- En este repositorio no hay ninguna clave secreta. `npm run revisar` avisa si aparece una.
- La página solo ejecuta su propio código y solo se comunica con Supabase, Open Food Facts y wger (política de seguridad en `index.html`).
- El aviso de privacidad (`#/privacidad`) es un borrador: hay que revisarlo antes de abrir la app al público.

## Estructura

```text
index.html · css/ · icons/ · vendor/   la web y las librerías que usa
js/app.js                               arranque, enrutador y quién puede ver cada página
js/environment.js                       configuración: lo único que hay que rellenar
js/servicios/                           cuenta · almacen-nube · api-local · datos · http · nutricion…
js/logica/                              reglas de los planes, el progreso y la nutrición (sin DOM, con pruebas)
js/paginas/ · js/componentes/           pantallas y piezas que se repiten
supabase/                               tablas, reglas de acceso, correos y sus pruebas
scripts/ · tests/                       servidor local, revisión antes de publicar y pruebas
doc/                                    documentación técnica (empezar por doc/README.md)
```

## Créditos y licencias

- **supabase-js** 2.121.0, © Supabase, licencia MIT (`vendor/supabase-LICENSE.txt`).
- **Three.js** r149, © three.js authors, licencia MIT (`vendor/three-LICENSE.txt`).
- **Archivo**, de Omnibus-Type, licencia SIL OFL (`vendor/fuentes/`).
- **Alimentos:** valores de USDA FoodData Central (SR Legacy, dominio público) tomados de *tempo-food-db*: «Food nutrition data from TempoLife (tempolife.app), CC-BY-4.0». Los hidratos se dan sin la fibra, como en las etiquetas europeas, y los platos preparados se calculan con sus ingredientes.
- **Open Food Facts** (https://world.openfoodfacts.org), licencia ODbL: productos envasados que se buscan desde la app.
- **wger** (https://wger.de): búsqueda opcional de ejercicios.
