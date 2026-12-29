/**
 * paginas/alimento-editar.js
 * Alta (#/alimentos/nuevo) y edición (#/alimentos/:id) de un alimento.
 * Los valores se copian de la etiqueta del producto, que siempre viene por 100 g.
 *
 * Reglas de negocio además de los campos obligatorios:
 *  - proteína + hidratos + grasa no pueden pasar de 100 g por cada 100 g;
 *  - no puede haber dos alimentos con el mismo nombre y la misma marca (lo comprueba la API);
 *  - si las calorías no encajan con los macros se avisa, pero se deja guardar: la fibra,
 *    el alcohol y los edulcorantes también cuentan y no están en la tabla.
 */
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { FOOD_GROUPS } from '../dominio/catalogo.js';
import { kcalFromMacros, validBarcode } from '../logica/nutricion.js';
import { forms } from '../servicios/formularios.js';
import { nutrition } from '../servicios/nutricion.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, num } = ui;
const r = validation.rules;
const DEFAULTS = { name: '', brand: '', group: '', kcal: '', protein: '', carbs: '', fat: '', serving: '', servingLabel: '', barcode: '' };

const schema = {
  name: [r.required('Escribe el nombre del alimento'), r.minLength(2), r.maxLength(80)],
  brand: [r.maxLength(60)],
  group: [r.required('Elige el grupo'), r.oneOf(Object.keys(FOOD_GROUPS))],
  kcal: [r.required('Escribe las calorías'), r.number(0, 900, { unit: 'kcal' })],
  protein: [r.required('Escribe la proteína'), r.number(0, 100, { unit: 'g' })],
  carbs: [r.required('Escribe los hidratos'), r.number(0, 100, { unit: 'g' })],
  fat: [r.required('Escribe la grasa'), r.number(0, 100, { unit: 'g' }),
    r.custom((v, d) => Number(d.protein) + Number(d.carbs) + Number(v) > 100.5
      ? 'Proteína, hidratos y grasa suman más de 100 g: revisa la etiqueta' : null)],
  serving: [r.number(1, 2000, { unit: 'g' })],
  servingLabel: [r.maxLength(30), r.custom((v, d) => v && !d.serving ? 'Escribe también los gramos de esa ración' : null)],
  barcode: [r.custom(v => !v || validBarcode(v) ? null : 'Ese código no es válido: tiene 8, 12, 13 o 14 números')]
};

function numberField(name, label, attrs, unit) {
  return `<div class="field" data-field="${name}">
    <label for="a-${name}">${label} <span class="req" aria-hidden="true">*</span></label>
    <div class="unit-input"><input class="input" id="a-${name}" name="${name}" type="number" inputmode="decimal" step="any" min="0" ${attrs} required autocomplete="off"><span aria-hidden="true">${unit}</span></div>
    <p class="field-error" id="err-${name}" hidden></p>
  </div>`;
}

function formHTML(isNew) {
  return `
    <form class="form" id="food-form" novalidate>
      <div class="form-grid">
        <div class="field span2" data-field="name">
          <label for="a-name">Nombre <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="a-name" name="name" maxlength="100" required autocomplete="off" placeholder="Ej.: Yogur de fresa…">
          <p class="field-error" id="err-name" hidden></p>
        </div>
        <div class="field" data-field="brand">
          <label for="a-brand">Marca <span class="muted small">(opcional)</span></label>
          <input class="input" id="a-brand" name="brand" maxlength="80" autocomplete="off">
          <p class="field-error" id="err-brand" hidden></p>
        </div>
        <div class="field span2" data-field="group">
          <label for="a-group">Grupo <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="a-group" name="group" required>
            <option value="">Elige…</option>
            ${Object.entries(FOOD_GROUPS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-group" hidden></p>
        </div>
        <div class="field" data-field="barcode">
          <label for="a-barcode">Código de barras <span class="muted small">(opcional)</span></label>
          <input class="input" id="a-barcode" name="barcode" inputmode="numeric" maxlength="14" autocomplete="off" spellcheck="false">
          <p class="field-error" id="err-barcode" hidden></p>
        </div>
      </div>
      <fieldset class="field">
        <legend><h2>Por cada 100 g</h2></legend>
        <div class="form-grid four">
          ${numberField('kcal', 'Calorías', 'max="900"', 'kcal')}
          ${numberField('protein', 'Proteína', 'max="100"', 'g')}
          ${numberField('carbs', 'Hidratos', 'max="100"', 'g')}
          ${numberField('fat', 'Grasa', 'max="100"', 'g')}
        </div>
        <p class="hint-line" id="kcal-hint" role="status"></p>
      </fieldset>
      <fieldset class="field">
        <legend><h2>Ración habitual <span class="muted small">(opcional)</span></h2></legend>
        <div class="form-grid">
          <div class="field" data-field="serving">
            <label for="a-serving">Gramos</label>
            <div class="unit-input"><input class="input" id="a-serving" name="serving" type="number" inputmode="decimal" step="any" min="1" max="2000" autocomplete="off"><span aria-hidden="true">g</span></div>
            <p class="field-error" id="err-serving" hidden></p>
          </div>
          <div class="field span2" data-field="servingLabel">
            <label for="a-label">Cómo la llamas</label>
            <input class="input" id="a-label" name="servingLabel" maxlength="40" autocomplete="off" placeholder="Ej.: 1 yogur, 2 cucharadas…">
            <p class="field-error" id="err-servingLabel" hidden></p>
          </div>
        </div>
      </fieldset>
      <div class="form-actions">
        <a class="btn ghost" href="#/alimentos">Cancelar</a>
        <button class="btn primary" type="submit">${isNew ? 'Crear alimento' : 'Guardar cambios'}</button>
      </div>
    </form>`;
}

