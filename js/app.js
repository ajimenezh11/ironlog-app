/**
 * app.js — punto de arranque de la aplicación (módulo ES).
 *
 * Se carga desde index.html con <script type="module" src="js/app.js">.
 * Importa las páginas y hace de enrutador: según el hash de la URL busca la
 * página que toca y llama a su función inicializar(contenedor, parámetros).
 * También decide quién puede ver cada página y carga los datos de quien ha entrado.
 *
 *   #/bienvenida                      Qué es IronLog y cómo empezar
 *   #/registro                        Crear una cuenta
 *   #/entrar                          Iniciar sesión
 *   #/recuperar                       He olvidado la contraseña
 *   #/confirmar                       Se ha llegado con el enlace de un correo
 *   #/nueva-clave                     Cambiar la contraseña
 *   #/privacidad                      Qué datos se guardan y para qué
 *
 *   #/                                Hoy (inicio)
 *   #/rutinas                         Listado de rutinas (tabla, filtro, paginación)
 *   #/rutinas/nueva                   Alta de rutina
 *   #/rutina/:id                      Edición de rutina y sus ejercicios
 *   #/entrenar/:id                    Entrenamiento en curso
 *   #/generador                       Crear un plan (generador)
 *   #/generador/hoy                   Crear una sesión suelta para hoy
 *   #/generador/plan                  Pedir cambios en el plan que está en marcha
 *   #/generador/cambiar/:id           Lo mismo, pidiendo ya que cambie ese ejercicio
 *   #/ejercicios                      Listado de ejercicios (tabla, filtros, paginación)
 *   #/ejercicios/nuevo                Alta de ejercicio
 *   #/ejercicios/:id                  Edición de ejercicio
 *   #/nutricion                       Diario de comidas de hoy
 *   #/nutricion/dia/:fecha            Diario de otro día (AAAA-MM-DD)
 *   #/nutricion/anadir/:fecha/:comida Añadir un alimento al diario
 *   #/nutricion/objetivo              Objetivo de calorías y macros
 *   #/alimentos                       Listado de alimentos (tabla, filtros, paginación)
 *   #/alimentos/nuevo                 Alta de alimento
 *   #/alimentos/:id                   Edición de alimento
 *   #/progreso                        Progreso en el gimnasio
 *   #/progreso/rangos                 Rango de cada músculo y el global
 *   #/progreso/clasificacion          Tu puesto entre quienes han querido salir
 *   #/progreso/cuerpo                 Peso corporal y calorías
 *   #/progreso/historial              Entrenamientos guardados
 *   #/ajustes                         Ajustes
 */
import { access } from './componentes/acceso.js';
import { modal } from './componentes/modal.js';
import { timer } from './componentes/temporizador.js';
import { toast } from './componentes/toast.js';
import { listText } from './logica/generador.js';
import { browserStorage } from './servicios/almacen-navegador.js';
import { cloudStorage } from './servicios/almacen-nube.js';
import { startApi } from './servicios/api-local.js';
import { account } from './servicios/cuenta.js';
import { store } from './servicios/datos.js';
import { ui } from './utilidades/ui.js';
import * as bienvenida from './paginas/bienvenida.js';
import * as registro from './paginas/registro.js';
import * as entrar from './paginas/entrar.js';
import * as recuperar from './paginas/recuperar.js';
import * as confirmar from './paginas/confirmar.js';
import * as nuevaClave from './paginas/nueva-clave.js';
import * as privacidad from './paginas/privacidad.js';
import * as inicio from './paginas/inicio.js';
import * as rutinas from './paginas/rutinas.js';
import * as rutinaEditar from './paginas/rutina-editar.js';
import * as entrenar from './paginas/entrenar.js';
import * as generador from './paginas/generador.js';
import * as ejercicios from './paginas/ejercicios.js';
import * as ejercicioEditar from './paginas/ejercicio-editar.js';
import * as nutricion from './paginas/nutricion.js';
import * as nutricionAnadir from './paginas/nutricion-anadir.js';
import * as nutricionObjetivo from './paginas/nutricion-objetivo.js';
import * as alimentos from './paginas/alimentos.js';
import * as alimentoEditar from './paginas/alimento-editar.js';
import * as progreso from './paginas/progreso.js';
import * as rangos from './paginas/rangos.js';
import * as clasificacion from './paginas/clasificacion.js';
import * as progresoCuerpo from './paginas/progreso-cuerpo.js';
import * as historial from './paginas/historial.js';
import * as ajustes from './paginas/ajustes.js';

