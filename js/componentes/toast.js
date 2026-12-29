/**
 * componentes/toast.js
 * Avisos breves (éxito, error, información). Usa textContent: nunca interpreta HTML.
 */
function show(msg, type) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = 'toast ' + (type || '');
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const ico = document.createElement('span');
  ico.className = 'toast-ico';
  ico.setAttribute('aria-hidden', 'true');
  ico.textContent = type === 'ok' ? '✓' : type === 'error' ? '!' : 'i';
  const txt = document.createElement('span');
  txt.textContent = msg;
  t.append(ico, txt);
  box.querySelectorAll('.toast:not(.error)').forEach(old => old.remove()); // de uno en uno: varios tapan la página
  box.appendChild(t);
  // Los errores se quedan un poco más para que dé tiempo a leerlos
  const ms = type === 'error' ? 5000 : 3200;
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

const LATER_KEY = 'ironlog:aviso';

/** Deja un aviso para enseñarlo después de recargar la página. Con null, quita el que hubiera. */
function later(msg, type) {
  try { sessionStorage.setItem(LATER_KEY, JSON.stringify(msg && [msg, type])); } catch (e) { /* sin almacenamiento: se pierde el aviso */ }
}

/** Enseña el aviso que se dejó con later(), si hay alguno. */
function pending() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LATER_KEY));
    sessionStorage.removeItem(LATER_KEY);
    if (saved) show(...saved);
  } catch (e) { /* sin almacenamiento */ }
}

export const toast = { show, later, pending };
