/**
 * paginas/nutricion-objetivo.js
 * Objetivo diario de calorías y macros (#/nutricion/objetivo).
 *  - El formulario pide sexo, edad, peso, altura, actividad y objetivo.
 *  - El resultado va en la pizarra: se calcula en directo con logica/nutricion.js y explica de dónde sale.
 *  - «Ajustar a mano» permite cambiar las cifras, comprobando que calorías y gramos cuadren.
 *  - Se guarda con PUT /nutritionGoal: es un único objeto, no una lista.
 */
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { MACROS, NUTRITION_OPTIONS as O } from '../dominio/catalogo.js';
import { calculateGoal, KCAL_PER_GRAM, kcalFromMacros, MIN_KCAL } from '../logica/nutricion.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { nutrition } from '../servicios/nutricion.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, icon } = ui;
const r = validation.rules;

const HELP = {
  activity: {
    sedentario: 'Casi todo el día sentado y sin entrenar',
    ligero: 'Entrenas de 1 a 3 días por semana',
    moderado: 'Entrenas de 3 a 5 días por semana',
    alto: 'Entrenas 6 o 7 días, o tu trabajo es físico'
  },
  goal: {
    musculo: 'Un poco más de lo que gastas', fuerza: 'Casi lo mismo que gastas, con más proteína',
    grasa: 'Algo menos de lo que gastas, sin pasar hambre', mantener: 'Lo mismo que gastas'
  }
};

const profileSchema = {
  sex: [r.required('Elige una opción'), r.oneOf(Object.keys(O.sex))],
  age: [r.required('Escribe tu edad'), r.custom(v => Number.isInteger(Number(v)) && v >= 18 && v <= 80 ? null : 'La fórmula es solo para adultos: entre 18 y 80 años')],
  weight: [r.required('Escribe tu peso'), r.number(30, 250, { unit: 'kg' })],
  height: [r.required('Escribe tu altura'), r.number(120, 230, { integer: true, unit: 'cm' })],
  activity: [r.required('Elige tu actividad'), r.oneOf(Object.keys(O.activity))],
  goal: [r.required('Elige un objetivo'), r.oneOf(Object.keys(O.goal))]
};
const manualSchema = {
  kcal: [r.required('Escribe las calorías'), r.number(0, 6000, { integer: true, unit: 'kcal' }),
    r.custom((v, d) => Number(v) < MIN_KCAL[d.sex] ? 'Por debajo de ' + num(MIN_KCAL[d.sex]) + ' kcal hace falta que lo lleve un profesional' : null)],
  protein: [r.required('Escribe la proteína'), r.number(20, 400, { integer: true, unit: 'g' })],
  carbs: [r.required('Escribe los hidratos'), r.number(0, 900, { integer: true, unit: 'g' })],
  fat: [r.required('Escribe la grasa'), r.number(20, 300, { integer: true, unit: 'g' }),
    r.custom((v, d) => {
      const sum = kcalFromMacros({ protein: Number(d.protein), carbs: Number(d.carbs), fat: Number(v) });
      return Math.abs(sum - d.kcal) > d.kcal * 0.05 ? 'Con esos gramos salen ' + num(sum) + ' kcal, no ' + num(d.kcal) + ': cambia los gramos o las calorías' : null;
    })]
};

function radioCards(name, options, help) {
  return '<div class="choice-grid">' + Object.entries(options).map(([k, v]) =>
    '<label class="choice card-choice"><input type="radio" name="' + name + '" value="' + k + '"><span><b>' + esc(v) +
    (help ? '<small>' + esc(help[k]) + '</small>' : '') + '</b></span></label>').join('') + '</div>';
}

function numberField(name, label, attrs, unit) {
  return `<div class="field" data-field="${name}">
    <label for="o-${name}">${label}</label>
    <div class="unit-input"><input class="input" id="o-${name}" name="${name}" type="number" ${attrs} autocomplete="off"><span aria-hidden="true">${unit}</span></div>
    <p class="field-error" id="err-${name}" hidden></p>
  </div>`;
}

