/**
 * paginas/ejercicio-editar.js
 * Alta (#/ejercicios/nuevo) y edición (#/ejercicios/:id) de un ejercicio del catálogo.
 * Campos: nombre, músculo y zona, material, dificultad, tipo, patrón de movimiento, en qué se mide,
 * zonas que carga y cómo se hace.
 * En el alta se puede rellenar el formulario desde la API pública de wger.
 */
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { toast } from '../componentes/toast.js';
import { DIFFICULTY, EQUIPMENT, MUSCLES, PATTERNS, STRESS_ZONES, UNITS, ZONES } from '../dominio/catalogo.js';
import { env } from '../environment.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { validation } from '../servicios/validaciones.js';
import { wger } from '../servicios/wger.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const KINDS = { compuesto: 'Compuesto (varias articulaciones)', aislamiento: 'Aislamiento (un músculo)' };

function schema(selfId) {
  const r = validation.rules;
  return {
    name: [r.required('Escribe el nombre del ejercicio'), r.minLength(3), r.maxLength(50),
      r.custom(v => store.exerciseList().some(x => String(x.id) !== String(selfId) && x.name.toLowerCase() === String(v).toLowerCase())
        ? 'Ya existe un ejercicio con ese nombre' : null)],
    muscle: [r.required('Elige el grupo muscular'), r.oneOf(Object.keys(MUSCLES))],
    equipment: [r.required('Elige el material'), r.oneOf(EQUIPMENT)],
    kind: [r.required('Elige el tipo de ejercicio'), r.oneOf(Object.keys(KINDS))],
    pattern: [r.required('Elige el patrón de movimiento'), r.oneOf(Object.keys(PATTERNS)),
      r.custom((v, d) => d.kind === 'aislamiento' && !['aislamiento', 'core'].includes(v) ? 'Un ejercicio de aislamiento debe tener patrón «Aislamiento» o «Core»' : null)],
    difficulty: [r.required('Elige la dificultad'), r.oneOf(Object.keys(DIFFICULTY))],
    zone: [r.custom((v, d) => !v || (ZONES[v] && ZONES[v].muscle === d.muscle) ? null : 'Esa zona no es de ese músculo')],
    unit: [r.required('Elige en qué se mide'), r.oneOf(Object.keys(UNITS))],
    cue: [r.maxLength(200)],
    stress: [r.custom(v => (v || []).every(z => z in STRESS_ZONES) ? null : 'Zona no válida')]
  };
}

