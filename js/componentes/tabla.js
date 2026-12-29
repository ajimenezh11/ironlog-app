/**
 * componentes/tabla.js
 * Tabla reutilizable. Cada columna es { label, cell(row) → HTML ya escapado, cls? }.
 * Los textos que vienen de la API se escapan dentro de cell() con ui.esc.
 * En el móvil cada fila es una tarjeta; con cls: 'roomy' los datos llevan columnas más
 * anchas y con cls: 'slim' (tablas de dos datos) la fila se queda en una sola línea.
 * También sabe pintar los estados de carga, vacío y error.
 */
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;

function render(container, { columns, rows, caption, rowKey, cls }) {
  container.innerHTML = `
    <div class="table-wrap ${cls || ''}">
      <table class="table">
        ${caption ? '<caption class="sr-only">' + esc(caption) + '</caption>' : ''}
        <thead><tr>${columns.map(c => '<th scope="col" class="' + (c.cls || '') + '">' + esc(c.label) + '</th>').join('')}</tr></thead>
        <tbody>
          ${rows.map(r => '<tr data-id="' + esc(rowKey ? rowKey(r) : r.id) + '">' +
            columns.map(c => '<td class="' + (c.cls || '') + '" data-label="' + esc(c.label) + '">' + c.cell(r) + '</td>').join('') +
          '</tr>').join('')}
        </tbody>
      </table>
    </div>`;
}

function state(container, kind, text, actionHTML) {
  container.innerHTML = `
    <div class="table-state ${kind}" role="${kind === 'error' ? 'alert' : 'status'}">
      ${kind === 'loading' ? '<span class="spinner" aria-hidden="true"></span>' : '<span class="state-ico">' + icon(kind === 'error' ? 'aviso' : 'buscar') + '</span>'}
      <p>${esc(text)}</p>
      ${actionHTML || ''}
    </div>`;
}

export const tabla = { render, state };
