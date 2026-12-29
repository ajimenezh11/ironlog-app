/**
 * componentes/columnas.js
 * Gráfica de columnas hecha con HTML y CSS, sin <canvas>: cada columna es un enlace
 * real, así que funciona con teclado y con lector de pantalla. El valor aparece al
 * pasar el ratón o al enfocarla, y debajo hay una tabla con los mismos datos.
 */
import { ui } from '../utilidades/ui.js';

const { esc, num } = ui;

/** Redondea hacia arriba para que el eje acabe en un número limpio (2713 → 3000). */
function niceMax(max) {
  const step = Math.pow(10, Math.floor(Math.log10(max || 1))) / 2;
  return Math.ceil(max / step) * step;
}

/**
 * data: [{ label, long, value, href, current }] · target: valor de la línea de objetivo (opcional)
 * label = texto corto del eje; long = texto completo para el globo, la tabla y los lectores.
 */
function render(container, { data, target, targetLabel, unit, caption }) {
  const max = niceMax(Math.max(target || 0, ...data.map(d => d.value)));
  const pct = v => (v / max * 100).toFixed(1) + '%';
  container.innerHTML = `
    <figure class="cols" aria-label="${esc(caption)}">
      <div class="cols-plot">
        <span class="cols-axis" style="bottom:100%">${num(max)}</span>
        <span class="cols-axis" style="bottom:50%">${num(max / 2)}</span>
        ${target ? '<span class="cols-target" style="bottom:' + pct(target) + '"><b>' + esc(targetLabel) + ' ' + num(target) + '</b></span>' : ''}
        ${data.map(d => `<a class="col ${d.current ? 'current' : ''}" href="${esc(d.href)}" aria-label="${esc(d.long)}: ${d.value ? num(d.value) + ' ' + esc(unit) : 'sin datos'}">
          <span class="col-bar" style="height:${pct(d.value)}"><b class="col-tip">${d.value ? num(d.value) : 'Sin datos'}</b></span>
          <span class="col-label" aria-hidden="true">${esc(d.label)}</span>
        </a>`).join('')}
      </div>
    </figure>
    <details class="as-table">
      <summary>Ver los datos en una tabla</summary>
      <table class="table">
        <caption class="sr-only">${esc(caption)}</caption>
        <thead><tr><th scope="col">Día</th><th scope="col" class="num">${esc(unit)}</th></tr></thead>
        <tbody>${data.map(d => '<tr><td>' + esc(d.long) + '</td><td class="num">' + (d.value ? num(d.value) : '—') + '</td></tr>').join('')}</tbody>
      </table>
    </details>`;
}

export const columns = { render };
