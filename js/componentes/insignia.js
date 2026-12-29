/**
 * componentes/insignia.js
 * El rango en pequeño (SVG): un disco del color de su metal con uno, dos o tres puntos según la división.
 * Es decorativa: al lado va siempre el nombre del rango.
 */
import { TIERS } from '../dominio/marcas.js';

const COLOR = Object.fromEntries(TIERS.map(t => [t.key, t.color]));
/** Dónde van los puntos: uno centrado, dos o tres repartidos en la parte de abajo. */
const DOTS = { I: [0], II: [-0.3, 0.3], III: [-0.56, 0, 0.56] };

/** SVG de un rango. Sin rango, un aro discontinuo. */
export function badge(rank) {
  if (!rank) return '<svg class="badge" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none" stroke="#6C7275" stroke-width="2" stroke-dasharray="4 4"/></svg>';
  const color = COLOR[rank.tier];
  const dots = (DOTS[rank.division] || []).map(a => '<circle cx="' + (20 + Math.sin(a) * 10.6).toFixed(1) + '" cy="' + (20 + Math.cos(a) * 10.6).toFixed(1) + '" r="2" fill="#fff"/>').join('');
  const shine = rank.tier === 'iridio' // tornasolado: tres colores alrededor
    ? '<path d="M20 20 3 14A18 18 0 0 1 28 4Z" fill="#7DE3E1" opacity=".75"/><path d="M20 20 37 26A18 18 0 0 1 12 36Z" fill="#FF9BD2" opacity=".75"/>' : '';
  return '<svg class="badge" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.6" fill="' + color + '"/>' + shine +
    '<circle cx="20" cy="20" r="18.6" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.4"/><circle cx="20" cy="20" r="14.4" fill="#000" opacity=".42"/>' +
    '<circle cx="20" cy="20" r="6.2" fill="' + color + '"/><circle cx="20" cy="20" r="2.6" fill="#16181A"/>' + dots +
    '<path d="M6.5 15A14.6 14.6 0 0 1 15 6.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>';
}
