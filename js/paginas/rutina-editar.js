/**
 * paginas/rutina-editar.js
 * Alta (#/rutinas/nueva) y edición (#/rutina/:id) de una rutina.
 *  - Formulario de datos: nombre, día y notas, validados junto a cada campo.
 *  - Editor de ejercicios: ordenar con drag & drop (o ↑ ↓), series/reps/descanso, unir dos en
 *    una superserie y añadir ejercicios del catálogo propio (entidad Ejercicios).
 *  - "Guardar cambios" envía la rutina completa con PUT; el alta usa POST.
 */
import { exerciseSheet, whereText } from '../componentes/ficha-ejercicio.js';
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { toast } from '../componentes/toast.js';
import { WEEK_DAYS } from '../dominio/catalogo.js';
import { sessionMinutes } from '../logica/generador.js';
import { blocks, pairWithNext, tidyGroups, unpair } from '../logica/sesion.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const LIMITS = { sets: [1, 10], reps: [1, 300], repsMax: [1, 300], rest: [0, 600] };

function schema(selfId) {
  const r = validation.rules;
  return {
    name: [r.required('Ponle un nombre a la rutina'), r.minLength(2), r.maxLength(40),
      r.custom(v => store.state.routines.some(x => String(x.id) !== String(selfId) && x.name.toLowerCase() === String(v).toLowerCase())
        ? 'Ya tienes una rutina con ese nombre' : null)],
    day: [r.oneOf([''].concat(WEEK_DAYS), 'Elige un día de la lista')],
    notes: [r.maxLength(200)]
  };
}

function metaFormHTML(isNew) {
  return `
    <form class="form" id="meta" novalidate>
      <div class="form-grid">
        <div class="field span2" data-field="name">
          <label for="r-name">Nombre <span class="req" aria-hidden="true">*</span></label>
          <input class="input" id="r-name" name="name" maxlength="60" required placeholder="Ej.: Pecho y tríceps" autocomplete="off">
          <p class="field-error" id="err-name" hidden></p>
        </div>
        <div class="field" data-field="day">
          <label for="r-day">Día de la semana</label>
          <select class="input" id="r-day" name="day">
            <option value="">Sin día fijo</option>
            ${WEEK_DAYS.map(d => '<option value="' + d + '">' + d + '</option>').join('')}
          </select>
          <p class="field-error" id="err-day" hidden></p>
        </div>
        <div class="field span3" data-field="notes">
          <label for="r-notes">Notas <span class="muted small">(opcional)</span></label>
          <textarea class="input" id="r-notes" name="notes" rows="2" maxlength="240" placeholder="Ej.: calentar 10 min en la cinta"></textarea>
          <p class="field-error" id="err-notes" hidden></p>
        </div>
      </div>
      ${isNew ? `<div class="form-actions">
        <a class="btn ghost" href="#/rutinas">Cancelar</a>
        <button class="btn primary" type="submit">Crear y añadir ejercicios</button>
      </div>` : ''}
    </form>`;
}

// ---------- Alta ----------
function renderNew(view) {
  ui.setTopbar('');
  view.innerHTML = `
    ${subnav.html('rutinas', '#/rutinas')}
    <section class="page-head"><div><h1>Rutina nueva</h1><p class="muted">Ponle nombre y luego añades los ejercicios. Si prefieres que te la hagan, <a class="link" href="#/generador">crea un plan</a>.</p></div></section>
    ${metaFormHTML(true)}`;
  const form = view.querySelector('#meta');
  forms.liveClear(form);
  form.addEventListener('input', () => ui.setLeaveGuard(modal.confirmLeave));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = forms.submit(form, schema(null));
    if (!data) return;
    forms.setBusy(form, true);
    try {
      const saved = await store.createRoutine({ name: data.name, day: data.day, notes: data.notes, generated: false, items: [] });
      ui.setLeaveGuard(null);
      toast.show('Rutina creada. Ahora añade ejercicios', 'ok');
      location.hash = '#/rutina/' + saved.id;
    } catch (err) {
      forms.setBusy(form, false);
      toast.show('No se ha podido crear: ' + err.message, 'error');
    }
  });
  if (window.matchMedia('(hover: hover)').matches) form.name.focus();
}

