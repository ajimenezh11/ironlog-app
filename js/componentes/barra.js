/**
 * componentes/barra.js
 * Dibujo (SVG) de media barra con los discos de un lado, en los colores de competición.
 * Cada disco lleva su tamaño real aproximado, así que de un vistazo se ve qué hay que cargar.
 */
import { loadBar } from '../logica/discos.js';
import { store } from '../servicios/datos.js';

/** kg → [variable de color, alto, ancho] */
const LOOK = {
  25: ['--d25', 100, 20], 20: ['--d20', 100, 17], 15: ['--d15', 88, 15], 10: ['--d10', 74, 13],
  5: ['--d5', 54, 11], 2.5: ['--d2', 42, 9], 1.25: ['--d1', 32, 7]
};
const COLLAR = 92, MID = 55, WIDTH = 340;
const decimals = n => String(n).replace('.', ',');

/** SVG de los discos de un lado. `from` es el primero que entra deslizándose (los anteriores ya estaban puestos). */
function svg(side, { from = 99 } = {}) {
  let x = COLLAR + 11;
  const plates = side.map((kg, i) => {
    const [color, h, w] = LOOK[kg];
    const out = `<g${i >= from ? ' class="plate-in" style="animation-delay:' + (i - from) * 70 + 'ms"' : ''}>
      <rect x="${x}" y="${MID - h / 2}" width="${w}" height="${h}" rx="3.5" style="fill:var(${color})"${kg === 5 ? ' stroke="#B4B8AC"' : ''}/>
      <rect x="${x + 2}" y="${MID - h / 2 + 4}" width="2.2" height="${h - 8}" rx="1" fill="#fff" opacity=".3"/>
      <rect x="${x + w - 3.4}" y="${MID - h / 2 + 3}" width="2.2" height="${h - 6}" rx="1" opacity=".18"/></g>`;
    x += w + 2;
    return out;
  }).join('');
  return `<svg class="barbell" viewBox="0 0 ${WIDTH} 110" aria-hidden="true">
    <rect y="${MID - 4}" width="${COLLAR}" height="8" fill="#989DA0"/><rect y="${MID - 4}" width="${COLLAR}" height="2.6" fill="#DDE0E1"/>
    <rect x="${COLLAR}" y="${MID - 7}" width="${WIDTH - COLLAR}" height="14" fill="#ABB0B3"/><rect x="${COLLAR}" y="${MID - 7}" width="${WIDTH - COLLAR}" height="4.4" fill="#E8EAEB"/>
    <rect x="${COLLAR}" y="${MID - 13}" width="9" height="26" rx="2.5" fill="#60666A"/>
    ${plates}
    <rect x="${x + 1}" y="${MID - 14}" width="10" height="28" rx="2.5" fill="#3A3F42"/><rect x="${x + 4}" y="${MID - 21}" width="4" height="9" rx="1.5" fill="#3A3F42"/>
  </svg>`;
}

/** Peso de la barra con la que se hace un ejercicio, o 0 si no lleva barra. */
const barFor = equipment => (equipment === 'Barra' ? store.state.settings.barKg : equipment === 'Barra Z' ? store.state.settings.barZKg : 0);

/** Peso de la primera vez: nada si se hace con el cuerpo, la barra sola si lleva barra y '' (hay que elegirlo) en los demás. */
function startKg(exId) {
  const ex = store.getExercise(exId);
  return !ex ? '' : ex.equipment === 'Peso corporal' ? 0 : barFor(ex.equipment) || '';
}

/** Texto de los discos de un lado: «Por lado: 25 + 5 + 1,25». */
function describe(load) {
  if (!load) return 'Con menos peso que la barra sola';
  const text = load.side.length ? 'Por lado: ' + load.side.map(decimals).join(' + ') : 'La barra sola, sin discos';
  return text + (load.missing ? '. Faltan ' + decimals(load.missing) + ' kg que no se pueden montar' : '');
}

export const barbell = { svg, barFor, startKg, describe, load: (kg, bar) => loadBar(kg, bar) };
