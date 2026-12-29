/**
 * componentes/cantidad.js
 * Ventana para elegir cuánto se ha comido de un alimento y en qué comida.
 * La usan «Añadir alimento» y la edición de un apunte del diario.
 *
 *   const result = await quantity.open({ food, grams, meal, okLabel });
 *   // → { grams, meal } o null si se cancela
 */
import { modal } from './modal.js';
import { MACROS, MEALS } from '../dominio/catalogo.js';
import { macrosFor } from '../logica/nutricion.js';
import { forms } from '../servicios/formularios.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, dec } = ui;
const r = validation.rules;
const schema = {
  grams: [r.required('Escribe cuántos gramos'), r.number(1, 5000, { unit: 'gramos' })],
  meal: [r.required('Elige la comida'), r.oneOf(Object.keys(MEALS))]
};

/** Cantidades rápidas: media ración, una y dos (o 50, 100 y 200 g si el alimento no tiene ración). */
function shortcuts(food) {
  if (!food.serving) return [[50, '50 g'], [100, '100 g'], [200, '200 g']];
  const label = food.servingLabel || '1 ración';
  return [[food.serving / 2, 'La mitad'], [food.serving, label], [food.serving * 2, 'El doble']].map(([g, text]) => [Math.round(g), text]);
}

function open({ food, grams, meal, okLabel }) {
  return new Promise(resolve => {
    const m = modal.open({
      title: food.name,
      onClose: result => resolve(result || null),
      bodyHTML: `
        <p class="muted small">${food.brand ? esc(food.brand) + '. ' : ''}Por 100 g son ${num(food.kcal)} kcal, con ${dec(food.protein)} g de proteína, ${dec(food.carbs)} de hidratos y ${dec(food.fat)} de grasa.</p>
        <form id="qty" class="form qty" novalidate>
          <div class="field" data-field="grams">
            <label for="q-grams">Cantidad (gramos)</label>
            <div class="qty-row">
              <button class="btn-icon" type="button" data-step="-10" aria-label="Quitar 10 gramos">−</button>
              <input class="input" id="q-grams" name="grams" type="number" inputmode="decimal" min="1" max="5000" step="any" autocomplete="off">
              <button class="btn-icon" type="button" data-step="10" aria-label="Añadir 10 gramos">+</button>
            </div>
            <div class="choice-row">
              ${shortcuts(food).map(([g, text]) => '<button class="chip-btn" type="button" data-grams="' + g + '">' + esc(text) + ' <span class="muted">' + g + ' g</span></button>').join('')}
            </div>
            <p class="field-error" id="err-grams" hidden></p>
          </div>
          <div class="field" data-field="meal">
            <label for="q-meal">Comida</label>
            <select class="input" id="q-meal" name="meal">
              ${Object.entries(MEALS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
            </select>
            <p class="field-error" id="err-meal" hidden></p>
          </div>
          <output class="qty-total" id="qty-total" for="q-grams"></output>
          <div class="modal-actions">
            <button class="btn ghost" type="button" data-cancel>Cancelar</button>
            <button class="btn primary" type="submit">${esc(okLabel)}</button>
          </div>
        </form>`
    });

    const form = m.el.querySelector('#qty');
    const total = m.el.querySelector('#qty-total');
    forms.fill(form, { grams: grams || food.serving || 100, meal });
    forms.liveClear(form);

    /** Calorías y macros de la cantidad escrita, en directo. */
    function update() {
      const g = Number(form.grams.value) || 0;
      const t = macrosFor(food, g);
      total.innerHTML = '<span><b class="big-n">' + num(t.kcal) + '</b> kcal</span><span class="qty-macros">' + Object.entries(MACROS).map(([key, macro]) =>
        '<span><i class="dot-m ' + macro.cls + '"></i>' + macro.label + ' ' + dec(t[key]) + ' g</span>').join(' ') + '</span>';
      m.el.querySelectorAll('[data-grams]').forEach(b => b.classList.toggle('on', Number(b.dataset.grams) === g));
    }

    form.addEventListener('input', update);
    form.addEventListener('click', e => {
      const chip = e.target.closest('[data-grams]');
      const step = e.target.closest('[data-step]');
      if (chip) form.grams.value = chip.dataset.grams;
      if (step) form.grams.value = Math.max(1, (Number(form.grams.value) || 0) + Number(step.dataset.step));
      if (chip || step) { forms.clearErrors(form); update(); }
      if (e.target.closest('[data-cancel]')) m.close(null);
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const data = forms.submit(form, schema);
      if (data) m.close({ grams: Math.round(Number(data.grams) * 10) / 10, meal: data.meal });
    });
    update();
    form.grams.focus();
    form.grams.select();
  });
}

export const quantity = { open };