function renderForm(view, params) {
  const isNew = params.id === null;
  const ex = isNew ? null : store.getExercise(params.id);
  ui.setTopbar('');
  if (!isNew && !ex) {
    view.innerHTML = '<div class="card empty"><p>Este ejercicio no existe o se ha eliminado.</p><a class="btn primary sm" href="#/ejercicios">Ver el catálogo</a></div>';
    return;
  }

  view.innerHTML = `
    ${subnav.html('rutinas', '#/ejercicios')}
    <section class="page-head">
      <div>
        <h1 class="h-sm">${isNew ? 'Ejercicio nuevo' : esc(ex.name)}</h1>
      </div>
      ${isNew && env.EXTERNAL_APIS ? '<div class="head-actions"><button class="btn ghost" id="wger" type="button">' + icon('buscar') + ' Buscar en wger</button></div>' : ''}
    </section>

    <form class="form" id="ex-form" novalidate>
      <div class="form-grid">
        <div class="field span2" data-field="name">
          <label for="e-name">Nombre <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="e-name" name="name" maxlength="70" required autocomplete="off" placeholder="Ej.: Press banca inclinado">
          <p class="field-error" id="err-name" hidden></p>
        </div>
        <div class="field" data-field="muscle">
          <label for="e-muscle">Grupo muscular <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="e-muscle" name="muscle" required>
            <option value="">Elige…</option>
            ${Object.entries(MUSCLES).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-muscle" hidden></p>
        </div>
        <div class="field" data-field="zone">
          <label for="e-zone">Zona del músculo <span class="muted small">(opcional)</span></label>
          <select class="input" id="e-zone" name="zone"></select>
          <p class="field-error" id="err-zone" hidden></p>
        </div>
        <div class="field" data-field="equipment">
          <label for="e-eq">Material <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="e-eq" name="equipment" required>
            <option value="">Elige…</option>
            ${EQUIPMENT.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-equipment" hidden></p>
        </div>
        <div class="field" data-field="difficulty">
          <label for="e-dif">Dificultad técnica <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="e-dif" name="difficulty" required>
            ${Object.entries(DIFFICULTY).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-difficulty" hidden></p>
        </div>
        <div class="field" data-field="unit">
          <label for="e-unit">Cada serie se mide en <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="e-unit" name="unit" required>
            ${Object.entries(UNITS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-unit" hidden></p>
        </div>
        <fieldset class="field span2" data-field="kind">
          <legend>Tipo <span class="req" aria-hidden="true">*</span></legend>
          <div class="choice-row">
            ${Object.entries(KINDS).map(([k, v]) => '<label class="choice"><input type="radio" name="kind" value="' + k + '"><span>' + esc(v) + '</span></label>').join('')}
          </div>
          <p class="field-error" id="err-kind" hidden></p>
        </fieldset>
        <div class="field span2" data-field="pattern">
          <label for="e-pat">Patrón de movimiento <span class="req" aria-hidden="true">*</span></label>
          <select class="input" id="e-pat" name="pattern" required>
            <option value="">Elige…</option>
            ${Object.entries(PATTERNS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
          </select>
          <p class="field-error" id="err-pattern" hidden></p>
        </div>
        <fieldset class="field span3" data-field="stress">
          <legend>Zonas que carga <span class="muted small">(opcional)</span></legend>
          <div class="choice-row">
            ${Object.entries(STRESS_ZONES).map(([k, v]) => '<label class="choice"><input type="checkbox" name="stress" value="' + k + '" data-multi><span>' + esc(v) + '</span></label>').join('')}
          </div>
          <p class="field-error" id="err-stress" hidden></p>
        </fieldset>
        <div class="field span3" data-field="cue">
          <label for="e-cue">Cómo se hace <span class="muted small">(opcional)</span></label>
          <textarea class="input" id="e-cue" name="cue" rows="2" maxlength="240" placeholder="Ej.: baja la barra hasta el pecho con los codos a 45 grados"></textarea>
          <p class="field-error" id="err-cue" hidden></p>
        </div>
      </div>
      <p class="muted small">Con estos datos se eligen los ejercicios de un plan: los compuestos van primero, los difíciles no se proponen a principiantes y se evita lo que cargue una zona que quieras cuidar.</p>
      <div class="form-actions">
        <a class="btn ghost" href="#/ejercicios">Cancelar</a>
        <button class="btn primary" type="submit">${isNew ? 'Crear ejercicio' : 'Guardar cambios'}</button>
      </div>
    </form>`;

  const form = view.querySelector('#ex-form');
  // La lista de zonas depende del músculo elegido
  function fillZones(muscle) {
    form.zone.innerHTML = '<option value="">Sin indicar</option>' + Object.entries(ZONES).filter(([, z]) => z.muscle === muscle).map(([k, z]) => '<option value="' + k + '">' + esc(z.label.charAt(0).toUpperCase() + z.label.slice(1)) + '</option>').join('');
  }
  fillZones(ex && ex.muscle);
  form.muscle.addEventListener('change', () => fillZones(form.muscle.value));
  forms.fill(form, ex ? { unit: 'reps', stress: [], zone: '', cue: '', ...ex, difficulty: String(ex.difficulty || 2) } : { difficulty: '2', unit: 'reps' });
  forms.liveClear(form);
  form.addEventListener('input', () => ui.setLeaveGuard(modal.confirmLeave));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = forms.submit(form, schema(ex && ex.id));
    if (!data) return;
    forms.setBusy(form, true);
    try {
      const fields = { name: data.name, muscle: data.muscle, equipment: data.equipment, kind: data.kind,
        pattern: data.pattern, difficulty: Number(data.difficulty), stress: data.stress || [], zone: data.zone, unit: data.unit, cue: data.cue };
      if (isNew) await store.createExercise(Object.assign(fields, { source: form.dataset.source || 'propio' }));
      else await store.updateExercise(ex.id, Object.assign({}, ex, fields));
      ui.setLeaveGuard(null);
      toast.show(isNew ? 'Ejercicio creado' : 'Cambios guardados', 'ok');
      location.hash = '#/ejercicios';
    } catch (err) {
      forms.setBusy(form, false);
      toast.show(err.status === 404 ? 'Este ejercicio ya no existe en el servidor' : 'No se ha podido guardar: ' + err.message, 'error');
    }
  });

  const wgerBtn = view.querySelector('#wger');
  if (wgerBtn) wgerBtn.addEventListener('click', () => openWger(form));
  // Al elegir «Aislamiento» se propone el patrón correspondiente
  form.addEventListener('change', e => {
    if (e.target.name === 'kind' && e.target.value === 'aislamiento' && !['aislamiento', 'core'].includes(form.pattern.value)) {
      form.pattern.value = form.muscle.value === 'abdominales' ? 'core' : 'aislamiento';
    }
  });
  if (isNew && window.matchMedia('(hover: hover)').matches) form.name.focus();
}