function render(view, { id }) {
  const isNew = id === null;
  let alive = true;
  ui.setTopbar('');
  view.innerHTML = `
    ${subnav.html('nutricion', '#/alimentos')}
    <section class="page-head">
      <div>
        <h1 class="h-sm" id="title">${isNew ? 'Alimento nuevo' : 'Cargando…'}</h1>
      </div>
    </section>
    <div id="content"></div>`;
  const content = view.querySelector('#content');

  function draw(food) {
    content.innerHTML = formHTML(isNew);
    if (!isNew) view.querySelector('#title').textContent = food.name;
    const form = content.querySelector('#food-form');
    forms.fill(form, Object.assign({}, DEFAULTS, food));
    forms.liveClear(form);

    // Aviso en directo si las calorías no encajan con los macros
    const hint = content.querySelector('#kcal-hint');
    function checkKcal() {
      const [kcal, protein, carbs, fat] = ['kcal', 'protein', 'carbs', 'fat'].map(name => form[name].value === '' ? NaN : Number(form[name].value));
      const expected = kcalFromMacros({ protein, carbs, fat });
      const off = Number.isFinite(expected - kcal) && Math.abs(expected - kcal) > Math.max(25, kcal * 0.2);
      hint.textContent = off ? 'Con esos macros saldrían unas ' + num(expected) + ' kcal. Puede ser por la fibra o el alcohol, pero revisa la etiqueta por si acaso.' : '';
    }
    form.addEventListener('input', checkKcal);
    form.addEventListener('input', () => ui.setLeaveGuard(modal.confirmLeave));
    checkKcal();

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const data = forms.submit(form, schema);
      if (!data) return;
      forms.setBusy(form, true);
      try {
        if (await nutrition.foodExists(data.name, data.brand, food.id)) {
          forms.showErrors(form, { name: 'Ya tienes un alimento con ese nombre' + (data.brand ? ' y esa marca' : '') });
          return;
        }
        const fields = Object.assign({}, data, {
          kcal: Number(data.kcal), protein: Number(data.protein), carbs: Number(data.carbs), fat: Number(data.fat),
          serving: Number(data.serving) || 0
        });
        if (isNew) await nutrition.createFood(Object.assign(fields, { favorite: false, source: 'propio' }));
        else await nutrition.updateFood(food.id, Object.assign({}, food, fields));
        ui.setLeaveGuard(null);
        toast.show(isNew ? 'Alimento creado' : 'Cambios guardados', 'ok');
        location.hash = '#/alimentos';
      } catch (err) {
        toast.show(err.status === 404 ? 'Este alimento ya no existe en el servidor' : 'No se ha podido guardar: ' + err.message, 'error');
      } finally {
        forms.setBusy(form, false);
      }
    });
    if (isNew && window.matchMedia('(hover: hover)').matches) form.name.focus();
  }

  async function load() {
    tabla.state(content, 'loading', 'Cargando alimento…');
    try {
      const food = await nutrition.getFood(id);
      if (alive) draw(food);
    } catch (err) {
      if (!alive) return;
      view.querySelector('#title').textContent = 'Alimento';
      tabla.state(content, 'error', err.status === 404 ? 'Este alimento no existe o se ha eliminado.' : 'No se ha podido cargar: ' + err.message,
        '<a class="btn ghost sm" href="#/alimentos">Ver el catálogo</a>');
    }
  }

  if (isNew) draw({}); else load();
  return () => { alive = false; };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'nutricion';
export const titulo = 'Alimento';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
