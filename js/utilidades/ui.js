/**
 * utilidades/ui.js
 * Utilidades de interfaz compartidas por todas las vistas.
 */
import { MUSCLES } from '../dominio/catalogo.js';
import { store } from '../servicios/datos.js';
import { isoDay, toDate } from './fechas.js';

/** Escapa texto antes de meterlo en HTML (los nombres de la API no son de fiar). */
function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Icono del sprite de index.html (<symbol id="i-…">). Es decorativo: el botón lleva su texto o aria-label. */
function icon(name) {
  return '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
}

function kg(n) {
  if (n == null) return '—';
  return (Math.round(n * 100) / 100).toLocaleString('es-ES') + '\u00a0kg'; // espacio que no se parte en dos líneas
}

function num(n) {
  return Math.round(n).toLocaleString('es-ES');
}

/** Número con un decimal como mucho: 12,5 · 80 */
function dec(n) {
  return (Math.round(n * 10) / 10).toLocaleString('es-ES');
}

function date(iso, opts) {
  return new Date(iso).toLocaleDateString('es-ES', opts || { day: 'numeric', month: 'short' });
}

/** Días naturales entre una fecha y hoy (ayer por la noche es 1, aunque hayan pasado 10 horas). */
function daysAgo(value) {
  const from = toDate(isoDay(value)), to = toDate(isoDay());
  return Math.round((to - from) / 86400000);
}

function relDate(iso) {
  const days = daysAgo(iso);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  if (days < 7) return 'hace ' + days + ' días';
  return date(iso);
}

function setTopbar(html) {
  document.getElementById('topbar-extra').innerHTML = html || '';
}

function setActiveNav(name) {
  document.querySelectorAll('[data-nav]').forEach(a => {
    const active = a.dataset.nav === name;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  });
}

function exerciseName(id) {
  const ex = store.getExercise(id);
  return ex ? ex.name : 'Ejercicio';
}

function muscleLabel(m) {
  return MUSCLES[m] || 'Otros';
}

/**
 * Aviso de cambios sin guardar. Una página registra una función que pregunta al
 * usuario y devuelve (con una promesa) si se puede salir; el enrutador la consulta.
 */
let leaveGuard = null;
function setLeaveGuard(fn) { leaveGuard = fn; }
function getLeaveGuard() { return leaveGuard; }

/** Confeti en canvas para celebrar récords (se desactiva con "reducir movimiento"). */
function confetti() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  c.setAttribute('aria-hidden', 'true');
  document.body.appendChild(c);
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = ['#C6F432', '#F4F2EC', '#9FB4FF', '#C6F432', '#FFB547'];
  const parts = Array.from({ length: 140 }, () => ({
    x: W / 2 + (Math.random() - 0.5) * 80, y: H * 0.35,
    vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 12 - 4,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    w: 6 + Math.random() * 6, h: 3 + Math.random() * 4,
    c: colors[Math.floor(Math.random() * colors.length)]
  }));
  const start = performance.now();
  (function frame(now) {
    const t = now - start;
    ctx.clearRect(0, 0, W, H);
    parts.forEach(p => {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t / 2600);
      ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    if (t < 2600) requestAnimationFrame(frame); else c.remove();
  })(start);
}

/** Vibración corta en móviles al completar acciones. */
function haptic(ms) {
  if (navigator.vibrate) navigator.vibrate(ms || 12);
}

export const ui = {
  confetti, haptic, esc, icon, kg, num, dec, date, daysAgo, relDate, setTopbar, setActiveNav,
  exerciseName, muscleLabel, setLeaveGuard, getLeaveGuard
};
