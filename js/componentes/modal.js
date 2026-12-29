/**
 * componentes/modal.js
 * Ventana modal accesible (sin alert/confirm del navegador):
 *  - role="dialog" + aria-modal, título enlazado con aria-labelledby.
 *  - Escape o clic fuera cierra; el foco queda atrapado dentro y vuelve
 *    al elemento que la abrió al cerrarse.
 */
import { ui } from '../utilidades/ui.js';

const { esc } = ui;
const opened = new Set(); // ventanas abiertas ahora mismo
let seq = 0;

/** Abre una modal con contenido propio. Devuelve { el, close }. onClose se llama una sola vez. */
function open({ title, bodyHTML, wide, onClose }) {
  const id = 'modal-title-' + (++seq);
  const opener = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML =
    '<div class="modal' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="' + id + '">' +
    '<h2 id="' + id + '">' + esc(title) + '</h2>' + bodyHTML + '</div>';
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');

  let closed = false;
  function close(value) {
    if (closed) return;
    closed = true;
    opened.delete(close);
    document.removeEventListener('keydown', onKey, true);
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 160);
    if (!opened.size) document.body.classList.remove('modal-open');
    if (opener && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    if (onClose) onClose(value);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(null); return; }
    if (e.key !== 'Tab') return;
    const focusables = wrap.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea, a[href], [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(null); });
  opened.add(close);

  return { el: wrap.querySelector('.modal'), close };
}

/** Confirmación sí/no. Resuelve true o false. */
function confirm(title, text, okLabel, danger, noLabel = 'Cancelar') {
  return new Promise(resolve => {
    const m = open({
      title,
      bodyHTML: '<p>' + esc(text) + '</p><div class="modal-actions">' +
        '<button class="btn ghost" data-a="no">' + esc(noLabel) + '</button>' +
        '<button class="btn ' + (danger ? 'danger' : 'primary') + '" data-a="ok">' + esc(okLabel || 'Aceptar') + '</button></div>',
      onClose: v => resolve(v === true)
    });
    m.el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]');
      if (a) m.close(a.dataset.a === 'ok');
    });
    m.el.querySelector(danger ? '[data-a="no"]' : '[data-a="ok"]').focus();
  });
}

/** Aviso con un solo botón. Resuelve cuando se cierra. */
function alert(title, text) {
  return new Promise(resolve => {
    const m = open({
      title,
      bodyHTML: '<p>' + esc(text) + '</p><div class="modal-actions"><button class="btn primary" data-a="ok">Entendido</button></div>',
      onClose: () => resolve()
    });
    m.el.addEventListener('click', e => { if (e.target.closest('[data-a]')) m.close(true); });
    m.el.querySelector('[data-a="ok"]').focus();
  });
}

/** Pregunta antes de salir de una página con cambios sin guardar (se registra con ui.setLeaveGuard). */
function confirmLeave() {
  return confirm('Cambios sin guardar', 'Si sales ahora, se pierde lo que has escrito.', 'Salir sin guardar', true);
}

/** Cierra todas las ventanas, como si se cancelaran. Lo usa el enrutador al cambiar de página. */
function closeAll() {
  opened.forEach(close => close(null));
}

export const modal = { open, confirm, alert, confirmLeave, closeAll, isOpen: () => opened.size > 0 };