const FORM_HTML = `
  <form class="goal-layout" id="goal-form" novalidate>
    <div class="form">
      <fieldset class="field" data-field="sex">
        <legend>Sexo <span class="muted small">(la fórmula solo tiene estas dos variantes)</span></legend>
        ${radioCards('sex', O.sex)}
        <p class="field-error" id="err-sex" hidden></p>
      </fieldset>
      <div class="form-grid three">
        ${numberField('age', 'Edad', 'inputmode="numeric" min="18" max="80" step="1"', 'años')}
        ${numberField('weight', 'Peso', 'inputmode="decimal" min="30" max="250" step="any"', 'kg')}
        ${numberField('height', 'Altura', 'inputmode="numeric" min="120" max="230" step="1"', 'cm')}
      </div>
      <fieldset class="field" data-field="activity">
        <legend>Actividad</legend>
        ${radioCards('activity', O.activity, HELP.activity)}
        <p class="field-error" id="err-activity" hidden></p>
      </fieldset>
      <fieldset class="field" data-field="goal">
        <legend>Objetivo</legend>
        ${radioCards('goal', O.goal, HELP.goal)}
        <p class="field-error" id="err-goal" hidden></p>
      </fieldset>
    </div>

    <section class="board goal-result" aria-label="Resultado"><div class="board-in form">
      <div id="result"></div>
      <label class="switch"><input type="checkbox" name="manual" id="manual"><span>Ajustar a mano</span></label>
      <fieldset class="field" id="manual-box" hidden disabled>
        <legend class="sr-only">Objetivo a mano</legend>
        <div class="form-grid two">
          ${numberField('kcal', 'Calorías', 'inputmode="numeric" min="1200" max="6000" step="10"', 'kcal')}
          ${numberField('protein', 'Proteína', 'inputmode="numeric" min="20" max="400" step="5"', 'g')}
          ${numberField('carbs', 'Hidratos', 'inputmode="numeric" min="0" max="900" step="5"', 'g')}
          ${numberField('fat', 'Grasa', 'inputmode="numeric" min="20" max="300" step="5"', 'g')}
        </div>
      </fieldset>
      <p class="muted small">Es un cálculo orientativo para adultos sanos. No sustituye a un médico ni a un dietista: consúltalos si estás embarazada, tienes alguna enfermedad o has tenido problemas con la comida.</p>
      </div>
      <button class="tray" type="submit"><span>Guardar objetivo</span></button>
    </section>
  </form>`;

/** Explicación del resultado, paso a paso. */
function resultHTML(plan, goalKey, manual) {
  const diff = plan.kcal - plan.maintenance;
  const share = key => Math.round(plan[key] * KCAL_PER_GRAM[key] / plan.kcal * 100);
  return `
    <p class="muted">${manual ? 'El cálculo, como referencia' : 'Te tocan al día'}</p>
    <p class="goal-kcal"><b class="big-n">${num(plan.kcal)}</b> kcal</p>
    <div class="goal-split" aria-hidden="true">${Object.entries(MACROS).map(([key, m]) => '<span class="' + m.cls + '" style="flex:' + share(key) + '"></span>').join('')}</div>
    <ul class="goal-macros">${Object.entries(MACROS).map(([key, m]) =>
      '<li class="' + m.cls + '"><i class="dot-m"></i>' + m.label + '<b class="row-n">' + num(plan[key]) + ' g</b><span class="muted small">' + share(key) + ' %</span></li>').join('')}</ul>
    <ol class="goal-why">
      <li>En reposo gastas unas <b>${num(plan.resting)} kcal</b>.</li>
      <li>Con tu actividad, unas <b>${num(plan.maintenance)} kcal</b> al día.</li>
      <li>${diff === 0 ? 'No se suma ni se resta nada.' : 'Para «' + esc(O.goal[goalKey].toLowerCase()) + '» se ' + (diff > 0 ? 'suman' : 'restan') + ' <b>' + num(Math.abs(diff)) + ' kcal</b>: en teoría, ' + (diff > 0 ? '+' : '−') + Math.abs(plan.weeklyKg).toLocaleString('es-ES') + ' kg por semana.'}</li>
    </ol>
    ${plan.notes.map(n => '<p class="note">' + icon('info') + '<span>' + esc(n) + '</span></p>').join('')}`;
}

