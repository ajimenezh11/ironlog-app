# Registro de decisiones técnicas (ADR)

> Última revisión: 2026-12-29. De la ADR-001 a la 026 son del proyecto de clase y se conservan como historia; de la 027 en adelante, de la versión para internet. Estados: **Aceptada** o **Implantada** (vigente), **Propuesta** (pendiente de aprobación), **Sustituida**.

## Plantilla de decisión

### ADR-XXX — Título breve

- **Estado:** Propuesta / Aceptada / Sustituida.
- **Fecha:** AAAA-MM-DD.
- **Contexto:** Qué problema o necesidad obliga a decidir.
- **Opciones:** Alternativas razonables consideradas.
- **Decisión:** Qué se ha elegido.
- **Motivos:** Por qué se elige.
- **Consecuencias:** Beneficios, limitaciones y efectos sobre el código.
- **Impacto educativo:** Qué conceptos del módulo permite practicar o qué complejidad introduce.

---

### ADR-001 — Dominio: seguimiento de entrenamientos de gimnasio

- **Estado:** Aceptada.
- **Fecha:** 2026-12-04.
- **Contexto:** Cada alumno debe elegir un dominio con una necesidad identificable.
- **Opciones:** Dashboard de fútbol y NBA con APIs públicas; planificador de rutinas de gimnasio.
- **Decisión:** IronLog, planificador de rutinas con seguimiento del progreso.
- **Motivos:** Necesidad real y conocida por el alumno; permite entidades relacionadas, formularios con reglas de negocio claras y cálculos propios. El dashboard dependía de planes gratuitos muy limitados (sin estadísticas ni datos en directo).
- **Consecuencias:** El valor del proyecto depende de la lógica en cliente (1RM, sugerencias, récords) y de una buena gestión de datos.
- **Impacto educativo:** Arrays y objetos, funciones puras, validación con reglas de negocio, DOM y eventos.

### ADR-002 — Entidades: Rutinas (principal) y Ejercicios (relacionada)

- **Estado:** Aceptada por el alumno.
- **Fecha:** 2026-12-10.
- **Contexto:** Los requisitos exigen una entidad principal y otra relacionada, ambas gestionables.
- **Opciones:** (a) Rutinas + Ejercicios; (b) Sesiones + Ejercicios.
- **Decisión:** (a). Las **rutinas** son la entidad principal con CRUD completo, filtro y paginación; los **ejercicios** son un catálogo propio con CRUD; una rutina contiene ejercicios con series, repeticiones y descanso. El **registro de sesiones** y el seguimiento son un valor añadido.
- **Motivos:** Relación natural y fácil de demostrar (una rutina se compone de ejercicios); el prototipo ya tiene buena parte de ella.
- **Consecuencias:** Implementados el CRUD de ejercicios propios y el listado de rutinas con filtro y paginación (v3). Regla al borrar: **no se permite** borrar un ejercicio que use alguna rutina (se muestra en qué rutinas está); si solo aparece en el historial, se avisa y se permite.
- **Impacto educativo:** Relación entre entidades, integridad de datos en cliente, formularios de alta y edición.

### ADR-003 — Persistencia con json-server 0.17.4

- **Estado:** Sustituida en esta versión por la ADR-027 y la ADR-029.
- **Fecha:** 2026-12-10.
- **Contexto:** Los requisitos piden preferentemente una API REST; `localStorage` solo con autorización previa del profesor. El prototipo usaba `localStorage`.
- **Opciones:** API proporcionada por el profesor; json-server propio; `localStorage` autorizado. Dentro de json-server: 0.17.x (estable, `_page/_limit`, `*_like`, cabecera `X-Total-Count`) o 1.x beta (parámetros distintos: `_per_page`, sin `_like`).
- **Decisión:** **json-server 0.17.4** como dependencia de desarrollo (`package.json`), con `db.json` propio. Recursos `exercises`, `routines` y `sessions`. `localStorage` solo guarda datos del navegador que no son entidades: ajustes, borrador de la sesión en curso y último formulario del generador.
- **Motivos:** Permite practicar `GET/POST/PUT/DELETE`, códigos de estado y errores de red sin desarrollar un backend. La 0.17 tiene paginación y filtros documentados y estables. Se comprobó su comportamiento real antes de programar (ver `modelo-datos-y-api.md`).
- **Consecuencias:** La app necesita json-server arrancado (`npm start`); si no responde, muestra una pantalla de error con «Reintentar». Los identificadores son cadenas. Los filtros `name_like` son expresiones regulares en json-server: el cliente escapa el texto del usuario (`http.likeValue`).
- **Impacto educativo:** RA7 completo: `fetch`, JSON, `response.ok`, estados de carga y error, paginación en servidor.

### ADR-004 — Retirada del modo entrenador

- **Estado:** Aceptada.
- **Fecha:** 2026-12-10.
- **Contexto:** Una versión de la presentación incluía un modo entrenador (panel de clientes, comentarios).
- **Decisión:** Se elimina del alcance. El proyecto se centra solo en el seguimiento del propio usuario.
- **Motivos:** Decisión del alumno para mantener un alcance asumible.
- **Consecuencias:** Sin roles ni cuentas. Posible mejora futura.

### ADR-005 — Módulos ES con carpetas por responsabilidad

