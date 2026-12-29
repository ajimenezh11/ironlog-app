/**
 * componentes/paginador.js
 * Paginador: recibe la página actual, el total de registros (cabecera
 * X-Total-Count de la API) y el tamaño de página. Llama a onChange(página).
 */
import { ui } from '../utilidades/ui.js';

function render(container, { page, total, size, onChange }) {
  const hadFocus = container.contains(document.activeElement); // se estaba usando con el teclado
  const pages = Math.max(1, Math.ceil(total / size));
  if (total <= size) { container.innerHTML = total ? '<p class="pager-info" role="status">' + total + ' registro' + (total === 1 ? '' : 's') + '</p>' : ''; return; }
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);

  // Botones numerados con elipsis: 1 … 4 5 6 … 12
  const nums = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= 1) nums.push(p);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }

  container.innerHTML = `
    <nav class="pager" aria-label="Paginación">
      <button class="pg-btn" data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Página anterior">${ui.icon('anterior')}</button>
      ${nums.map(n => n === '…' ? '<span class="pg-gap">…</span>' :
        '<button class="pg-btn ' + (n === page ? 'on' : '') + '" data-p="' + n + '" ' + (n === page ? 'aria-current="page"' : '') + ' aria-label="Página ' + n + '">' + n + '</button>').join('')}
      <button class="pg-btn" data-p="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Página siguiente">${ui.icon('siguiente')}</button>
    </nav>
    <p class="pager-info" role="status">${from}–${to} de ${total}</p>`;

  // Los botones son nuevos: se devuelve el foco para poder seguir pasando páginas con el teclado
  if (hadFocus) container.querySelector('[aria-current="page"]').focus({ preventScroll: true });

  container.onclick = e => {
    const b = e.target.closest('[data-p]');
    if (!b || b.disabled) return;
    const p = Number(b.dataset.p);
    if (p >= 1 && p <= pages && p !== page) onChange(p);
  };
}

export const paginador = { render };