function render(view) {
  let alive = true;
  ui.setTopbar('');
  view.innerHTML = `
    ${subnav.html('nutricion', '#/nutricion/objetivo')}
    <section class="page-head">
      <div>
        <h1>Tu objetivo</h1>
        <p class="muted">Cuántas calorías y macros te tocan al día según tu cuerpo, lo que te mueves y lo que buscas.</p>
      </div>
    </section>
    <div id="content"></div>`;
  const content = view.querySelector('#content');

  function draw(saved, lastWeight) {
    content.innerHTML = FORM_HTML;
    const form = content.querySelector('#goal-form');
    const result = content.querySelector('#result');
    const manualBox = content.querySelector('#manual-box');
    const generator = store.getProfile() || {}; // lo que se escribió en el generador de rutinas, si se usó
    const start = Object.assign({ goal: generator.goal || 'mantener', weight: generator.weight, height: generator.height }, saved);
    if (lastWeight) start.weight = lastWeight.kg; // el peso más reciente que se haya apuntado
    forms.fill(form, start);
    forms.liveClear(form);

    /** Recalcula con lo que haya escrito, sin marcar errores todavía. */
    function update() {
      const data = forms.read(form);
      const ready = !Object.keys(validation.validate(data, profileSchema)).length;
      const plan = ready ? calculateGoal(toProfile(data)) : null;
      result.innerHTML = plan
        ? resultHTML(plan, data.goal, data.manual)
        : '<p class="muted">Rellena tus datos y aquí verás cuántas calorías te tocan.</p>';
      return plan;
    }

    /** Muestra u oculta las cifras a mano, partiendo de las calculadas. */
    function toggleManual(on) {
      manualBox.hidden = manualBox.disabled = !on;
      const plan = update();
      if (on && plan && !form.kcal.value) forms.fill(form, { kcal: plan.kcal, protein: plan.protein, carbs: plan.carbs, fat: plan.fat });
    }

    form.addEventListener('input', () => { update(); ui.setLeaveGuard(modal.confirmLeave); });
    form.addEventListener('change', e => { if (e.target.name === 'height' && forms.toCm(e.target)) update(); });
    form.manual.addEventListener('change', () => toggleManual(form.manual.checked));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const manual = form.manual.checked;
      const data = forms.submit(form, manual ? Object.assign({}, profileSchema, manualSchema) : profileSchema);
      if (!data) return;
      const profile = toProfile(data);
      const source = manual ? data : calculateGoal(profile);
      const goal = Object.assign(profile, { kcal: Number(source.kcal), protein: Number(source.protein), carbs: Number(source.carbs), fat: Number(source.fat), manual });
      forms.setBusy(form, true);
      try {
        await nutrition.saveGoal(goal);
        ui.setLeaveGuard(null);
        toast.show('Objetivo guardado: ' + num(goal.kcal) + ' kcal al día', 'ok');
        location.hash = '#/nutricion';
      } catch (err) {
        toast.show('No se ha podido guardar: ' + err.message, 'error');
      } finally {
        forms.setBusy(form, false);
      }
    });
    toggleManual(!!start.manual);
  }

  async function load() {
    tabla.state(content, 'loading', 'Cargando tu objetivo…');
    try {
      const [goal, weights] = await Promise.all([nutrition.goal(), nutrition.weights()]);
      if (alive) draw(goal || {}, weights[weights.length - 1]);
    } catch (err) {
      if (alive) tabla.state(content, 'error', 'No se ha podido cargar tu objetivo: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
    }
  }
  content.addEventListener('click', e => { if (e.target.closest('[data-retry]')) load(); });

  load();
  return () => { alive = false; };
}

/** Datos del formulario (texto) → perfil con números para la fórmula. */
function toProfile(data) {
  return { sex: data.sex, age: Number(data.age), weight: Number(data.weight), height: Number(data.height), activity: data.activity, goal: data.goal };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'nutricion';
export const titulo = 'Objetivo de nutrición';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
