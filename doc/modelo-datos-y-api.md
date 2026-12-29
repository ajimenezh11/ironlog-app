# Modelo de datos y API

> Última revisión: 2026-12-29 (1.0 para internet).

## 1. Dónde se guarda

**Cuentas:** las lleva Supabase Auth (`auth.users`): correo, contraseña cifrada y, en los metadatos, `consent_at` (cuándo se aceptó el aviso de privacidad) y `privacy_version` (qué texto).

**Datos:** una tabla, `public.records` (`supabase/esquema.sql`). Cada cosa apuntada es una fila.

| Columna | Tipo | Reglas |
|---|---|---|
| `user_id` | uuid | De quién es. Por defecto, quien hace la petición. Si se borra la cuenta, se borra la fila |
| `list` | text | `exercises`, `routines`, `programs`, `sessions`, `foods`, `meals`, `weights`, `nutritionGoal`, `settings` o `profile` |
| `id` | text | Hasta 64 caracteres. En las tres últimas, el propio nombre de la lista |
| `data` | jsonb | El objeto, tal como lo usa la app. Hasta 50 kB |
| `created_at`, `updated_at` | timestamptz | El orden en que se creó cada cosa importa: el último plan es el que está en marcha |

- **Clave:** (`user_id`, `list`, `id`). Dos personas pueden tener el mismo `id`.
- **Permisos:** quien ha entrado ve, crea, cambia y borra solo sus filas. Sin entrar no se puede nada. Hasta 20.000 filas por persona.
- **`delete_account()`** borra la cuenta de quien la llama y, con ella, sus filas de las dos tablas.
- **Catálogos:** los 109 ejercicios y los 223 alimentos no se copian a cada cuenta: salen de `db.seed.json`. En `records` solo están los que se añaden, los que se cambian y, como `{ "deleted": true }`, los que se borran.

**Clasificación:** `public.ranking`, una fila por persona que se ha apuntado (ADR-036).

| Columna | Tipo | Reglas |
|---|---|---|
| `user_id` | uuid | Clave. De quién es. Si se borra la cuenta, se borra la fila |
| `alias` | text | De 3 a 20 letras, números, espacios, puntos o guiones; empieza y acaba en letra o número. Único, sin distinguir mayúsculas |
| `global` | smallint | Puntos del rango global, de 0 a 700 |
| `pecho`, `espalda`, `hombro`, `biceps`, `triceps`, `pierna`, `gemelos`, `abdominales` | smallint | Puntos de cada músculo, o vacío si no se ha medido |
| `joined_at` | timestamptz | Cuándo se apuntó |

- **Permisos:** cada persona ve, crea, cambia y borra solo su fila.
- **`leaderboard(list)`** es lo único que enseña las de los demás: los 100 primeros del global o de un músculo, y quien pregunta. Devuelve `{ place, alias, points, mine, people }`. Hace falta cuenta.
- La usa `js/servicios/clasificacion.js`. Los rangos no se guardan en ningún otro sitio: se calculan cada vez con las sesiones, el peso y el sexo.

Las páginas no usan la tabla `records`: piden los datos a `api-local.js`, que los tiene en memoria y contesta como una API REST con los recursos de los apartados siguientes.

### 1.1 Entidad relacionada: `exercises`

| Campo | Tipo | Reglas (validadas en el cliente) |
|---|---|---|
| `id` | string | Lo asigna `api-local.js` |
| `name` | string | Obligatorio, 3–50 caracteres, único (sin distinguir mayúsculas) |
| `muscle` | string | Una de: `pecho`, `espalda`, `hombro`, `biceps`, `triceps`, `pierna`, `gemelos`, `abdominales`, `otros` |
| `equipment` | string | Una de: `Máquina`, `Barra`, `Barra Z`, `Polea`, `Mancuernas`, `Peso corporal` |
| `kind` | string | `compuesto` o `aislamiento` |
| `pattern` | string | `sentadilla`, `bisagra`, `unilateral`, `empuje-horizontal`, `empuje-vertical`, `tiron-horizontal`, `tiron-vertical`, `aislamiento` o `core`. Un ejercicio de aislamiento solo puede ser `aislamiento` o `core` |
| `difficulty` | number | 1 fácil, 2 media, 3 difícil (el generador no propone 3 a principiantes) |
| `stress` | array | Zonas que carga: `rodilla`, `hombro`, `lumbar` (puede estar vacía) |
| `zone` | string | Parte concreta del músculo, clave de `ZONES` (`js/dominio/catalogo.js`): `pecho-alto`, `femoral`… |
| `unit` | string | `reps` o `seg` (planchas y otros ejercicios que se aguantan) |
| `needs` | string | Material extra que no hay en cualquier casa: `Barra de dominadas`, `Paralelas`, `Rueda abdominal`. Vacío si no hace falta |
| `starter` | boolean | `true` en las versiones pensadas para empezar |
| `cue` | string | Una frase con cómo se hace |
| `source` | string | `propio` o `wger` (de dónde salieron los datos) |