/**
 * Tabla de rutas: expresión regular → página. Lo que va entre paréntesis en la
 * expresión se pasa a la página con el nombre que indica `keys`.
 * Cada página exporta inicializar(contenedor, params) → función de limpieza, nav y titulo
 * (y, opcional, narrow).
 * for: quién la puede ver. Si no se dice, quien tiene cuenta y quien está probando la app.
 * bare: no necesita los datos de nadie, así que no se cargan.
 */
const routes = [
  { re: /^#\/bienvenida$/, page: bienvenida, for: 'nadie' },
  { re: /^#\/registro$/, page: registro, for: 'sin-cuenta' },
  { re: /^#\/entrar$/, page: entrar, for: 'sin-cuenta' },
  { re: /^#\/recuperar$/, page: recuperar, for: 'sin-cuenta' },
  { re: /^#\/confirmar$/, page: confirmar, for: 'todos', bare: true },
  { re: /^#\/nueva-clave$/, page: nuevaClave, for: 'con-cuenta' },
  { re: /^#\/privacidad$/, page: privacidad, for: 'todos' },
  { re: /^#?\/?$/, page: inicio },
  { re: /^#\/rutinas$/, page: rutinas },
  { re: /^#\/rutinas\/nueva$/, page: rutinaEditar, fixed: { id: null } },
  { re: /^#\/rutina\/([\w-]+)$/, page: rutinaEditar, keys: ['id'] },
  { re: /^#\/entrenar\/([\w-]+)$/, page: entrenar, keys: ['id'] },
  { re: /^#\/generador$/, page: generador, fixed: { mode: 'semana' } },
  { re: /^#\/generador\/(hoy|plan)$/, page: generador, keys: ['mode'] },
  { re: /^#\/generador\/cambiar\/([\w-]+)$/, page: generador, keys: ['swap'], fixed: { mode: 'plan' } },
  { re: /^#\/ejercicios$/, page: ejercicios },
  { re: /^#\/ejercicios\/nuevo$/, page: ejercicioEditar, fixed: { id: null } },
  { re: /^#\/ejercicios\/([\w-]+)$/, page: ejercicioEditar, keys: ['id'] },
  { re: /^#\/nutricion$/, page: nutricion, fixed: { date: null } },
  { re: /^#\/nutricion\/dia\/([\d-]+)$/, page: nutricion, keys: ['date'] },
  { re: /^#\/nutricion\/anadir\/([\d-]+)\/(\w+)$/, page: nutricionAnadir, keys: ['date', 'meal'] },
  { re: /^#\/nutricion\/objetivo$/, page: nutricionObjetivo },
  { re: /^#\/alimentos$/, page: alimentos },
  { re: /^#\/alimentos\/nuevo$/, page: alimentoEditar, fixed: { id: null } },
  { re: /^#\/alimentos\/([\w-]+)$/, page: alimentoEditar, keys: ['id'] },
  { re: /^#\/progreso$/, page: progreso },
  { re: /^#\/progreso\/rangos$/, page: rangos },
  { re: /^#\/progreso\/clasificacion$/, page: clasificacion },
  { re: /^#\/progreso\/cuerpo$/, page: progresoCuerpo },
  { re: /^#\/progreso\/historial$/, page: historial },
  { re: /^#\/ajustes$/, page: ajustes }
];

const REFRESH_MS = 10 * 60000; // si vuelves después de este rato, se piden otra vez los datos

let cleanup = null;      // lo que hay que apagar al salir de la página actual
let currentHash = null;  // dirección de la página que se está viendo
let wanted = null;       // página que se quería ver y pedía entrar antes
let loadedFor = null;    // de quién son los datos que hay en memoria (account.who)
let loading = null;      // carga en marcha

function freshView() {
  const viewEl = document.getElementById('view');
  // Clonar el contenedor elimina cualquier listener que haya dejado la vista anterior
  const fresh = viewEl.cloneNode(false);
  viewEl.replaceWith(fresh);
  return fresh;
}

/** A dónde hay que ir si quien usa la app no puede ver una página; null si puede. */
function redirect(route) {
  const inside = account.user ? wanted || '#/' : '#/';
  if (route.for === 'todos') return null;
  if (route.for === 'nadie') return account.who ? inside : null;
  if (route.for === 'sin-cuenta') return account.user ? inside : null;
  if (route.for === 'con-cuenta') return account.user ? null : '#/entrar';
  return account.who ? null : '#/bienvenida';
}

/** Cuenta recién estrenada en un navegador donde se ha probado la app: se ofrece pasar lo que se creó. */
async function offerTrial(storage) {
  const items = await browserStorage.created();
  const count = (list, one, many) => { const n = items.filter(x => x.list === list).length; return n ? n + ' ' + (n === 1 ? one : many) : ''; };
  const found = [count('programs', 'plan', 'planes'), count('routines', 'rutina', 'rutinas'), count('sessions', 'entrenamiento', 'entrenamientos'),
    count('meals', 'comida', 'comidas'), count('weights', 'pesada', 'pesadas'), count('exercises', 'ejercicio', 'ejercicios'), count('foods', 'alimento', 'alimentos'),
    items.some(x => x.list === 'nutritionGoal') ? 'tu objetivo de calorías' : ''].filter(Boolean);
  if (found.length) {
    hideSplash();
    const yes = await modal.confirm('¿Te llevas lo de la prueba?', 'En este navegador hay cosas tuyas de cuando probaste IronLog sin cuenta: ' + listText(found) + '.', 'Pasarlo a mi cuenta', false, 'Empezar de cero');
    if (yes) {
      await storage.saveAll(items);
      await startApi(storage);
    }
  }
  browserStorage.clear();
}

/** Carga los datos de quien está usando la app: los de su cuenta o los de la prueba. */
async function loadData() {
  const { who } = account;
  const storage = account.user ? cloudStorage(account) : browserStorage;
  await startApi(storage);
  if (storage.empty) await offerTrial(storage);
  store.claimDevice(who);
  await store.load();
  loadedFor = who;
}

async function router() {
  const hash = location.hash || '#/';
  let match = null;
  const route = routes.find(r => { match = hash.match(r.re); return match; });
  if (!route) { location.replace('#/'); return; } // dirección desconocida: al inicio, sin dejar rastro en el historial
  const other = redirect(route);
  if (other) {
    // Solo si se ha llegado a la app con ese enlace: al volver atrás después de salir, la página sería de otra persona
    if (!account.who && !route.for && currentHash === null) wanted = hash;
    location.replace(other);
    return;
  }
  if (account.who && loadedFor !== account.who && !route.bare) {
    try {
      loading = loading || loadData().finally(() => { loading = null; });
      await loading;
    } catch (err) {
      showLoadError(err);
      return;
    }
    if ((location.hash || '#/') !== hash) return; // mientras cargaba se ha pedido otra página
  }
  if (account.user) wanted = null;
  document.body.classList.toggle('outside', !account.who || !!route.bare);
  document.getElementById('trial-tag').hidden = !account.trial || !account.ready;

  modal.closeAll();
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  ui.setLeaveGuard(null);
  const firstPage = currentHash === null;
  currentHash = hash;
  const view = freshView();

  const params = Object.assign({}, route.fixed);
  (route.keys || []).forEach((k, i) => { params[k] = decodeURIComponent(match[i + 1]); });

  const page = route.page;
  ui.setActiveNav(page.nav);
  document.title = page.titulo + ' · IronLog';
  view.classList.toggle('narrow', !!page.narrow); // las páginas de lectura van más estrechas en escritorio
  view.classList.remove('enter');
  void view.offsetWidth; // reinicia la animación de entrada
  view.classList.add('enter');
  try {
    cleanup = page.inicializar(view, params) || null;
  } catch (err) {
    console.error(err);
    view.innerHTML = '<div class="card empty"><p>Algo ha fallado al mostrar esta pantalla.</p><a class="btn primary sm" href="#/">Volver al inicio</a></div>';
  }
  // Al cambiar de página el foco pasa al contenido, para que el teclado y los lectores de pantalla
  // sigan desde ahí. En la primera no: el foco empieza arriba, en «Saltar al contenido».
  if (!firstPage && !view.contains(document.activeElement)) view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

/**
 * Cambio de dirección. Si la página tiene cambios sin guardar (ui.setLeaveGuard),
 * se vuelve a la dirección anterior y se pregunta antes de salir.
 */
async function onHashChange() {
  const target = location.hash || '#/';
  if (target === currentHash) return;
  if (account.isLink(target)) { location.reload(); return; } // enlace de un correo pegado en una pestaña ya abierta
  const guard = ui.getLeaveGuard();
  if (guard) {
    history.replaceState(null, '', currentHash);
    if (!(await guard())) return;
    history.replaceState(null, '', target);
  }
  router();
}

/** Pantalla de error cuando no se pueden cargar los datos. */
function showLoadError(err) {
  console.error(err);
  hideSplash();
  const { esc, icon } = ui;
  const view = freshView();
  ui.setTopbar('');
  document.title = 'Sin conexión · IronLog';
  view.innerHTML = `
    <section class="api-down" role="alert">
      <div class="api-down-ico">${icon('enchufe')}</div>
      <h1 class="h-sm">No se han podido cargar tus datos</h1>
      <p class="muted">${esc(err.message)}.</p>
      <button class="btn primary" id="retry">Reintentar</button>
    </section>`;
  view.querySelector('#retry').addEventListener('click', start);
}

function hideSplash() {
  const splash = document.getElementById('splash');
  if (splash && !splash.classList.contains('out')) {
    splash.classList.add('out');
    setTimeout(() => splash.remove(), 600);
  }
}

/** Ha entrado o ha salido alguien (aquí o en otra pestaña). */
function onAccountChange() {
  if (!loadedFor) { router(); return; }
  // En memoria hay datos de otra persona: se recarga la página para no dejar rastro de ellos
  if (account.leaving) store.claimDevice(null);
  else if (!account.who) toast.later('Se ha cerrado la sesión. Vuelve a entrar para seguir', 'error'); // el entreno a medias se guarda por si vuelve
  ui.setLeaveGuard(null);
  history.replaceState(null, '', location.pathname + location.search + '#/');
  location.reload();
}

/** Al volver a la app después de un rato se piden los datos otra vez, por si se han cambiado en otro dispositivo. */
let hiddenAt = 0;
async function onVisible() {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const busy = ui.getLeaveGuard() || modal.isOpen() || /^#\/(entrenar|generador)/.test(location.hash);
  if (!account.user || !loadedFor || busy || Date.now() - hiddenAt < REFRESH_MS) return;
  try { await loadData(); } catch (err) { return; } // sin conexión se sigue con lo que hay
  router();
}

function askToEnter(notice) {
  if (account.user) return;
  access.notice = notice;
  history.replaceState(null, '', '#/entrar');
}

/** Qué hacer con lo que devuelve account.start(). */
const START_NOTICES = {
  confirmar: () => history.replaceState(null, '', '#/confirmar'),
  activada: () => toast.show('Cuenta activada: ' + account.user.email, 'ok'),
  clave: () => history.replaceState(null, '', '#/nueva-clave'),
  caducado: () => askToEnter('Ese enlace ya no vale: se ha usado o ha caducado. Si era para activar la cuenta, prueba a entrar. Si era para cambiar la contraseña, pide otro.'),
  sesion: () => askToEnter('Tu sesión ha caducado. Vuelve a entrar.')
};

let started = false;
async function start() {
  let notice = null;
  try {
    notice = await account.start();
  } catch (err) {
    showLoadError(err);
    return;
  }
  if (!started) {
    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('visibilitychange', onVisible);
    account.onChange(onAccountChange);
    started = true;
  }
  if (notice) START_NOTICES[notice]();
  toast.pending();
  await router();
  setTimeout(hideSplash, 500);
}

document.addEventListener('DOMContentLoaded', () => {
  // «Saltar al contenido»: mueve el foco sin cambiar el hash, que es la dirección de la página
  document.getElementById('skip').addEventListener('click', e => {
    e.preventDefault();
    document.getElementById('view').focus();
  });
  // Al cerrar o recargar la pestaña con cambios sin guardar, avisa el propio navegador
  window.addEventListener('beforeunload', e => { if (ui.getLeaveGuard()) e.preventDefault(); });
  timer.init();
  start();
});
