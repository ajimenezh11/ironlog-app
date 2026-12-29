/**
 * componentes/ficha-ejercicio.js
 * Ventana con todo lo de un ejercicio: para qué sirve, cómo se hace y por cuál se puede cambiar.
 * La usan el plan del generador, la pantalla de entrenar, el editor de rutinas y el catálogo.
 *
 *   exerciseSheet.open({ ex, why, alternatives, onSwap(ejercicio), extraHTML, onReady(el, cerrar) })
 *   exerciseSheet.search({ title, onPick(ejercicio) })  → buscador en el catálogo
 */
import { modal } from './modal.js';
import { MUSCLES, ZONES } from '../dominio/catalogo.js';
import { logic } from '../logica/progreso.js';
import { store } from '../servicios/datos.js';
import { http } from '../servicios/http.js';
import { kgText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc } = ui;

/** «Pecho, parte media. Máquina.» */
export function whereText(ex) {
  const zone = ZONES[ex.zone];
  const name = MUSCLES[ex.muscle] || 'Otros';
  return name + (zone && zone.label !== name.toLowerCase() ? ', ' + zone.label : '') + '. ' + ex.equipment + '.';
}

const optionHTML = (ex, label) => `
  <li class="row"><div><b>${esc(ex.name)}</b><p class="muted small">${esc(whereText(ex))}</p></div>
  <button class="btn sm" type="button" data-pick="${esc(ex.id)}" aria-label="${esc(label)}: ${esc(ex.name)}">${esc(label)}</button></li>`;

function open({ ex, why = '', alternatives = [], onSwap, extraHTML = '', onReady }) {
  const last = logic.lastEntry(store.state.sessions, ex.id);
  const records = logic.personalRecords(store.state.sessions, ex.id);
  const m = modal.open({
    title: ex.name,
    wide: true,
    bodyHTML: `
      <p>${esc(whereText(ex))}</p>
      ${why ? '<p class="sheet-why">' + esc(why) + '</p>' : ''}
      ${ex.cue ? '<div><h3>Cómo se hace</h3><p class="muted">' + esc(ex.cue) + '</p></div>' : ''}
      ${last ? '<div><h3>Tus marcas</h3><p class="muted">Última vez: ' + last.sets.map(s => (s.kg ? kgText(s.kg) + ' × ' : '') + s.reps).join(', ') + (ex.unit === 'seg' ? ' s' : '') + '.' + (records.bestKg ? ' Tu mejor peso son ' + kgText(records.bestKg) + ' kg.' : '') + '</p></div>' : ''}
      ${extraHTML}
      ${alternatives.length ? '<div><h3>Cambiar por otro</h3><ul class="rows">' + alternatives.slice(0, 5).map(a => optionHTML(a, 'Cambiar')).join('') + '</ul></div>' : ''}
      <div class="modal-actions"><button class="btn ghost" type="button" data-close>Cerrar</button></div>`
  });
  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) m.close(null);
    const pick = e.target.closest('[data-pick]');
    if (!pick) return;
    m.close(true);
    onSwap(store.getExercise(pick.dataset.pick));
  });
  if (onReady) onReady(m.el, m.close);
  return m;
}

/** Buscador por nombre en todo el catálogo. allowed(ejercicio) decide cuáles se ofrecen. */
function search({ title, onPick, allowed = () => true }) {
  const m = modal.open({
    title,
    wide: true,
    bodyHTML: `
      <input class="input" type="search" placeholder="Press, curl, remo…" autocomplete="off" aria-label="Buscar ejercicio">
      <ul class="rows results"></ul>
      <p class="muted small">¿No está? <a class="link" href="#/ejercicios/nuevo">Crea uno nuevo</a>.</p>
      <div class="modal-actions"><button class="btn ghost" type="button" data-close>Cerrar</button></div>`
  });
  const input = m.el.querySelector('input'), list = m.el.querySelector('.results');
  function draw() {
    const pattern = new RegExp(http.likeValue(input.value), 'i'); // sin tildes ni mayúsculas, como en los listados
    const found = store.exerciseList().filter(e => pattern.test(e.name) && allowed(e)).slice(0, 20);
    list.innerHTML = found.map(e => optionHTML(e, 'Añadir')).join('') || '<li class="row muted">No hay ninguno con ese nombre.</li>';
  }
  input.addEventListener('input', draw);
  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) m.close(null);
    const pick = e.target.closest('[data-pick]');
    if (!pick) return;
    m.close(true);
    onPick(store.getExercise(pick.dataset.pick));
  });
  draw();
  input.focus();
}

export const exerciseSheet = { open, search };