### 1.2 Entidad principal: `routines`

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | string | Lo asigna `api-local.js` |
| `name` | string | Obligatorio, 2–40 caracteres, único |
| `day` | string | `''` o un día de `Lunes` a `Domingo` |
| `notes` | string | Máx. 200 caracteres |
| `generated` | boolean | `true` si la creó el generador |
| `items` | array | `[{ exId, sets, reps, repsMax, rest }]`: `exId` = `exercises.id`; `sets` 1–10, `reps` 1–100 (mínimo del rango), `repsMax` ≥ `reps` (máximo del rango), `rest` 0–600 s (enteros). En los ejercicios con `unit: 'seg'`, `reps` y `repsMax` son segundos. Opcionales: `group` (letra de la superserie: los ejercicios seguidos con la misma se hacen juntos) y `why` (por qué está ese ejercicio) |

**Relación:** una rutina contiene ejercicios a través de `items[].exId`. No se puede borrar un ejercicio que use alguna rutina (regla en el cliente).

### 1.3 Plan en marcha: `programs`

Un bloque de 4 semanas (ADR-026). El último es el que está en marcha.

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | string | Lo asigna `api-local.js` |
| `name`, `why` | string | Nombre del reparto («Torso y pierna») y su motivo |
| `goal` | string | `musculo`, `fuerza`, `grasa` o `mantener` |
| `start` | string | `AAAA-MM-DD`. De ahí sale la semana en la que vas |
| `routines` | array | Identificadores de sus rutinas |
| `engine` | string | Quién lo diseñó: `reglas` |
| `profile` | object | Lo que se pidió (días, tiempo, músculos, zonas a cuidar…), **sin peso ni altura**. Sirve para poder cambiar el plan después. `boost` cuenta las veces que se ha pedido más de un músculo: `{ "espalda": 2 }`; `freq`, los días de cada uno (`7`: todos los que entrene); `fixed`, series y repeticiones a mano por ejercicio, músculo o tipo: `{ "compuesto": { "sets": 4, "reps": 8 } }`; `rest`, el descanso: segundos, `"corto"` o `"largo"`; y `sessions`, el reparto a mano, con `filled` en los días que completó la app |

**Relación:** `programs.routines[]` → `routines.id`, uno a muchos.

### 1.4 Registro: `sessions`

`{ id, routineId, routineName, date (ISO), durationMin, programId, week, entries: [{ exId, note, sets: [{ kg, reps, done, rir }] }] }`. Se crean al terminar un entrenamiento. `routineName` se copia para que el historial se entienda aunque la rutina se borre (ADR-019). Son opcionales `programId` y `week` (si era de un plan), `note` (nota del ejercicio) y `rir` (repeticiones que podías haber hecho de más). `routineId: 'libre'` es una sesión suelta.

### 1.5 Nutrición: `foods`, `meals`, `weights` y `nutritionGoal`

**`foods`** — catálogo de alimentos. Todos los valores son **por 100 g**.

