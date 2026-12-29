# Arquitectura y estructura

> Última revisión: 2026-12-29 (1.0 para internet). Describe el código tal como está. Decisiones en `decisiones-tecnicas.md`.

## Estructura

```text
ironlog/
├── index.html               Maquetación base, iconos SVG y política de seguridad (CSP)
├── css/                     base · componentes · paginas · crear · entrenar · nutricion · rangos · cuenta
├── db.seed.json             Catálogos de ejercicios y alimentos, y los datos inventados de la prueba sin cuenta
├── supabase/
│   ├── esquema.sql          Tablas records y ranking, reglas de acceso, clasificación y borrado de la cuenta
│   ├── correos/             Textos de los dos correos que envía la app
│   └── pruebas/             preparar.sql (imita lo que trae Supabase) y reglas.sql (comprueba los permisos)
├── scripts/                 start.js (servidor local) · nube-local.js (hace de Supabase) · revisar.js (antes de publicar)
│                            build-seed.js, build-cuerpo.js y datos/ (datos de partida y modelo 3D)
├── tests/                   generator · interprete · entreno · rangos · nutrition · api-local · cuentas
├── vendor/                  supabase.js 2.121.0 (MIT), three.min.js r149 (MIT) y fuentes/ (Archivo, OFL)
└── js/
    ├── app.js               Arranque, enrutador, quién puede ver cada página y carga de sus datos
    ├── environment.js       Configuración: Supabase, responsable de los datos, recursos, tamaños de página…
    ├── dominio/             catalogo.js (músculos, material, patrones, comidas, macros…) y marcas.js (rangos y
    │                        marca de referencia de cada ejercicio)
    ├── servicios/
    │   ├── cuenta.js        Quién usa la app. Único módulo que habla con el servicio de cuentas
    │   ├── almacen-nube.js  Guarda en Supabase lo de quien ha entrado
    │   ├── almacen-navegador.js  Guarda en el navegador lo de quien prueba sin cuenta
    │   ├── api-local.js     Contesta en el navegador a las peticiones de datos: filtros, orden, páginas
    │   ├── datos-partida.js Con qué se empieza: catálogos o datos de ejemplo
    │   ├── http.js          Peticiones: métodos, errores, tiempo máximo, escape de filtros
    │   ├── datos.js         store: ejercicios, rutinas, planes, sesiones y ajustes, en memoria
    │   ├── motor.js         Quién diseña los planes: create, change y moveDay (ADR-024)
    │   ├── nutricion.js     nutrition: alimentos, diario, pesos y objetivo
    │   ├── rangos.js        Junta sesiones, peso y sexo para calcular los rangos
    │   ├── clasificacion.js Apuntarse, quitarse y ver la clasificación (tabla ranking)
    │   ├── validaciones.js  Reglas reutilizables y validate(datos, esquema)
    │   ├── formularios.js   Leer, validar, pintar errores junto al campo, rellenar, estado ocupado
    │   ├── wger.js          Búsqueda opcional de ejercicios (API pública)
    │   └── openfoodfacts.js Búsqueda de productos envasados (API pública) y su traducción
    ├── logica/              Funciones puras, con pruebas:
    │   │                      crear      vocabulario · interprete · generador · cambios · revision
    │   │                      entrenar   agenda (qué toca) · programa (semana) · sesion · discos · progreso
    │   │                      además     contexto (resumen del historial) · rangos · nutricion
    ├── componentes/         acceso (formularios de la cuenta), tabla, paginador, modal, toast, subnav, cantidad,
    │                        escaner, temporizador, rotulador (texto que se subraya), plan, ficha-ejercicio,
    │                        barra (discos en SVG), insignia (rango en SVG), graficas (canvas), columnas (HTML), anillos (SVG)
    ├── utilidades/          ui (esc, iconos, menú, aviso al salir) · formato · fechas · pantalla · descargas
    ├── escenas3d/           escenario (base), barra (discos), disco (rango), cuerpo + cuerpo-malla, barras, anillos
    └── paginas/             bienvenida, registro, entrar, recuperar, confirmar, nueva-clave, privacidad
                             inicio · rutinas, rutina-editar, ejercicios, ejercicio-editar, entrenar · generador
                             nutricion, nutricion-anadir, nutricion-objetivo, alimentos, alimento-editar
                             progreso, rangos, clasificacion, progreso-cuerpo, historial · ajustes
```

## De dónde salen los datos

```text
páginas ─► datos.js, nutricion.js ─► http.js ─► api-local.js (datos en memoria)
                                                     │ load() al entrar · save() en cada cambio
                              ┌──────────────────────┴──────────────────────┐
                     almacen-nube.js                              almacen-navegador.js
              Supabase, tabla records (cuenta)                 localStorage (prueba sin cuenta)
```

Las páginas no saben dónde se guarda nada. La clasificación va aparte: `clasificacion.js` habla directamente con Supabase, porque es lo único que se comparte. Para cambiar de proveedor bastaría con reescribir `cuenta.js`, `almacen-nube.js` y `clasificacion.js`.

## Quién ha entrado