- **Estado:** Aceptada e implantada en la v4 (el alumno pidió «toda la aplicación mejor estructurada respetando las pautas del profesor»). Sustituye a la opción provisional de la v3.
- **Fecha:** 2026-12-10.
- **Contexto:** Los requisitos piden módulos separados por responsabilidad y, en la defensa, explicar cómo se cargan los módulos y qué hacen `import` y `export`. El proyecto de referencia usa módulos ES con `paginas/`, `componentes/`, `servicios/`.
- **Opciones:** (1) seguir con scripts clásicos y `window.IronLog`; (2) módulos ES.
- **Decisión:** (2). `index.html` carga `js/app.js` con `type="module"`; carpetas `paginas/`, `componentes/`, `servicios/`, `logica/`, `dominio/`, `utilidades/`, `escenas3d/`. Cada página exporta `inicializar(contenedor, params)` y `nav`. `package.json` declara `"type": "module"` para que Node use la misma sintaxis en scripts y pruebas.
- **Consecuencias:** Sin variables globales propias; dependencias explícitas y sin ciclos. La app ya no se abre con doble clic (ya pasaba al depender de json-server): se sirve con `npm run web`.
- **Impacto educativo:** `import/export`, rutas relativas, separación de responsabilidades y punto de inicialización por página.

### ADR-006 — Scripts clásicos con espacio de nombres global

- **Estado:** Sustituida por ADR-005 (v4).
- **Fecha:** 2026-12-04.
- **Decisión anterior:** IIFE por archivo y un global `window.IronLog`, para poder abrir el prototipo con doble clic.

### ADR-007 — Three.js para escenas 3D

- **Estado:** Implantada. **Pendiente de confirmar con el profesor** (los requisitos piden evitar dependencias innecesarias).
- **Fecha:** 2026-12-04 (mejorada el 2026-12-10 y el 2026-12-28).
- **Contexto:** Barra que se carga con un disco por sesión en Hoy, cuerpo con los músculos en Crear y Progreso, anillos de macros en Nutrición y barras de volumen. En la v6 se quitan la mancuerna, las partículas y los brillos: cada escena enseña un dato.
- **Qué es de la librería y qué es propio:** Three.js aporta el renderizador WebGL, cámaras, materiales y geometrías básicas. Es código propio: los modelos (discos, barra, cuerpo), los colores según tus datos, la interacción (arrastrar, tocar un músculo con *raycaster*), la pausa cuando la escena no se ve y la liberación de memoria al salir.
- **Alternativa si el profesor no lo acepta:** cada vista ya tiene una versión sin 3D (lista o gráfica 2D) que se usa cuando no hay WebGL; bastaría con usarla siempre y quitar `vendor/` y `js/escenas3d/`.

### ADR-008 — API pública de wger: importación opcional de ejercicios

- **Estado:** Aceptada (v3).
- **Fecha:** 2026-12-10.
- **Decisión:** wger deja de ser la fuente de ejercicios. Solo se usa en el alta de ejercicio («Buscar en wger») para rellenar el formulario; el usuario revisa y guarda en la API propia. Si wger falla, se avisa y el alta manual sigue funcionando.
- **Pendiente:** CORS desde `localhost` **no verificado** en este entorno (sin acceso a wger.de).

### ADR-009 — CSS propio sin framework visual

- **Estado:** Aceptada (observada).
- **Decisión:** CSS propio con variables, sin Bootstrap. En la v6 son seis hojas (`base`, `componentes`, `paginas`, `crear`, `entrenar`, `nutricion`) y una fuente en `vendor/fuentes`, para no depender de Google Fonts. El diseño se explica en ADR-022.
- **Consecuencias:** Más control visual; en la defensa hay que poder explicar el diseño responsive y las variables.

### ADR-010 — Gráficas 2D con Canvas propio

- **Estado:** Aceptada (observada).
- **Decisión:** `js/componentes/graficas.js` dibuja líneas y barras con la API de `<canvas>`, sin Chart.js. Al señalar un punto se leen sus valores. Las columnas de calorías son HTML (`columnas.js`) y los anillos, SVG (`anillos.js`).
- **Motivos:** Funciona sin conexión y es código explicable.

### ADR-011 — Generador de rutinas personalizadas con reglas propias

- **Estado:** Aceptada por el alumno. La versión 2 (v4), que se describe aquí, la **sustituye la 3 en ADR-023**; se conserva como historial.
- **Fecha:** 2026-12-10.
- **Contexto:** El alumno quiere que, rellenando un formulario, la app cree una rutina personalizada de calidad profesional.
- **Opciones:** (a) reglas propias en el cliente; (b) una API externa o un modelo de IA.
- **Decisión:** (a), en `js/logica/generador.js` (funciones puras):
  1. **Reparto** por días: 2 = cuerpo completo A/B; 3 = torso · pierna · cuerpo completo (principiante: cuerpo completo A/B/C); 4 = torso/pierna ×2; 5 = torso/pierna + empuje/tirón/pierna; 6 = empuje/tirón/pierna ×2. Cada músculo se trabaja unas 2 veces por semana.
  2. **Plantillas de sesión por patrones de movimiento**: cada sesión es una lista ordenada de huecos (sentadilla, bisagra de cadera, unilateral, empuje horizontal/vertical, tirón horizontal/vertical) seguida de aislamiento por músculo y core.
  3. **Elección del ejercicio** de cada hueco por puntuación: material disponible, zonas a cuidar (excluye los que cargan rodilla, hombro o zona lumbar), dificultad según nivel (sin ejercicios difíciles para principiantes), músculo principal del patrón, peso corporal solo si no hay material, y variedad entre sesiones. Una semilla permite «otra versión».
  4. **Tiempo**: se añaden ejercicios mientras el tiempo estimado (7 min de calentamiento + series × (trabajo + descanso) + 1 min por cambio + cardio final) quepa en el tiempo elegido; máximo 8/10/12 ejercicios por nivel. Si no cabe ni con 3, se quitan series.
  5. **Objetivo** → rangos de repeticiones y descansos (compuesto / aislamiento): músculo 6–10 y 10–15 (120/75 s); fuerza 3–6 y 8–12 (180/90 s); perder grasa 8–12 y 12–20 (75/45 s) + 15 min de cardio; mantenerse 8–12 y 10–15 (90/60 s) + 10 min.
  6. **Nivel** → series (principiante 3/2, intermedio 3/3 con 4 en el primer básico, avanzado 4/3 con 5) y rango de **volumen semanal** (8–12, 10–16, 12–20 series para un músculo grande; proporcional para el resto, contando media serie indirecta de bíceps/tríceps en tirones/empujes). El generador sube o baja series hasta quedar en rango si el tiempo lo permite.
  7. **Músculo prioritario**: un ejercicio extra tras los básicos en las sesiones que lo trabajan y rango de volumen un 25 % mayor.
  8. **Progresión de 4 semanas**: RIR 3 → 2 → 1 (+1 serie en el primer ejercicio) y semana 4 de descarga con la mitad de series. Doble progresión para subir peso.
  9. **IMC** solo para recomendaciones orientativas; no cambia el plan ni es consejo médico.
