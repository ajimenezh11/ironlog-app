# Convenciones de código y diseño

> Última revisión: 2026-12-29 (1.0 para internet). Convenciones **vigentes** en el código.

## Nombres

- Identificadores de código en **inglés** (`render`, `createRoutine`, `validateSet`); textos de interfaz y comentarios en **español**.
- Claves de la API en inglés y camelCase: `name`, `muscle`, `equipment`, `kind`, `items`, `exId`, `routineId`, `durationMin`.
- Valores del dominio en español: músculos `pecho`, `espalda`…; días `Lunes`…`Domingo`; tipos `compuesto`/`aislamiento`; opciones del generador `musculo`, `fuerza`, `grasa`, `mantener`…
- Rutas de la interfaz en español (`#/rutinas`, `#/nutricion/objetivo`, `#/progreso/historial`).
- Los días van como texto `AAAA-MM-DD` en hora local (`utilidades/fechas.js`); los momentos exactos, en ISO con hora.
- Carpetas y archivos en español y minúsculas (`paginas/rutina-editar.js`, `servicios/datos.js`); una página por archivo.
- Los ids nuevos son 12 letras y números al azar (`api-local.js`): así dos dispositivos con la misma cuenta no repiten ninguno. Se comparan con `String(a) === String(b)`.

## JavaScript

- Cada archivo es un **módulo ES**: importa lo que usa con rutas relativas terminadas en `.js` y exporta su API (`export const store`, `export function generate`). Sin globales propios (ADR-005).
- Las páginas exportan `nav`, `titulo`, `inicializar(contenedor, params)` y, si procede, `narrow`.
- Las páginas con formulario llaman a `ui.setLeaveGuard(modal.confirmLeave)` cuando hay cambios y a `ui.setLeaveGuard(null)` al guardar.
- No crear dependencias circulares: `ui.js` no importa componentes.
- `const` por defecto, `let` si hay reasignación, sin `var`, **sin `eval()`**.
- `async/await` para la red; toda llamada a la API va en `try/catch` y muestra el error al usuario.
- Lógica pura (sin DOM ni red) en `logica/`. Todo lo que se pueda calcular va ahí, con su prueba en `tests/`.
- Las expresiones regulares largas se montan con trozos con nombre (`DAY_LIST`, `PARTS`…) de `logica/vocabulario.js` y llevan al lado un ejemplo de lo que leen.
- Validación declarativa: `validation.rules.*` devuelven texto de error o `null`; `validate(datos, esquema)` devuelve `{ campo: mensaje }`.

## HTML y CSS

- `lang="es"`, `meta viewport`, `theme-color`, descripción.
- Siete hojas: `base.css` (variables en `:root`, textos y estructura), `componentes.css` (lo que se repite), `paginas.css`, `crear.css`, `entrenar.css`, `nutricion.css` y `cuenta.css`.
- La política de seguridad de `index.html` no deja ejecutar scripts dentro del HTML ni hablar con otros servicios: uno nuevo hay que añadirlo a `connect-src`.
- Paleta (ADR-022): suelo `#1B1D1E`, pizarra `#ECEEE6`, tinta `#16181A` y lima `#C6F432`. El lima solo señala: acción principal, lo entendido y lo que cambia. Fuente única: Archivo, incluida en `vendor/fuentes`.
- Una **pizarra** (`.board`) por pantalla, con lo que toca ahora, y su acción en la **bandeja** (`.tray`). Dentro de la pizarra los componentes toman los colores claros porque `.board` cambia las variables.
- Títulos y botones en minúscula normal. Las listas se separan con líneas, no con tarjetas.
- Colores de los macros: proteína azul, hidratos naranja y grasa verde azulado, elegidos para distinguirse con daltonismo. Siempre van con su nombre.
- Las clases `m-protein`, `m-carbs`, `m-fat` y `m-kcal` fijan `--c`; barras, anillos y puntos usan esa variable.
- El atributo `hidden` siempre oculta (`[hidden] { display: none !important }`).
- Móvil primero; a partir de 1000 px el menú pasa a la izquierda y el contenido va en columnas. Las tablas se convierten en fichas por debajo de 700 px.
- `prefers-reduced-motion` desactiva animaciones (también en las escenas 3D).
- Con el dedo (`pointer: coarse`) nada que se pulse baja de unos 44 px.

## Formularios

- `<form novalidate>`; cada campo dentro de `<div class="field" data-field="nombre">` con su `<label for>` y un `<p class="field-error" id="err-nombre" hidden>`.
- `forms.submit(form, esquema)` valida, pinta errores, marca `aria-invalid` y `aria-describedby` y enfoca el primer campo con error.
- `forms.liveClear(form)` borra el error al corregir; `setBusy(form, true)` desactiva el botón mientras se guarda.

## DOM y eventos

- Plantillas de texto + `innerHTML` con **todo dato variable** pasado por `ui.esc()`; los toasts usan `textContent`.
- Delegación de eventos con `closest('[data-…]')`.
- Al navegar, el router clona el contenedor (elimina listeners) y llama a la limpieza que devolvió la vista.
- Búsquedas con espera (*debounce*) de 200–350 ms y contador de peticiones para ignorar respuestas antiguas.

## HTTP

- Las páginas piden los datos con `servicios/http.js`. wger y Open Food Facts usan `http.external()`. Con Supabase solo hablan `cuenta.js` y `almacen-nube.js`. Siempre se comprueba `response.ok`; error de red = `status 0`.
- Lo que llega de una API externa se comprueba campo a campo antes de usarlo (`normalizeProduct`).
- Texto del usuario en filtros `*_like`: siempre con `http.likeValue()`.
- Nada de datos personales en la URL salvo los filtros que escribe el propio usuario.

## Interfaz

- Toasts `ok` / `error`; modales propios (`modal.confirm`, `modal.alert`, `modal.open`) con foco atrapado y Escape.
- Estados de tabla: cargando, vacío (con acción), error (con «Reintentar»).
- Iconos SVG del sprite de `index.html` con `ui.icon('nombre')`; siempre con texto o `aria-label`. Sin emojis.
- Toda gráfica tiene al lado los mismos datos en texto o en una tabla.
- Fechas y números con `toLocale…('es-ES')`.

## Cuentas y datos personales

- Ninguna clave secreta en el código, la documentación ni los commits. `npm run revisar` lo comprueba.
- Una tabla nueva en Supabase lleva siempre `enable row level security`, sus reglas y su prueba en `supabase/pruebas/reglas.sql`.
- Los mensajes no dicen si un correo tiene cuenta.
- Si se guarda un dato nuevo de la persona, hay que ponerlo en `paginas/privacidad.js` y cambiar `env.PRIVACY_VERSION`.
- Al cerrar sesión no queda en el navegador nada de quien estaba.

## Comentarios

- Cabecera en cada archivo con su responsabilidad y las decisiones no obvias.