`account.who` vale el id de la persona, `'prueba'` o `null`. El enrutador lo mira en cada cambio de página:

1. Si la página no es para esa persona, la manda a otra: sin entrar, a `#/bienvenida`; con cuenta, `#/entrar` lleva al inicio. Lo dice la propiedad `for` de la tabla de rutas.
2. Si los datos en memoria son de otra persona (`loadedFor`), carga los suyos antes de pintar nada.
3. Cuando entra o sale alguien, `account.onChange` avisa. Si había datos cargados, **se recarga la página entera**, para que no quede en memoria nada de quien estaba antes.

Esto es comodidad, no seguridad. Quien cambie el código en su navegador puede abrir cualquier página, pero la base de datos solo le dará lo suyo.

## Cómo se cargan los módulos

1. `index.html` carga `vendor/three.min.js` y `vendor/supabase.js` como scripts clásicos (crean las variables globales `THREE` y `supabase`) y después `<script type="module" src="js/app.js">`.
2. El navegador lee los `import` de `app.js`, descarga cada módulo una sola vez y los evalúa en orden de dependencias. Las rutas son **relativas al archivo** que importa (`'../servicios/datos.js'`).
3. Los módulos ES solo funcionan servidos por http (`npm start`), no con doble clic (`file://`).
4. No hay variables globales propias: cada módulo exporta lo que ofrece y quien lo usa lo importa.

## Contrato de las páginas

Cada archivo de `js/paginas/` exporta:

| Export | Para qué |
|---|---|
| `nav` | Sección del menú que se marca como activa |
| `titulo` | Título de la pestaña del navegador |
| `inicializar(contenedor, params)` | Pinta la página en el contenedor, enlaza sus eventos y devuelve una función de limpieza (temporizadores, escenas 3D) |
| `narrow` (opcional) | `true` si en escritorio va en una columna estrecha |

`app.js` tiene una tabla de rutas (expresión regular → página, y para quién es). Al cambiar el hash:

1. Si la página tiene cambios sin guardar (`ui.setLeaveGuard`), pregunta antes de salir.
2. Cierra las ventanas abiertas y ejecuta la limpieza de la página anterior.
3. Sustituye `#view` por un clon vacío (así desaparecen los eventos antiguos), marca el menú y pone el título.
4. Llama a `inicializar` y pasa el foco al contenido, para que el teclado y los lectores de pantalla sigan desde ahí.

## Responsabilidades

| Pieza | Responsabilidad |
|---|---|
| `servicios/cuenta.js` | Registro, entrada, enlaces de los correos, contraseña, cierre y borrado. Traduce los errores. No arranca con una clave secreta. |
| `servicios/almacen-nube.js` | Pide todas las filas de la cuenta (de mil en mil), las une a los catálogos y guarda cada cambio en su fila. |
| `servicios/api-local.js` | Mismas respuestas que una API REST. Si un cambio no se puede guardar, lo deshace y contesta 503. |
| `servicios/http.js` | `response.ok`, error de red (`status 0`), tiempo máximo (10 s), `X-Total-Count`, texto de búsqueda → expresión regular sin tildes. `external()` para las APIs públicas. |
| `servicios/datos.js` | Trae ejercicios, rutinas, planes, sesiones, ajustes y la ficha del generador al entrar. Los listados piden cada página; cada alta, edición o borrado actualiza la copia en memoria. |
| `servicios/nutricion.js` | Todo lo de nutrición. Cada página pide lo que necesita. |
| `servicios/validaciones.js` + `formularios.js` | Validación con esquemas y errores accesibles (`aria-invalid`, `aria-describedby`, foco en el primer error). |
| `servicios/motor.js` | Recibe lo que se pide y devuelve el plan contando cómo lo hace (eventos `status`, `plan`, `day`, `item`). La página no sabe quién lo diseña. |
| `logica/interprete.js` + `vocabulario.js` | Texto → campos de la ficha y órdenes («quita el viernes»). Devuelve también qué trozos ha entendido y qué no sabe tener en cuenta. |
| `logica/generador.js` | Ficha + catálogo + historial → plan de la semana o sesión suelta. |
| `logica/cambios.js` | Aplica una orden a un plan ya hecho tocando lo mínimo y cuenta qué ha cambiado. |
| `logica/sesion.js` | Entrenamiento en curso: qué serie toca (también en superseries) y cuánto se descansa. |
| `logica/rangos.js` | Mejor marca de cada ejercicio → puntos → rango del músculo y global. También la marca que hace falta para subir y qué ha subido con una sesión (ADR-035). |
| `logica/nutricion.js` | Fórmulas del objetivo, sumas, código de barras y evolución del peso. No toca el DOM ni la red. |
| `componentes/tabla.js` | Tabla con estados cargando, vacío y error; en el móvil cada fila es una tarjeta. |
| `componentes/modal.js` | Ventanas con foco atrapado, Escape y vuelta del foco al botón que las abrió. |
| `escenas3d/escenario.js` | Renderizador, pausa fuera de pantalla, movimiento reducido y liberación de memoria. |

## Flujos