- **Resultado:** vista previa con semana, tiempo por sesión, volumen por músculo, mapa 3D, progresión y botón «↻» para cambiar un ejercicio por otro equivalente; «Guardar» crea las rutinas con `POST /routines` (`generated: true`), editables después.
- **Impacto educativo:** formularios con varios tipos de control, validación, lógica de negocio pura con pruebas (`npm test`), arrays y objetos.

### ADR-012 — Retirada del service worker

- **Estado:** Aceptada (v3).
- **Fecha:** 2026-12-10.
- **Contexto:** El prototipo guardaba en caché todos los archivos («cache first»). Con los datos en la API no aporta modo sin conexión y, durante el desarrollo, podía servir archivos antiguos.
- **Decisión:** Se elimina `sw.js` y `app.js` da de baja cualquier registro anterior. Se mantiene el `manifest.webmanifest`.

### ADR-013 — Pruebas

- **Estado:** Aceptada.
- **Decisión:** Tabla de pruebas del apartado 9 en `estado-y-pendientes.md`, ejecutada también de forma automatizada con Chromium contra json-server real; pruebas unitarias de la lógica pura con Node sin dependencias (`npm test`): generador, intérprete, entrenamiento, nutrición y modo demostración frente a json-server.

### ADR-014 — Ampliación del modelo de ejercicios y del rango de repeticiones

- **Estado:** Aceptada (v4).
- **Fecha:** 2026-12-10.
- **Contexto:** Para generar rutinas equilibradas hace falta saber qué patrón de movimiento es cada ejercicio, qué zonas carga y su dificultad. Las rutinas profesionales usan rangos de repeticiones.
- **Decisión:** Los ejercicios añaden `pattern`, `difficulty` (1–3) y `stress` (lista de zonas); se editan en el formulario de ejercicio. Cada ejercicio de una rutina añade `repsMax` (máximo del rango). El peso sugerido usa **doble progresión**. Catálogo inicial ampliado a 91 ejercicios.
- **Consecuencias:** Ejercicios antiguos sin esos campos siguen funcionando (dificultad 2 por defecto, sin zonas); `repsMax` ausente equivale a `reps`.
- **Ampliación (v6, ADR-023):** 109 ejercicios con `zone` (parte del músculo), `unit` (repeticiones o segundos), `needs` (material extra, como una barra de dominadas), `starter` (versión para empezar) y `cue` (cómo se hace). Se revisan las zonas que carga cada uno: la subida a cajón también carga la rodilla; el press de hombro en máquina y las extensiones por encima de la cabeza, el hombro; el superman y los giros rusos, la zona lumbar. `completar.js` lo añade a las bases antiguas una sola vez.

### ADR-015 — Despliegue en un único servidor con json-server

- **Estado:** Sustituida en esta versión por la ADR-027.
- **Fecha:** 2026-12-10.
- **Contexto:** El alumno quiere desplegar la aplicación, por ahora en local. Necesita la web estática y la API.
- **Opciones:** (1) web en GitHub Pages y API en otro servicio, con la URL de la API fija en `environment.js`; (2) un único servicio web (Render, plan gratuito) donde json-server sirve también los archivos estáticos.
- **Decisión:** (2). `npm start` ejecuta `scripts/start.js`, que crea un json-server con los archivos estáticos de la carpeta y la API de `db.json` (puerto `PORT` o 3000; funciona igual en Windows). `json-server` pasa a `dependencies`. `environment.js` usa `location.origin` salvo en modo desarrollo (puerto 5500).
- **Consecuencias:** Un solo comando y una sola terminal en local; mismo origen (sin CORS). En un servidor no hay que cambiar nada. En el plan gratuito el servicio se duerme a los 15 min sin tráfico y el sistema de archivos es efímero: los datos vuelven a los del repositorio al reiniciarse. Todos los archivos del repositorio quedan públicos (no hay secretos).

### ADR-016 — Apartado de nutrición

- **Estado:** Aceptada por el alumno (pidió una función «del estilo de» las aplicaciones de recuento de calorías).
- **Fecha:** 2026-12-28.
- **Contexto:** El progreso en el gimnasio depende también de lo que se come. Hacía falta algo útil de verdad y que se pudiera explicar en clase.
- **Opciones:** (a) reconocer el plato por una foto, como hacen esas aplicaciones; (b) buscar el alimento en un catálogo, por nombre o código de barras, y apuntar los gramos; (c) solo una calculadora de calorías.
- **Decisión:** (b). Recursos nuevos en la API: `foods` (catálogo con CRUD), `meals` (diario), `weights` (peso corporal) y `nutritionGoal` (objetivo, un único objeto).
- **Motivos:** (a) necesita un servicio de pago con una clave secreta, y una clave en el código del navegador la puede ver cualquiera: haría falta un servidor propio. (b) se resuelve en el cliente y practica todo el módulo.
- **Consecuencias:** Cada apunte del diario guarda sus propias calorías y el nombre del alimento. Se repite información, pero así corregir o borrar un alimento no cambia los días pasados. La nutrición no se carga al arrancar: cada página pide lo suyo.
- **Impacto educativo:** Relación entre entidades, `PATCH`, recurso único con `PUT`, filtros por rango de fechas y cálculos puros con pruebas.