| Campo | Tipo | Reglas |
|---|---|---|
| `id` | string | Lo asigna `api-local.js` |
| `name`, `brand` | string | Nombre obligatorio, 2–80; marca opcional, ≤ 60. La pareja no se repite |
| `group` | string | Clave de `FOOD_GROUPS` (`js/dominio/catalogo.js`) |
| `kcal` | number | 0–900 |
| `protein`, `carbs`, `fat` | number | 0–100 cada uno y no más de 100 g entre los tres. `carbs` sin fibra |
| `serving`, `servingLabel` | number, string | Ración habitual en gramos y cómo se llama («1 yogur»). Opcionales |
| `barcode` | string | Vacío o un código de 8, 12, 13 o 14 cifras con la de control correcta |
| `favorite` | boolean | Se cambia con `PATCH` |
| `source` | string | `catalogo`, `propio` u `openfoodfacts` |
| `ref` | string | Solo en el catálogo inicial: alimento del USDA o ingredientes de los que sale |

**`meals`** — diario. Un registro por alimento apuntado:
`{ id, date: 'AAAA-MM-DD', meal, foodId, name, grams, kcal, protein, carbs, fat, createdAt }`.
`meal` es `desayuno`, `comida`, `merienda`, `cena` o `picoteo`. Las calorías y los macros son los de **esa cantidad** y se guardan en el apunte, igual que el nombre: cambiar o borrar el alimento no altera los días pasados.

**`weights`** — peso corporal: `{ id, date: 'AAAA-MM-DD', kg }`. Un registro por día; repetir el día lo corrige.

**`nutritionGoal`** — un **único objeto**, no una lista:
`{ sex, age, weight, height, activity, goal, kcal, protein, carbs, fat, manual }`. `{}` si todavía no se ha calculado. `manual: true` si las cifras se han puesto a mano.

**Relación:** `meals.foodId` → `foods.id`, muchos a uno.

### 1.6 Ajustes y ficha: `settings` y `profile`

Dos objetos únicos. `settings`: `{ increment, maxMinutes, sound, barKg, barZKg }` (subida de peso, aviso por tiempo, sonido y lo que pesan tus barras). `profile`: la última ficha de Crear (peso, altura, días, tiempo, objetivo, nivel, material, músculos a reforzar, zonas a cuidar y otras preferencias) y `sex` (`hombre` o `mujer`), que se pide en Rangos.

### 1.7 Peticiones que usa la aplicación

| Operación | Petición | Dónde |
|---|---|---|
| Carga inicial | `GET /exercises?_sort=name&_order=asc`, `GET /routines`, `GET /programs`, `GET /sessions?_sort=date&_order=asc`, `GET /settings`, `GET /profile` | `store.load()` |
| Rutinas, por páginas | `GET /routines?_page=N&_limit=5&_sort=name&_order=asc[&name_like=…]` | Rutinas |
| Ejercicios, por páginas | `GET /exercises?_page=N&_limit=8&_sort=name&_order=asc[&name_like=…][&muscle=…][&equipment=…]` | Ejercicios |
| Historial, por páginas | `GET /sessions?_page=N&_limit=8&_sort=date&_order=desc[&routineName_like=…][&date_gte=…]` | Historial |
| Alimentos, por páginas | `GET /foods?_page=N&_limit=8&_sort=name&_order=asc[&name_like=…][&group=…][&source=…]` | Alimentos, Añadir |
| Favoritos y código de barras | `GET /foods?favorite=true`, `GET /foods?barcode=…&_limit=1` | Añadir alimento |
| Diario de varios días | `GET /meals?date_gte=…&date_lte=…&_sort=createdAt&_order=asc` | Diario, Inicio, Peso y calorías |
| Lo último que se ha comido | `GET /meals?_sort=createdAt&_order=desc&_limit=60` | Añadir alimento |
| Detalle | `GET /routines/:id`, `GET /foods/:id` | Editores |
| Alta | `POST /routines`, `/programs`, `/exercises`, `/sessions`, `/foods`, `/meals`, `/weights` | Formularios, Crear |
| Edición completa | `PUT /routines/:id`, `/programs/:id`, `/exercises/:id`, `/foods/:id`, `PUT /nutritionGoal`, `/settings`, `/profile` | Formularios, plan en marcha, Ajustes |
| Edición de un campo | `PATCH /foods/:id` (favorito), `PATCH /meals/:id` (cantidad o comida), `PATCH /weights/:id` | Alimentos, Diario, Peso |
| Borrado | `DELETE` de cualquiera de las listas | Con confirmación |
| Copia de seguridad | `GET /db` (devuelve todo) | Ajustes |

