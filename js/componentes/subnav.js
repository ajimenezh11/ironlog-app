/**
 * componentes/subnav.js
 * Pestañas de una sección con varias páginas (por ejemplo, Diario · Alimentos · Objetivo).
 * Son enlaces normales: cada pestaña tiene su dirección y funciona el botón «atrás».
 */
import { ui } from '../utilidades/ui.js';

const SECTIONS = {
  rutinas: { label: 'Secciones de rutinas', links: [['#/rutinas', 'Mis rutinas'], ['#/ejercicios', 'Ejercicios']] },
  nutricion: { label: 'Secciones de nutrición', links: [['#/nutricion', 'Diario'], ['#/alimentos', 'Alimentos'], ['#/nutricion/objetivo', 'Objetivo']] },
  progreso: { label: 'Secciones de progreso', links: [['#/progreso', 'Fuerza'], ['#/progreso/rangos', 'Rangos'], ['#/progreso/cuerpo', 'Peso y calorías'], ['#/progreso/historial', 'Historial']] }
};

/** HTML de las pestañas de una sección, con la página actual marcada. */
function html(section, current) {
  const { label, links } = SECTIONS[section];
  return '<nav class="subnav" aria-label="' + ui.esc(label) + '">' + links.map(([href, text]) =>
    '<a href="' + href + '"' + (href === current ? ' aria-current="page"' : '') + '>' + ui.esc(text) + '</a>').join('') + '</nav>';
}

export const subnav = { html };