### ADR-017 — Reglas del objetivo de nutrición

- **Estado:** Aceptada.
- **Fecha:** 2026-12-28.
- **Contexto:** El objetivo de calorías tiene que salir de fórmulas conocidas y no ser peligroso.
- **Decisión** (`js/logica/nutricion.js`):
  1. **Gasto en reposo:** Mifflin-St Jeor (1990), obtenida con adultos de 19 a 78 años ([PubMed 2305711](https://pubmed.ncbi.nlm.nih.gov/2305711/)). Pide el sexo porque la fórmula solo tiene esas dos variantes.
  2. **Gasto total:** reposo × 1,2 / 1,375 / 1,55 / 1,725 según la actividad. Son los factores de uso habitual, no una medida exacta.
  3. **Objetivo:** ganar músculo +10 % (tope 400 kcal), fuerza +5 % (250), perder grasa −18 % (500), mantener 0.
  4. **Proteína:** 1,6–2,0 g por kg, dentro del rango 1,4–2,0 de la ISSN ([PubMed 28642676](https://pubmed.ncbi.nlm.nih.gov/28642676/)). Con IMC mayor de 30 se usa el peso que daría un IMC de 30.
  5. **Grasa:** 27–30 % de las calorías, dentro del 20–35 % de la EFSA. Los hidratos ocupan el resto.
  6. **Límites de seguridad:** solo de 18 a 80 años; nunca por debajo del gasto en reposo ni de 1500 kcal (hombre) o 1200 kcal (mujer); con IMC menor de 18,5 no se propone comer menos.
- **Consecuencias:** Es orientativo y la pantalla lo dice, con el aviso de consultar a un profesional en embarazo, enfermedad o problemas con la comida.
- **Impacto educativo:** Lógica de negocio documentada y probada (`tests/nutrition.test.js`).

### ADR-018 — De dónde salen los datos de los alimentos

- **Estado:** Aceptada. **Pendiente:** probar Open Food Facts en directo desde el navegador del alumno.
- **Fecha:** 2026-12-28.
- **Opciones:** inventar valores (descartado); USDA FoodData Central; Open Food Facts; APIs con clave (descartadas).
- **Decisión:**
  - **Catálogo inicial (223 alimentos):** valores del USDA (SR Legacy, dominio público) tomados del paquete *tempo-food-db* (CC BY 4.0, citado en el README). Están en `scripts/datos/alimentos.json`; cada uno lleva en `ref` el alimento del USDA del que sale. Los hidratos se guardan sin fibra, como en las etiquetas europeas. Los 16 platos preparados se calculan con sus ingredientes.
  - **Productos envasados:** Open Food Facts (`GET /search`, sin clave, licencia ODbL). Como lo rellenan usuarios, `normalizeProduct()` comprueba cada campo y la pantalla pide compararlo con la etiqueta.
- **Consecuencias:** Open Food Facts limita las búsquedas por minuto: solo se consulta al pulsar «Buscar» y se recuerdan los resultados. Si no responde, el catálogo propio y el alta a mano siguen funcionando. `tests/datos/openfoodfacts-yogur.json` es una respuesta real guardada para las pruebas.

### ADR-019 — json-server sin borrado en cascada y `db.json` fuera del repositorio

- **Estado:** Sustituida en esta versión por la ADR-028.
- **Fecha:** 2026-12-28.
- **Contexto:** Al borrar una rutina desaparecían también sus entrenamientos. json-server entiende que todo campo acabado en `Id` (`routineId`) apunta a otro recurso y borra en cascada lo que se queda sin él.
- **Opciones:** (1) cambiar el nombre del campo en todos los datos; (2) decirle a json-server que las claves ajenas llevan otro sufijo.
- **Decisión:** (2) `foreignKeySuffix: "_ref"` en `json-server.json`, que leen `npm start` y `npm run api`.
- **Además:** `db.json` contiene peso, comidas y entrenamientos de una persona, así que se añade a `.gitignore`. `scripts/ensure-db.js` lo crea al arrancar y completa los de versiones anteriores sin tocar lo que ya había.
- **Verificación:** prueba P58 y `tests/api-demo.test.js`.

### ADR-020 — Modo demostración para alojamientos sin servidor

- **Estado:** Sustituida en esta versión por la ADR-027: la prueba sin cuenta sigue guardando en el navegador.
- **Fecha:** 2026-12-28.
- **Contexto:** GitHub Pages es gratis y sencillo, pero solo sirve archivos: no puede ejecutar json-server.
- **Opciones:** (1) alojar json-server en otro servicio (ADR-015); (2) sustituirlo en el navegador solo para la demostración.
- **Decisión:** (2). Si la página está en `*.github.io`, `environment.js` pone `DEMO: true` y `app.js` carga `api-demo.js`, que atiende las peticiones con las mismas reglas que json-server. Las páginas y los servicios no cambian: `http.js` recibe un `Response` igual. La cabecera muestra la etiqueta «Demo».
- **Verificación:** `tests/api-demo.test.js` arranca un json-server real, hace 39 peticiones iguales a los dos y compara estado, datos y `X-Total-Count`.
- **Impacto educativo:** Enseña para qué sirve separar la comunicación HTTP del resto.

### ADR-021 — Cuerpo 3D como malla propia

- **Estado:** Implantada por la petición del alumno de subir el nivel de las escenas 3D. **Pendiente de que la confirme**, porque añade un archivo de datos generado.
- **Fecha:** 2026-12-28.
- **Contexto:** El cuerpo hecho con esferas sueltas parecía un maniquí con globos.
- **Decisión:** `scripts/build-cuerpo.js` describe el cuerpo con elipsoides y cápsulas, los funde y guarda la malla en `js/escenas3d/cuerpo-malla.js` (posiciones, triángulos y, por vértice, su músculo). `cuerpo.js` la carga y colorea los vértices según las series de cada músculo.
- **Consecuencias:** Un solo objeto en vez de unos cuarenta. `cuerpo-malla.js` ocupa unos 400 KB, no se edita a mano y se regenera con `npm run modelo`.
- **Alternativa:** la lista de músculos con sus series, que ya está debajo del dibujo.

### ADR-022 — Diseño visual de la v6

- **Estado:** Implantada por petición del alumno («llevar la app al siguiente nivel en diseño»).
- **Fecha:** 2026-12-28.
- **Contexto:** El diseño anterior (fondo negro azulado, tarjetas iguales con brillo, títulos en mayúsculas con una palabra en lima) se parecía a muchas otras apps y en el gimnasio costaba ver qué tocar.
- **Decisión:** partir de cosas del propio gimnasio.
  - **Suelo de caucho:** fondo gris oscuro con motas (`icons/suelo.svg`).
  - **Pizarra (`.board`):** una superficie clara por pantalla con lo que toca ahora. Acaba en la **bandeja (`.tray`)**, una barra negra de lado a lado con la acción principal.
  - **Rotulador lima (`<mark>`):** señala lo importante: lo que se ha entendido del texto o lo que cambia en el plan.
  - **Discos con los colores de competición:** la barra dibujada enseña qué discos poner.
  - **Una sola fuente variable (Archivo):** su ancho también dice algo; es ancha en títulos y kilos y estrecha en las listas.
  - Listas con líneas en vez de tarjetas, textos en minúscula normal y menú a la izquierda en escritorio.
- **Consecuencias:** Un archivo de fuente (103 KB) en lugar de dos familias. Los componentes leen los colores de variables, así que funcionan igual sobre el suelo oscuro y sobre la pizarra clara.
- **Verificación:** 19 pantallas sin avisos en el analizador de accesibilidad y sin desplazamiento horizontal a 320, 344, 360 y 390 px.

### ADR-023 — Generador de rutinas, versión 3

- **Estado:** Implantada por petición del alumno (rutinas mejores «en estructuración y en ejercicios»). Sustituye las reglas de ADR-011.
- **Fecha:** 2026-12-28.
- **Contexto:** La versión 2 daba planes correctos pero parecidos para todo el mundo: no miraba el historial, podía repetir la misma parte del músculo y no decía por qué elegía cada ejercicio.
- **Decisión** (`js/logica/generador.js`):
  1. **Reparto.** El que se pide o uno automático: 2 días, cuerpo completo; 3, torso · pierna · cuerpo completo (principiante: cuerpo completo); 4, torso y pierna dos veces; 5, torso y pierna más empuje, tirón y pierna; 6, empuje, tirón y pierna dos veces. También «por músculos» o hecho a mano («lunes pecho y tríceps…»). Se pueden dejar músculos fuera y pedir cuántos días sale cada uno.
  2. **Huecos.** Cada sesión es una lista ordenada de patrones de movimiento, zonas concretas (femoral, hombro lateral…) y abdomen.
  3. **Puntos.** En cada hueco entra el ejercicio que menos puntos suma: resta lo que ya haces y te funciona, lo que has pedido y el material que prefieres; suma repetir zona, repetir movimiento o estar estancado en él.
  4. **Tiempo.** 7 min de calentamiento y, por ejercicio, 1 min más sus series por (30–35 s + descanso). Se añaden ejercicios mientras quepan. En sesiones de hasta 45 o 60 min los descansos son más cortos.
  5. **Series por semana.** De 8 a 12 (principiante), de 10 a 16 (intermedio) o de 12 a 20 (avanzado) para un músculo grande, y menos para los pequeños. Media serie más por el trabajo indirecto (tríceps en los presses, bíceps en los remos). La mitad en lo que se quiere menos.
  6. **Repeticiones y descanso** según el objetivo:

     | Objetivo | Primer básico | Otros básicos | Aislamiento | Cardio |
     |---|---|---|---|---|
     | Ganar músculo | 6–8, 150 s | 8–12, 120 s | 12–15, 75 s | — |
     | Ganar fuerza | 3–5, 180 s | 5–8, 150 s | 8–12, 90 s | — |
     | Perder grasa | 6–10, 120 s | 10–12, 90 s | 12–20, 45 s | 15 min |
     | Mantenerse | 8–10, 120 s | 8–12, 90 s | 10–15, 60 s | 10 min |

  7. **Lo que se quiere mejorar.** «Más espalda» hace tres cosas: abre alguna sesión con ella, le pone un ejercicio más y le sube al menos 3 series sobre las que tendría sin pedirlo. Si no caben, el sitio sale de los demás músculos, procurando que ninguno baje de la mitad de su mínimo ni desaparezca de la semana (con 45 min no siempre se puede). Para empujar más no se tira menos. Pedirlo otra vez la sube otra vez, hasta el máximo de su nivel, y entonces se dice.
  8. **Zonas a cuidar.** Quedan fuera los ejercicios que cargan la rodilla, el hombro o la zona lumbar. Con la rodilla molesta, el día de pierna se hace con la cadera (peso muerto rumano, hip thrust) y no con una versión más fácil de la sentadilla.
  9. **Lo que se pide a mano manda.** Los días de un músculo («abdominales todos los días») se cumplen aunque haya que quitarle sitio a otro; los descansos y las series («descansos de 1 minuto», «4x8 en los básicos») sustituyen a los del objetivo, y el resto del plan se ajusta para caber. Con media hora no caben descansos de 3 minutos: se acortan y se dice.
  10. **Motivo.** Cada ejercicio lleva una frase con su porqué: tu última marca, lo que has pedido, la zona que cuidas o su papel en la sesión.
  11. **Revisión** (`js/logica/revision.js`). Comprueba límites, tiempo, series, lo que se ha reforzado y a costa de qué, frecuencia, equilibrio entre empujar y tirar y descanso entre sesiones, y propone un arreglo para lo que no cumple.
- **Fuentes:**
  - La guía del American College of Sports Medicine de 2026 recomienda unas 10 series semanales por músculo para ganar tamaño y trabajar cada músculo grande al menos dos veces por semana ([resumen](https://acsm.org/resistance-training-guidelines-update-2026/)).
  - Lo que se hace al principio de la sesión es lo que más fuerza gana; en el tamaño, el orden no influye ([Nunes y otros, 2021](https://pubmed.ncbi.nlm.nih.gov/32077380/)). Por eso, además de ir primero, lo que se quiere mejorar suma series.
  - En adultos jóvenes, un tercio del volumen bastó para conservar el músculo ganado; en mayores, no del todo ([Bickel y otros, 2011](https://pubmed.ncbi.nlm.nih.gov/21131862/)). De ahí que los demás músculos puedan bajar, pero solo hasta la mitad.
  - Los rangos por nivel, qué zona carga cada ejercicio y el resto de reglas son criterio propio, orientativo.
- **Verificación:** 40 pruebas unitarias; 12.600 planes (todas las combinaciones de objetivo, nivel, material, reparto, días, tiempo y superseries) sin ninguno que se pase de tiempo, repita ejercicio o se quede sin motivo; y 8.640 comparaciones del mismo plan con y sin «más» de un músculo: sus series suben en el 99 %. En el resto (casi todas, sesiones de 45 min) no caben y el plan lo dice. Los días pedidos de un músculo se cumplen en 3.978 de 4.050 planes; los demás son hombro tres veces con sesiones de 30 min, y también se dice.
- **Límite conocido:** con 30 o 45 min no caben las series recomendadas de todos los músculos. El plan lo dice.

### ADR-024 — Quién diseña el plan: un motor que se puede cambiar

- **Estado:** Implantada.
- **Fecha:** 2026-12-28.
- **Contexto:** El alumno quería que la rutina la hiciera una IA. Un modelo de IA necesita un servicio con clave secreta, y una clave en el código del navegador la puede ver cualquiera (lo prohíbe también `AGENTS.md`).
- **Opciones:** (a) llamar a una API de IA desde el navegador; (b) añadir un servidor propio que guarde la clave; (c) reglas propias que entiendan texto, detrás de una interfaz que permita cambiarlas.
- **Decisión:** (c). La página solo conoce `servicios/motor.js` (`create`, `change`, `moveDay`), que contesta con eventos («día», «ejercicio») para enseñar cómo se arma la semana. **En esta entrega el motor son las reglas y no hay IA.** La interfaz dice «Con reglas y tu historial», para no dar a entender otra cosa.
- **Consecuencias:** Añadir otro motor es sustituir un archivo. El alumno tiene, fuera de esta entrega, una copia personal alojada en Claude donde ese archivo pregunta a Claude (ver `uso-ia.md`).
- **Impacto educativo:** separar la interfaz de quien hace el trabajo; eventos y `AbortController` para poder parar.

### ADR-025 — Entender lo que se escribe con expresiones regulares

- **Estado:** Implantada.
- **Fecha:** 2026-12-28.
- **Contexto:** Rellenar doce campos cansa. Es más natural escribir «4 días, una hora, más pecho, me molesta la rodilla».
- **Decisión:** `js/logica/interprete.js` lee el texto por temas (salud, días, reparto, ejercicios, tiempo…) y lo convierte en los campos de la ficha. Las palabras están aparte, en `vocabulario.js`. Lo que entiende se subraya mientras se escribe y la ficha sigue siendo un formulario normal, que manda si se toca.
- **Reglas:**
  - Se lee de lo más concreto a lo más general, y lo ya leído se tapa para que nadie lo vuelva a leer: «me duele la espalda» no puede acabar en «más espalda».
  - Un dolor quita el ejercicio que lo provoca y nunca refuerza esa zona. Pero solo manda en su frase: en «más espalda y me molesta la rodilla» se refuerza una y se cuida la otra.
  - Cada ejercicio obedece a la última orden que lleva delante: «cambia la prensa por sentadilla búlgara y añade dominadas».
  - «El remo», a secas, es uno: el primero que haya en el plan. «Los remos» son todos los del plan y «sin remos», ninguno nunca.
  - Si solo dice parte de la semana, se completa: con 4 días, «un día solo de brazos» deja pierna, pecho con hombro y espalda para los otros tres (`restOfWeek`).
  - Lo que se cambia por palabras toca solo eso. «Cambia el press por una máquina» habla de ese press; «mejor máquinas», del plan entero. Lo que el plan ya cumple no lo rehace, y las preguntas se contestan sin cambiar nada.
  - Lo que no gusta («las máquinas no», «me aburre el cardio») o no se puede («la prensa siempre está ocupada», «mi gym no tiene poleas») se quita. Ante un dolor de pecho, un embarazo o una enfermedad, manda al médico.
  - Lo que no puede ser se dice («Prensa de piernas se hace con máquina y entrenas sin material»). Lo que no se entiende no se marca.
- **Consecuencias:** No entiende cualquier frase, solo las previstas. Es el archivo de lógica más largo; por eso cada regla lleva su ejemplo y las pruebas son tablas de frases.
- **Verificación:** 71 pruebas con 295 frases y otras 3.019 que salen de cruzar 28 peticiones de dos en dos: tienen que entenderse igual juntas que por separado. Ese cruce encontró los fallos que las frases sueltas no enseñaban, y leer las respuestas a unas 170 frases escritas como las diría una persona encontró los que el cruce no enseñaba. Además, más de 100.000 textos con varias peticiones encadenadas al azar, con su plan, sin errores. Tarda menos de 2 ms por tecla con un texto normal.

### ADR-026 — El plan es un bloque de 4 semanas guardado en la API

- **Estado:** Implantada.
- **Fecha:** 2026-12-28.
- **Contexto:** Guardar solo las rutinas perdía el plan: en qué semana vas, por qué es así y qué pediste.
- **Decisión:** recurso nuevo `programs`. Guarda nombre, motivo, fecha de inicio, sus rutinas y lo que se pidió (sin peso ni altura). `logica/programa.js` calcula la semana y ajusta la sesión: 3 repeticiones en reserva, 2, 1 con una serie más en el primer ejercicio, y descarga con la mitad de series.
- **Consecuencias:** Hoy y Entrenar saben qué toca. Se puede pedir un cambio al plan en marcha y sus rutinas conservan el identificador, así que el historial no se rompe. Las rutinas hechas a mano no se borran al cambiar de plan.
- **Verificación:** pruebas P23, P24 y P60.

### ADR-027 — Cuentas y datos en Supabase

- **Estado:** Aceptada por el alumno.
- **Fecha:** 2026-12-29.
- **Contexto:** La app la va a usar gente. Hacen falta cuentas de verdad y que funcione sin un ordenador encendido.
- **Opciones:** (1) servidor propio en PHP y MySQL, que hay que alojar, mantener y proteger; (2) Firebase, que ya envía los correos, con Firestore; (3) Supabase, con PostgreSQL.
- **Decisión:** (3).
- **Motivos:** Las contraseñas las guarda un servicio que se dedica a eso. Los permisos se escriben en SQL y se pueden probar en el ordenador con la misma base de datos. No hay que programar ni alojar un servidor.
- **Consecuencias:** Hay que conectar un correo propio, porque el que trae solo sirve para pruebas. El plan gratuito tiene límites (`poner-en-internet.md`). Todo lo que depende de Supabase está en `cuenta.js` y `almacen-nube.js`.

### ADR-028 — Una fila por cosa apuntada, con el objeto en JSON

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Opciones:** (1) una tabla por entidad, con sus columnas; (2) un único documento por persona; (3) una tabla para todo, con una fila por registro.
- **Decisión:** (3), tabla `records`.
- **Motivos:** Los objetos son los mismos que ya usaba la app, así que no hay que traducir nada ni cambiar la base de datos cada vez que se añade un campo. Y hay una sola tabla que proteger. Con (2), dos dispositivos se pisarían los cambios.
- **Consecuencias:** La base de datos no comprueba los campos por dentro (lo hacen los formularios), solo el tamaño y el tipo de lista. Si algún día hay que sacar estadísticas de todos los usuarios, convendrá pasar a tablas con columnas.

### ADR-029 — Los datos se cargan enteros y se consultan en el navegador

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Decisión:** al entrar se piden todas las filas de la persona y `api-local.js` contesta con ellas en memoria. Cada cambio se guarda en el momento.
- **Motivos:** Lo de una persona cabe de sobra (años de uso son unos miles de filas), los listados van al instante y las páginas no han cambiado respecto a la versión de clase.
- **Consecuencias:** Lo que se cambie en otro dispositivo no aparece hasta recargar o volver a la app después de diez minutos. Sin conexión no se puede abrir.

### ADR-030 — Los enlaces de los correos piden pulsar un botón

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Contexto:** Los enlaces solo valen una vez y algunos programas de correo los abren antes para revisarlos. Además, el enlace que trae Supabase deja la sesión en el historial del navegador.
- **Decisión:** los correos de `supabase/correos` llevan un código que la app cambia por la sesión cuando la persona pulsa el botón. El código se quita de la dirección al leerlo. También se aceptan los correos de serie, por si no se cambian los textos.
- **Motivos:** Funciona aunque el correo se abra en otro dispositivo, que es lo normal.

### ADR-031 — Probar sin cuenta

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Decisión:** se puede usar la app sin dar el correo, con los datos de una persona inventada, guardando en el navegador. Al crear una cuenta se ofrece pasar lo que se haya creado, sin los datos inventados.
- **Consecuencias:** Solo se ofrece si la cuenta está vacía, para no mezclar ni repetir identificadores.

### ADR-032 — Permiso para guardar datos de salud

- **Estado:** Implantada como borrador. **Pendiente de que la revise alguien que sepa de protección de datos.**
- **Fecha:** 2026-12-29.
- **Contexto:** El peso, las molestias y las comidas hablan de la salud de una persona.
- **Decisión:** casilla sin marcar en el registro, con la fecha y la versión del texto guardadas en la cuenta; edad mínima de 16 años; copia de todos los datos y borrado de la cuenta desde Ajustes; sin analítica ni cookies de seguimiento.

### ADR-033 — Publicar desde la rama main

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Opciones:** (1) publicar con GitHub Actions, que pasa las pruebas y no publica si fallan; (2) que GitHub Pages sirva la rama `main` tal cual.
- **Decisión:** (2). Se activa con un ajuste del repositorio y no hace falta mantener una automatización.
- **Consecuencias:** `.nojekyll` es obligatorio, porque sin él GitHub no sirve `vendor/`. Se sirve todo el repositorio, también `doc/` y `tests/`: no puede haber nada privado. Si una prueba falla, se publica igual: hay que pasar `npm test` y `npm run revisar` antes de unir un cambio a `main`.

### ADR-034 — Registro sin activar la cuenta mientras no haya correo propio

- **Estado:** Provisional, hasta conectar un correo (paso 4 de `poner-en-internet.md`).
- **Fecha:** 2026-12-29.
- **Contexto:** El correo que trae Supabase solo escribe a los miembros del proyecto. Con la activación encendida, nadie más podía registrarse.
- **Opciones:** (1) esperar a tener correo propio; (2) apagar **Confirm email** y crear la cuenta ya activada.
- **Decisión:** (2), para que la prueben conocidos.
- **Consecuencias:** Alguien puede registrarse con un correo que no es suyo, y quien olvida la contraseña no puede recuperarla: el registro lo avisa. Lo que ve cada persona no cambia, porque las reglas de la base de datos son las mismas. Hay que volver a encenderlo antes de abrirla al público.

### ADR-035 — Rangos por músculo

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Contexto:** El alumno pide rangos como los de la app Symmetry. Se toma la idea (un rango por ejercicio, por músculo y global, ajustado al peso y al sexo); los nombres, las insignias, los números y el diseño son propios.
- **Opciones:** (1) sumar kilos levantados, que premia ir mucho y no ser fuerte; (2) comparar con el resto de usuarios, que todavía no hay y harían cambiar tu rango sin que tú hicieras nada; (3) comparar tu mejor marca con una de referencia.
- **Decisión:** (3), con estas reglas (`js/logica/rangos.js` y `js/dominio/marcas.js`):
  - **Ejercicio:** tu mejor serie, pasada a una repetición con la fórmula de Epley (más de 15 repeticiones cuentan como 15), entre la referencia. En los ejercicios sin peso se comparan repeticiones o segundos.
  - **Referencia:** la de un hombre de 75 kg. Para una mujer se multiplica por un número según el músculo, y para otro peso, por (peso ÷ peso de referencia) elevado a 2/3.
  - **Puntos:** de 0 a 700. Cada rango son 100 y cada división, la tercera parte.
  - **Músculo:** la media de los dos mejores ejercicios; con uno solo, el 85 %. **Global:** la media de los ocho músculos, y los que no se han medido cuentan cero.
- **Motivos:** El exponente 2/3 está porque la fuerza no crece tanto como el peso: dividir sin más daría ventaja a quien pesa poco. Siempre cuenta la mejor marca, porque un rango que baja al descansar anima a no descansar. Los músculos sin medir cuentan cero para que compense entrenarlo todo.
- **De dónde salen los números:**

  | Qué | Dato | Fuente |
  |---|---|---|
  | Oro, Platino y Diamante en press banca | 1RM entre peso corporal, 20–29 años. Hombres: mediana 1,06, 25 % mejor 1,26, 5 % mejor 1,63. Mujeres: 0,65, 0,77 y 1,01. Los cortes son 1, 1,25 y 1,6 (por 0,65 en mujeres) | Tablas del Cooper Institute, leídas en [fitnessnorms](https://fitnessnorms.pages.dev/strength/cooper-bench-press/male/age-20-29) y [getfitcraft](https://getfitcraft.com/blog/average-bench-press), que las copian |
  | Iridio | 10 % mejor de quienes compiten en powerlifting, 18–35 años. Banca 1,95 y 1,35 (hombres y mujeres), sentadilla 2,83 y 2,26, peso muerto 3,25 y 2,66. Con los cortes elegidos queda un poco por debajo | [van den Hoek y otros, 2024](https://pubmed.ncbi.nlm.nih.gov/39060209/) |
  | Plancha | Media de 124 s en hombres y 83 s en mujeres. La referencia es 110 y 82 | [Strand y otros, 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4096102) |
  | Todo lo demás | **Estimación propia**, a partir de la relación habitual entre ejercicios | — |

- **Consecuencias:** Son orientativos, y la app lo dice. Cambiar una referencia cambia los rangos de todo el mundo. Un ejercicio nuevo del catálogo necesita su marca en `marcas.js`: lo comprueba `tests/rangos.test.js`. Los que crea cada persona no dan rango. Los kilos de una máquina no son iguales en todos los gimnasios.

### ADR-036 — Clasificación entre usuarios

- **Estado:** Implantada.
- **Fecha:** 2026-12-29.
- **Contexto:** El alumno pide una tabla con los rangos de todos. Hasta ahora nadie podía ver nada de otra persona.
- **Opciones:** (1) dejar que se lean los entrenamientos y el peso de todos y calcularla con ellos; (2) una tabla aparte con lo mínimo que hay que enseñar.
- **Decisión:** (2). `ranking` guarda un apodo y los puntos. Solo sale quien se apunta, y lo que verán los demás está escrito encima del botón. Ni siquiera esa tabla se puede leer: la función `leaderboard()` da el puesto, el apodo y los puntos de los 100 primeros y de quien pregunta, sin decir a qué cuenta pertenecen.
- **Motivos:** Lo que no se guarda no se puede escapar. Un apodo no admite arroba, para que nadie ponga su correo sin querer. Quien prueba la app sin cuenta no ve la clasificación, en vez de ver una con gente inventada.
- **Consecuencias:** Los puntos los calcula el navegador de cada uno, y no hay forma de comprobar lo que alguien dice que levanta: sirve para picarse, no para dar premios. No hay botón para denunciar un apodo: se borra a mano (`poner-en-internet.md`). `leaderboard()` se ejecuta con permisos de su dueño y Supabase lo señala en sus avisos: es a propósito, y por eso solo devuelve esas columnas. El aviso de privacidad se cambió el mismo día que se había publicado, así que los dos textos llevan la misma fecha; entonces solo existía la cuenta del alumno.

---

## Pendiente

- Revisión legal del aviso de privacidad y del registro (ADR-032).
- Registro, correos y borrado de una cuenta en la web publicada, con dos personas y móviles reales. En la web ya se ha comprobado que arranca, que la prueba sin cuenta funciona y que habla con Supabase; lo demás, solo con `scripts/nube-local.js` y Chromium.
- Open Food Facts y wger en directo desde el navegador.
- Un CAPTCHA en el registro, si aparecen cuentas falsas (Supabase lo admite).