### Cómo contesta `api-local.js`

Igual que json-server 0.17.4, el servidor de la versión de clase. `tests/datos/api.json` tiene 39 peticiones con lo que contestó aquel y `tests/api-local.test.js` comprueba que se contesta lo mismo.

- El total de resultados va en la cabecera `X-Total-Count`.
- `*_like` es una expresión regular sin distinguir mayúsculas. `http.likeValue()` la escapa, admite cada vocal con y sin tilde y deja palabras en medio.
- `_gte` y `_lte` comparan como texto: por eso las fechas van como `AAAA-MM-DD`.
- Un id que no existe → 404. `POST` → 201. Si el cambio no se ha podido guardar → 503 y todo queda como estaba.

### 1.8 Gestión de errores en el cliente (`js/servicios/http.js`)

- Se comprueba siempre `response.ok`; si no, `HttpError` con `status` (404 → «El registro no existe», 429 → «Demasiadas peticiones seguidas», otros 4xx → «Petición no válida», 503 → «No hay conexión o el servidor no responde», otros 5xx → «Error del servidor»).
- Fallo de red o CORS → `HttpError` con `status: 0`. Tiempo máximo: 10 s (`AbortController`); si se agota, la petición a Supabase también se corta.
- Los fallos de la cuenta son `AccountError`, con `code` y el mensaje en español (`js/servicios/cuenta.js`).
- Respuestas vacías no se parsean; JSON inválido → error controlado.

## 2. Datos que se quedan en el navegador (`localStorage`)

| Clave | Contenido | Hasta cuándo |
|---|---|---|
| `ironlog:sesion` | La sesión abierta. La gestiona la librería de Supabase | Cerrar sesión |
| `ironlog:draft` | Entrenamiento a medias, para no perderlo al recargar | Terminarlo, cerrar sesión o que entre otra persona |
| `ironlog:owner` | De quién es ese entrenamiento | Cerrar sesión |
| `ironlog:prueba`, `ironlog:prueba-datos`, `ironlog:prueba-vacia` | La prueba sin cuenta | Pasarlo a una cuenta o empezar de cero |
| `ironlog:wger-cache` | Búsqueda en wger, sin datos personales | 24 h |

`sessionStorage` guarda el fin del temporizador de descanso y el aviso que se enseña después de recargar.

## 3. APIs externas (solo lectura, opcionales)

### 3.1 Open Food Facts: productos envasados

- `GET https://search.openfoodfacts.org/search?q=yogur&langs=es,en&page_size=20&fields=code,product_name,brands,nutriments`. Por código: `q=code:"8480000205599"`. Sin clave.
- Respuesta: `{ hits: [{ code, product_name, brands: ['xx:Marca'], nutriments: { 'energy-kcal_100g', 'energy-kj_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g', … } }], count, page, … }`. **[Confirmado con una respuesta real guardada en `tests/datos/`]**
- `normalizeProduct()` la traduce al formato de `foods`: quita el prefijo de la marca, pasa de kJ a kcal si hace falta y descarta productos sin nombre o sin calorías.
- Límite de unas 10 búsquedas por minuto. Licencia ODbL: hay que citar la fuente.
- **[Pendiente]** Llamada en directo desde el navegador: no se ha podido probar desde el entorno donde se programó.

### 3.2 wger: ejercicios

- `GET https://wger.de/api/v2/language/?limit=100` y `GET https://wger.de/api/v2/exerciseinfo/?limit=400`.
- Uso: botón «Buscar en wger» del alta de ejercicio; rellena nombre, músculo y, si se puede deducir, material.
- **[Pendiente]** Respuesta real y CORS no verificados desde este entorno.

## Al cambiar algo

- Un campo nuevo dentro de `data` no necesita tocar la base de datos. Las cuentas que ya existen no lo tendrán: el código tiene que contar con ello.
- Una lista nueva sí: hay que añadirla a `records_list` en `supabase/esquema.sql`, a `EMPTY` en `js/servicios/datos-partida.js` y a `RESOURCES` en `js/environment.js`.
- Si cambian los ids de `db.seed.json`, los cambios que haya hecho la gente en esos registros se quedan sueltos.
