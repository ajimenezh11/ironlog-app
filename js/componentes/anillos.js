/**
 * componentes/anillos.js
 * Resumen visual del día: anillos concéntricos (SVG) y barras de macronutrientes.
 * Los anillos son un apoyo visual: los números están siempre escritos al lado.
 */
import { MACROS } from '../dominio/catalogo.js';
import { ui } from '../utilidades/ui.js';

/**
 * Anillos de fuera hacia dentro. rings: [{ ratio, cls }] (ratio 1 = vuelta completa).
 * Cada anillo es un círculo cuyo trazo se corta con stroke-dasharray: «lleno, resto».
 * Con estos grosores cabe dentro un número de cuatro cifras.
 */
function svg(rings, { size = 200, width = 11, gap = 3 } = {}) {
  const center = size / 2;
  return '<svg class="rings" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + rings.map((ring, i) => {
    const radius = center - width / 2 - i * (width + gap);
    const length = 2 * Math.PI * radius;
    const filled = Math.min(ring.ratio, 1) * length;
    const circle = '<circle cx="' + center + '" cy="' + center + '" r="' + radius + '" stroke-width="' + width + '"';
    return '<g class="ring ' + ring.cls + '">' + circle + ' class="ring-track"/>' +
      (filled > 0 ? circle + ' class="ring-fill" stroke-dasharray="' + filled + ' ' + length + '" transform="rotate(-90 ' + center + ' ' + center + ')"/>' : '') + '</g>';
  }).join('') + '</svg>';
}

/** Los cuatro anillos de un día: calorías, proteína, hidratos y grasa. */
function forDay(total, goal) {
  return [{ ratio: total.kcal / goal.kcal, cls: 'm-kcal' }].concat(
    Object.entries(MACROS).map(([key, m]) => ({ ratio: total[key] / goal[key], cls: m.cls })));
}

/** Barras de proteína, hidratos y grasa: «Proteína 97 de 135 g». */
function macroBars(total, goal) {
  return '<ul class="macro-bars">' + Object.entries(MACROS).map(([key, m]) => {
    const pct = goal ? Math.min(100, total[key] / goal[key] * 100) : 0;
    return '<li class="' + m.cls + '"><span class="mb-name"><i class="dot-m"></i>' + m.label + '</span>' +
      '<span class="mb-val"><b>' + ui.num(total[key]) + '</b>' + (goal ? '<span class="mb-goal"> de ' + ui.num(goal[key]) + '</span>' : '') + ' g</span>' +
      '<span class="mb-bar"><span style="width:' + pct + '%"></span></span></li>';
  }).join('') + '</ul>';
}

export const rings = { svg, forDay, macroBars };