/** Modal para buscar en wger y rellenar el formulario con el resultado elegido. */
function openWger(form) {
  const m = modal.open({
    title: 'Buscar en wger',
    wide: true,
    bodyHTML: `
      <p class="muted small">Base de datos pública de ejercicios. Al elegir uno se rellena el formulario; revísalo antes de guardar.</p>
      <input class="input" id="wq" type="search" placeholder="Ej.: curl, squat, press…" autocomplete="off" aria-label="Buscar en wger">
      <p class="muted small" id="wstatus" role="status"></p>
      <ul class="results" id="wres"></ul>
      <div class="modal-actions"><button class="btn ghost" data-close>Cerrar</button></div>`
  });
  const q = m.el.querySelector('#wq');
  const status = m.el.querySelector('#wstatus');
  const list = m.el.querySelector('#wres');
  let found = [], timer = null, token = 0;

  async function run() {
    const my = ++token;
    status.textContent = 'Buscando en wger…';
    try {
      found = await wger.searchExercises(q.value, '');
      if (my !== token) return;
      status.textContent = found.length + ' resultados';
      list.innerHTML = found.map((r, i) => `
        <li class="result">
          ${r.image ? '<img src="' + esc(r.image) + '" alt="" loading="lazy">' : '<span class="result-ph" aria-hidden="true">' + esc(r.name.charAt(0)) + '</span>'}
          <div><p class="result-name">${esc(r.name)}${r.inSpanish ? '' : ' <span class="tag">En inglés</span>'}</p>
          <p class="muted small">${esc(ui.muscleLabel(r.muscle))}. ${esc(r.equipment)}</p></div>
          <button class="btn primary sm" data-pick="${i}">Usar</button>
        </li>`).join('') || '<li class="muted">Sin resultados.</li>';
    } catch (err) {
      if (my !== token) return;
      status.textContent = err.message + '. Puedes rellenar el formulario a mano.';
      list.innerHTML = '';
    }
  }
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });
  m.el.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) { clearTimeout(timer); m.close(); return; }
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const r = found[+b.dataset.pick];
    forms.fill(form, { name: r.name.slice(0, 50), muscle: r.muscle, equipment: r.equipmentGuess || '' });
    form.muscle.dispatchEvent(new Event('change')); // cambia las zonas que se pueden elegir
    form.dataset.source = 'wger';
    clearTimeout(timer);
    m.close();
    toast.show('Datos copiados de wger: revisa el material y el tipo', 'ok');
  });
  q.focus();
  run();
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'rutinas';
export const titulo = 'Ejercicio';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return renderForm(contenedor, params);
}