// ---------- Edición ----------
function render(view, params) {
  if (params.id === null) return renderNew(view);
  ui.setTopbar('');
  view.innerHTML = '<div class="table-state loading" role="status"><span class="spinner" aria-hidden="true"></span><p>Cargando rutina…</p></div>';
  let alive = true;

  store.fetchRoutine(params.id).then(r => { if (alive) draw(r); }).catch(err => {
    if (!alive) return;
    view.innerHTML = err.status === 404
      ? '<div class="card empty"><h1 class="h-sm">Esta rutina no existe</h1><p>Puede que la hayas eliminado.</p><a class="btn primary sm" href="#/rutinas">Ver mis rutinas</a></div>'
      : '<div class="card empty" role="alert"><p>No se ha podido cargar la rutina: ' + esc(err.message) + '</p><a class="btn ghost sm" href="#/rutinas">Volver</a></div>';
  });

  function draw(routine) {
    const exById = new Map(store.exerciseList().map(e => [String(e.id), e]));
    let dirty = false;
    view.innerHTML = `
      ${subnav.html('rutinas', '#/rutinas')}
      <section class="page-head">
        <div>
          <h1 class="h-sm" id="title">${esc(routine.name)}</h1>
          <p class="muted" id="totals"></p>
        </div>
        <div class="head-actions">
          <a class="btn primary" href="#/entrenar/${esc(routine.id)}" id="train">Entrenar</a>
          <button class="btn danger-ghost" id="delete">Eliminar</button>
        </div>
      </section>

      <details class="fold" id="meta-fold"><summary>Nombre, día y notas</summary><div>${metaFormHTML(false)}</div></details>
      <p class="muted small hint" id="hint">Arrastra para cambiar el orden o usa los botones de subir y bajar.</p>
      <ul class="sortable" id="items"></ul>
      <button class="btn" type="button" id="add">${icon('mas')} Añadir ejercicio</button>

      <div class="savebar" id="savebar">
        <span class="muted small" id="save-state">Sin cambios</span>
        <button class="btn primary" id="save">Guardar cambios</button>
      </div>
    `;

    const form = view.querySelector('#meta');
    forms.fill(form, { name: routine.name, day: routine.day || '', notes: routine.notes || '' });
    forms.liveClear(form);
    const list = view.querySelector('#items');
    const saveState = view.querySelector('#save-state');
    const savebar = view.querySelector('#savebar');

    function markDirty() {
      dirty = true;
      ui.setLeaveGuard(modal.confirmLeave);
      saveState.textContent = 'Cambios sin guardar';
      savebar.classList.add('dirty');
    }
    form.addEventListener('input', markDirty);

    /** Qué va detrás de este ejercicio: el botón para unirlo con el siguiente o la superserie que ya forma. */
    function linkHTML(i, group) {
      const it = routine.items[i];
      if (group.length > 1) return i === group[0] ? '<p class="item-pair"><b>Superserie</b> <button class="item-link" type="button" data-unpair>Separar</button></p>' : '';
      const next = routine.items[i + 1];
      return next && !next.group && !it.group ? '<button class="item-link" type="button" data-pair>Unir con el siguiente en superserie</button>' : '';
    }

    function drawItems() {
      const { items } = routine;
      const n = items.length;
      view.querySelector('#hint').hidden = n < 2;
      view.querySelector('#train').hidden = !n;
      view.querySelector('#add').classList.toggle('primary', !n);
      view.querySelector('#totals').textContent = n ? n + (n === 1 ? ' ejercicio, ' : ' ejercicios, ') + items.reduce((sum, it) => sum + it.sets, 0) + ' series, unos ' + sessionMinutes(items, exById, 0) + ' minutos' : 'Todavía sin ejercicios.';
      if (!n) {
        list.innerHTML = '<li class="empty muted">Añade el primero con el botón de abajo.</li>';
        return;
      }
      list.innerHTML = blocks(items).map(group => group.map((i, at) => {
        const it = items[i], ex = store.getExercise(it.exId), name = ex ? ex.name : 'Ejercicio eliminado';
        const seconds = !!ex && ex.unit === 'seg';
        return `
        <li class="item ${group.length > 1 ? 'pair ' + (at < group.length - 1 ? 'paired' : '') : ''}" draggable="true" data-i="${i}">
          <span class="grip" aria-hidden="true">${icon('mover')}</span>
          <div class="item-body">
            <h2 class="item-name">${ex ? '<button class="cell-title as-link" type="button" data-info>' + esc(name) + '</button>' : esc(name)}</h2>
            ${ex ? '<p class="muted small">' + esc(whereText(ex)) + '</p>' : ''}
            <div class="item-fields">
              <label>Series<input class="input xs" type="number" min="1" max="10" step="1" value="${esc(it.sets)}" data-f="sets"></label>
              <label>${seconds ? 'Segundos' : 'Reps.'}<input class="input xs" type="number" min="1" max="300" step="1" value="${esc(it.reps)}" data-f="reps"></label>
              <label>Hasta<input class="input xs" type="number" min="1" max="300" step="1" value="${esc(it.repsMax || it.reps)}" data-f="repsMax"></label>
              <label>Descanso (s)<input class="input xs" type="number" min="0" max="600" step="15" value="${esc(it.rest)}" data-f="rest"></label>
            </div>
            <p class="field-error" hidden></p>
            ${linkHTML(i, group)}
          </div>
          <div class="item-tools">
            <button class="btn-icon quiet" type="button" data-move="-1" aria-label="Subir ${esc(name)}" ${i === 0 ? 'disabled' : ''}>${icon('subir')}</button>
            <button class="btn-icon quiet" type="button" data-move="1" aria-label="Bajar ${esc(name)}" ${i === n - 1 ? 'disabled' : ''}>${icon('bajar')}</button>
            <button class="btn-icon quiet" type="button" data-remove aria-label="Quitar ${esc(name)}">${icon('cerrar')}</button>
          </div>
        </li>`;
      }).join('')).join('');
    }

    /** Tras cambiar el orden o las superseries: se arreglan las letras y se vuelve a pintar. */
    function changed() {
      tidyGroups(routine.items);
      markDirty();
      drawItems();
    }

    /** Comprueba series/reps/descanso; marca el campo y devuelve el texto del error o null. */
    function checkField(input) {
      const f = input.dataset.f;
      const v = Number(input.value);
      const [min, max] = LIMITS[f];
      let err = input.value === '' || !Number.isInteger(v) || v < min || v > max ? 'Entre ' + min + ' y ' + max + ' (número entero)' : null;
      if (!err && f === 'repsMax') {
        const reps = Number(input.closest('.item').querySelector('[data-f="reps"]').value);
        if (v < reps) err = 'no puede ser menor que las repeticiones mínimas';
      }
      const box = input.closest('.item-body').querySelector('.field-error');
      input.toggleAttribute('aria-invalid', !!err);
      input.classList.toggle('invalid', !!err);
      if (err) { box.textContent = labelFor(f) + ': ' + err; box.hidden = false; }
      else if (!input.closest('.item').querySelector('.invalid')) box.hidden = true;
      return err;
    }
    const labelFor = f => ({ sets: 'Series', reps: 'Repeticiones', repsMax: 'Hasta', rest: 'Descanso' }[f]);

    list.addEventListener('input', e => {
      const input = e.target.closest('input[data-f]');
      if (!input) return;
      const i = +input.closest('.item').dataset.i;
      if (!checkField(input)) routine.items[i][input.dataset.f] = Number(input.value);
      // Al cambiar el mínimo se vuelve a comprobar el máximo del rango
      if (input.dataset.f === 'reps') {
        const maxInput = input.closest('.item').querySelector('[data-f="repsMax"]');
        if (!checkField(maxInput)) routine.items[i].repsMax = Number(maxInput.value);
      }
      markDirty();
    });

    list.addEventListener('click', e => {
      const li = e.target.closest('.item');
      if (!li) return;
      const i = +li.dataset.i;
      const mv = e.target.closest('[data-move]');
      if (mv) {
        const j = i + Number(mv.dataset.move);
        if (j < 0 || j >= routine.items.length) return;
        [routine.items[i], routine.items[j]] = [routine.items[j], routine.items[i]];
        changed();
        const btn = list.querySelector('[data-i="' + j + '"] [data-move="' + mv.dataset.move + '"]');
        if (btn && !btn.disabled) btn.focus();
      }
      if (e.target.closest('[data-remove]')) { routine.items.splice(i, 1); changed(); }
      if (e.target.closest('[data-pair]')) { pairWithNext(routine.items, i); changed(); }
      if (e.target.closest('[data-unpair]')) { unpair(routine.items, i); changed(); }
      if (e.target.closest('[data-info]')) exerciseSheet.open({ ex: store.getExercise(routine.items[i].exId), why: routine.items[i].why });
    });

    // ---- Drag & drop nativo de HTML5 ----
    let dragFrom = null;
    list.addEventListener('dragstart', e => {
      const li = e.target.closest('.item');
      if (!li) return;
      dragFrom = +li.dataset.i;
      li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragFrom));
    });
    list.addEventListener('dragover', e => {
      e.preventDefault();
      const li = e.target.closest('.item');
      list.querySelectorAll('.drop-target').forEach(n => n.classList.remove('drop-target'));
      if (li && +li.dataset.i !== dragFrom) li.classList.add('drop-target');
    });
    list.addEventListener('drop', e => {
      e.preventDefault();
      const li = e.target.closest('.item');
      if (!li || dragFrom === null) return;
      const to = +li.dataset.i;
      if (to !== dragFrom) {
        const [moved] = routine.items.splice(dragFrom, 1);
        routine.items.splice(to, 0, moved);
        changed();
      } else drawItems();
      dragFrom = null;
    });
    list.addEventListener('dragend', () => {
      dragFrom = null;
      list.querySelectorAll('.dragging,.drop-target').forEach(n => n.classList.remove('dragging', 'drop-target'));
    });

    // ---- Añadir del catálogo propio (ya descargado de la API) ----
    view.querySelector('#add').addEventListener('click', () => exerciseSheet.search({
      title: 'Añadir ejercicio',
      onPick: ex => {
        const compound = ex.kind === 'compuesto', seconds = ex.unit === 'seg';
        routine.items.push({ exId: ex.id, sets: 3, reps: seconds ? 30 : compound ? 6 : 10, repsMax: seconds ? 45 : compound ? 10 : 15, rest: compound ? 120 : 75 });
        changed();
        toast.show('Añadido: ' + ex.name + '. Recuerda guardar', 'ok');
      }
    }));

    // ---- Guardar (PUT) ----
    const saveBtn = view.querySelector('#save');
    /** Devuelve si se ha podido guardar. */
    async function save() {
      const data = forms.submit(form, schema(routine.id));
      if (!data) { view.querySelector('#meta-fold').open = true; toast.show('Revisa los datos de la rutina', 'error'); return false; }
      const bad = Array.from(list.querySelectorAll('input[data-f]')).filter(i => checkField(i));
      if (bad.length) { bad[0].focus(); toast.show('Hay valores de series no válidos', 'error'); return false; }
      const payload = Object.assign({}, routine, { name: data.name, day: data.day, notes: data.notes });
      saveBtn.disabled = true;
      saveBtn.textContent = 'Guardando…';
      try {
        const saved = await store.updateRoutine(payload);
        Object.assign(routine, saved);
        dirty = false;
        ui.setLeaveGuard(null);
        view.querySelector('#title').textContent = saved.name;
        saveState.textContent = 'Guardado';
        savebar.classList.remove('dirty');
        toast.show('Rutina guardada', 'ok');
        return true;
      } catch (err) {
        toast.show(err.status === 404 ? 'Esta rutina ya no existe en el servidor' : 'No se ha podido guardar: ' + err.message, 'error');
        return false;
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Guardar cambios';
      }
    }
    saveBtn.addEventListener('click', save);

    view.querySelector('#train').addEventListener('click', async e => {
      if (!dirty) return;
      e.preventDefault(); // con cambios sin guardar, primero se guardan
      if (await save()) location.hash = '#/entrenar/' + routine.id;
    });

    view.querySelector('#delete').addEventListener('click', async () => {
      const ok = await modal.confirm('Eliminar rutina', '¿Seguro que quieres eliminar «' + routine.name + '»? Tu historial de entrenamientos se conserva.', 'Eliminar', true);
      if (!ok) return;
      try {
        await store.deleteRoutine(routine.id);
        ui.setLeaveGuard(null);
        const draft = store.getDraft();
        if (draft && String(draft.routineId) === String(routine.id)) store.clearDraft();
        toast.show('Rutina eliminada', 'ok');
        location.hash = '#/rutinas';
      } catch (err) {
        toast.show('No se ha podido eliminar: ' + err.message, 'error');
      }
    });

    drawItems();
  }

  return () => { alive = false; };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'rutinas';
export const titulo = 'Rutina';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