### Crear una cuenta
1. `registro.js` valida el correo, la contraseña y la casilla del permiso. `account.register()` la crea y envía el correo. Mientras la app no tenga correo propio (`env.MAIL_READY`), entra directamente y no hay paso 2.
2. El enlace del correo abre la app con un código detrás de la almohadilla. `cuenta.js` lo lee, lo quita de la dirección y `confirmar.js` enseña un botón. Al pulsarlo, el código se cambia por la sesión (ADR-030).
3. `app.js` carga los datos. Si la cuenta está vacía y en ese navegador se había probado la app, pregunta si se pasa lo que se creó (`offerTrial`).

### Olvidar la contraseña
Igual, desde `recuperar.js`. Al confirmar, `account.recovering` queda activo y `nueva-clave.js` no pide la contraseña actual. La respuesta es la misma exista o no la cuenta.

### Alta de rutina
Formulario → `forms.submit(form, esquema)` → `store.createRoutine()` → `http.post('routines')` → aviso y paso al editor. Si falla, aviso de error, el botón vuelve a activarse y no se pierde lo escrito.

### Listado paginado y filtrado
Filtro (espera de 300 ms) → `store.pageRoutines({ page, text })` → `GET /routines?_page&_limit&name_like` → `tabla.render()` + `paginador.render({ total })`. Un contador (`token`) descarta las respuestas que llegan tarde.

### Apuntar una comida
1. `nutricion-anadir.js` enseña lo último que se ha comido y los favoritos. Al escribir, `nutrition.pageFoods()` busca en `/foods`.
2. Al pulsar un alimento, `quantity.open()` pide los gramos y calcula en directo con `macrosFor()`.
3. `nutrition.addMeal()` hace `POST /meals`. El apunte guarda **sus propias calorías**: si luego se corrige o se borra el alimento, los días anteriores no cambian.
4. Un producto de Open Food Facts se guarda antes en `/foods`; la próxima vez ya sale en el catálogo propio.

### Buscar en Open Food Facts
Solo al pulsar «Buscar» (la API pide no consultar con cada tecla) → `http.external()` → `normalizeProduct()` comprueba campo a campo y descarta lo que no tenga nombre o calorías → resultados en memoria mientras dura la visita. Si la API falla, se dice qué ha pasado y se ofrece crear el alimento a mano.

### Crear un plan
1. **Pedirlo** (`#/generador`). Con cada tecla, `interpret(texto)` devuelve lo que entiende: `rotulador.js` lo subraya y la ficha se rellena. Lo que se toca a mano manda sobre el texto.
2. **Construirlo.** `engine.create()` llama a `generate(ficha, catálogo, semilla, historial)`: reparto → huecos → mejor ejercicio por puntos → corte por tiempo → series por semana → motivo de cada uno. Los eventos se pintan según llegan.
3. **Cambiarlo** (`componentes/plan.js`). «Más espalda, quita el viernes» → `applyChange()` → plan nuevo con lo que cambia subrayado y una respuesta. Se puede deshacer. También se edita a mano: series, orden de días, superseries y ejercicios.
4. **Guardarlo.** `store.savePlan()` hace un `POST` o `PUT` por rutina y otro del plan (`/programs`). Si sustituye a otro, borra las rutinas que generó aquel, no las hechas a mano.

`#/generador/hoy` hace una sola sesión con lo que más falta hace y `#/generador/plan` abre el plan en marcha para cambiarlo.

### Entrenar
`buildDraft()` prepara la sesión con el peso sugerido y las series de esa semana. El borrador vive en `localStorage`: se puede recargar a medias. Cada serie hecha pone en marcha el descanso (`temporizador.js`). «Terminar» → `POST /sessions`; si falla, se puede reintentar sin perder nada. Con la sesión ya guardada, el resumen enseña los rangos que han subido y pone al día la clasificación de quien se haya apuntado.

### Ver los rangos
`#/progreso/rangos` pide el sexo y el peso si no los tiene (los busca antes en las pesadas, el objetivo de calorías y la ficha de Crear). Después `ranks.load()` calcula todo con las sesiones que ya están en memoria. En `#/progreso/clasificacion`, `board.mine()` dice si estás apuntado, `board.sync()` actualiza tus puntos si han cambiado y `board.top()` trae la lista elegida.

## Dependencias

```text
environment ─► servicios/http ─► datos, nutricion, wger, openfoodfacts ─► páginas
environment ─► servicios/cuenta ─► app, almacen-nube, clasificacion y páginas de la cuenta
datos-partida ─► almacen-nube, almacen-navegador ─► app ─► api-local ─► http
servicios/validaciones ─► servicios/formularios ─► páginas
dominio/*, utilidades ─► logica/* ─► páginas
logica/rangos, datos, nutricion ─► servicios/rangos ─► rangos, clasificacion, entrenar, inicio
vocabulario ─► interprete ─► cambios ─► servicios/motor ─► generador
utilidades/ui ─► componentes/* ─► páginas
escenas3d/escenario ─► barra, disco, cuerpo, barras, anillos ─► inicio, entrenar, generador, progreso, rangos, nutricion
app ─► páginas, store, timer, modal
```

No hay dependencias circulares.
