/**
 * componentes/temporizador.js
 * Temporizador de descanso. Mientras entrenas se ve dentro de la pizarra (timer.watch); si sales a
 * otra pantalla, sigue contando en una barra pequeña abajo.
 *
 * Detalle importante: los navegadores ralentizan setInterval cuando la
 * pestaña está en segundo plano. Por eso NO se cuentan "ticks": se guarda
 * la hora a la que termina el descanso (endAt) y en cada refresco se
 * calcula lo que queda con Date.now(). Así el tiempo nunca se desfasa.
 */
import { toast } from './toast.js';
import { store } from '../servicios/datos.js';
import { restText } from '../utilidades/formato.js';

const KEY = 'ironlog:rest';
const RING = 2 * Math.PI * 27; // longitud del círculo del anillo (r = 27)

let endAt = 0;
let total = 0;
let interval = null;
let els = null;
let watcher = null; // pantalla que enseña el descanso por su cuenta: { tick(quedan, total), end() }

// sessionStorage puede no existir o fallar (modo privado, páginas incrustadas)
function ssSet(v) { try { v === null ? sessionStorage.removeItem(KEY) : sessionStorage.setItem(KEY, v); } catch (e) { /* ignorar */ } }

function beep() {
  const settings = store.state.settings;
  if (!settings.sound) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i === 2 ? 1046 : 784;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
    // Se cierra el contexto al terminar para no acumular AudioContext (el navegador limita cuántos hay)
    setTimeout(() => ctx.close && ctx.close().catch(() => {}), 1000);
  } catch (e) { /* sin audio */ }
}

function notify() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  beep();
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { new Notification('IronLog', { body: 'Descanso terminado: a por la siguiente serie.', icon: 'icons/icon-192.png' }); } catch (e) { /* ignorar */ }
  }
  if (!watcher) toast.show('Descanso terminado: a por la siguiente serie', 'ok');
}

/** Segundos que quedan de descanso (0 si no hay ninguno en marcha). */
const remaining = () => (interval ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000)) : 0);

function render() {
  const left = (endAt - Date.now()) / 1000;
  els.box.hidden = !!watcher;
  if (watcher) watcher.tick(Math.max(0, Math.ceil(left)), total);
  els.time.textContent = restText(Math.max(0, Math.ceil(left)));
  const frac = total > 0 ? Math.max(0, left) / total : 0;
  els.ring.style.strokeDashoffset = String(RING * (1 - frac));
  els.box.classList.toggle('ending', left <= 5);
  if (left <= 0) {
    stop();
    notify();
  }
}

function start(seconds) {
  if (!seconds || seconds <= 0) return;
  total = seconds;
  endAt = Date.now() + seconds * 1000;
  ssSet(JSON.stringify({ endAt, total }));
  clearInterval(interval);
  interval = setInterval(render, 250);
  render();
  // Pide permiso de notificaciones la primera vez (tiene que ser tras un clic del usuario)
  try {
    if ('Notification' in window && Notification.permission === 'default') {
      Promise.resolve(Notification.requestPermission()).catch(() => {});
    }
  } catch (e) { /* notificaciones no disponibles */ }
}

function add(seconds) {
  if (!interval) return;
  endAt += seconds * 1000;
  total = Math.max(1, total + seconds);
  ssSet(JSON.stringify({ endAt, total }));
  render();
}

function stop() {
  clearInterval(interval);
  interval = null;
  els.box.hidden = true;
  els.box.classList.remove('ending');
  ssSet(null);
  if (watcher) watcher.end();
}

/** Una pantalla se encarga de enseñar el descanso. Devuelve la función para dejar de hacerlo. */
function watch(handlers) {
  watcher = handlers;
  if (interval) render();
  return () => {
    watcher = null;
    if (interval) render();
  };
}

function init() {
  els = {
    box: document.getElementById('rest-timer'),
    time: document.getElementById('rest-time'),
    ring: document.getElementById('rest-ring-fg')
  };
  els.ring.style.strokeDasharray = String(RING);
  document.getElementById('rest-skip').addEventListener('click', stop);
  document.getElementById('rest-plus').addEventListener('click', () => add(15));
  // Al volver a la pestaña se recalcula al momento
  document.addEventListener('visibilitychange', () => { if (!document.hidden && interval) render(); });
  // Si se recarga la página con un descanso en marcha, se recupera
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    if (saved && saved.endAt > Date.now()) {
      endAt = saved.endAt; total = saved.total;
      interval = setInterval(render, 250);
      render();
    }
  } catch (e) { /* ignorar */ }
}

export const timer = { init, start, stop, add, remaining, watch };
