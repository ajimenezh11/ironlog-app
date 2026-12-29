/**
 * paginas/rangos.js
 * Tus rangos (#/progreso/rangos): el global en la pizarra, con su disco; el cuerpo pintado con el rango de cada
 * músculo y, al abrir un músculo, los ejercicios de los que sale y la marca que hace falta para subir.
 */
import { badge } from '../componentes/insignia.js';
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { toast } from '../componentes/toast.js';
import { ASSISTED, TIERS } from '../dominio/marcas.js';
import { body as body3d } from '../escenas3d/cuerpo.js';
import { rankPlate } from '../escenas3d/disco.js';
import { three } from '../escenas3d/escenario.js';
import { listText } from '../logica/generador.js';
import { nextMark } from '../logica/rangos.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { ranks } from '../servicios/rangos.js';
import { validation } from '../servicios/validaciones.js';
import { kgText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const HERE = '#/progreso/rangos';
const COLOR = Object.fromEntries(TIERS.map(t => [t.key, t.color]));
const label = m => ui.muscleLabel(m);
const pointsText = n => n + (n === 1 ? ' punto' : ' puntos');

/** Una marca escrita como se diría: «82,5 kg × 8», «12 repeticiones», «+10 kg × 6», «90 s». */
function markText({ kg, reps }, ex) {
  if (ex.unit === 'seg') return reps + ' s';
  if (ASSISTED.includes(ex.id)) return kg ? reps + ' con ' + kgText(kg) + ' kg de ayuda' : reps + ' sin ayuda';
  if (!kg) return reps + (reps === 1 ? ' repetición' : ' repeticiones');
  return (ex.equipment === 'Peso corporal' ? '+' : '') + kgText(kg) + ' kg × ' + reps;
}

/** Lo que se lleva de la división y lo que falta para la siguiente. */
const barHTML = rank => '<span class="thin-bar" aria-hidden="true"><i style="width:' + Math.round(rank.progress * 100) + '%"></i></span>';

function boardHTML(all) {
  const { global, measured, missing, muscles } = all;
  if (!measured.length) return `
    <section class="board" aria-label="Tu rango">
      <div class="board-in"><h1>Aún no tienes rango</h1><p class="today-text">Guarda un entrenamiento y verás aquí el rango de cada músculo que hayas trabajado, del Hierro al Iridio.</p></div>
      <a class="tray" href="#/"><span>Ver qué toca hoy</span></a>
    </section>`;
  const names = missing.map(m => label(m).toLowerCase());
  const best = measured[0], last = measured[measured.length - 1];
  return `
    <section class="board rank-board" aria-label="Tu rango global">
      <div class="board-in">
        <h1>${esc(global.label)}</h1>
        <p class="today-text">Tu rango global: la media de los ocho músculos.${names.length ? ' Aún no has medido ' + esc(listText(names)) + ', y cuentan como cero.' : ''}</p>
        ${three.webglAvailable() ? '<div class="rank-plate" id="plate" aria-hidden="true"></div>' : '<div class="rank-plate flat">' + badge(global) + '</div>'}
        ${barHTML(global)}
        <p class="rank-goal"><b>${pointsText(global.points)}</b><span>${global.next ? 'te faltan ' + global.left + ' para ' + esc(global.next) : 'no hay más arriba'}</span></p>
        ${measured.length > 1 ? `<div class="stats two">
          <div class="stat"><p class="stat-n">${esc(label(best))}</p><p class="stat-l">el más alto, ${esc(muscles[best].label)}</p></div>
          <div class="stat"><p class="stat-n">${esc(label(last))}</p><p class="stat-l">el más bajo, ${esc(muscles[last].label)}</p></div>
        </div>` : ''}
      </div>
      <a class="tray" href="#/progreso/clasificacion"><span>Clasificación</span><small>Compárate con los demás</small></a>
    </section>`;
}

function exerciseHTML(rank, body) {
  const ex = store.getExercise(rank.id);
  const next = nextMark(rank, ex, body, ex.equipment === 'Mancuernas' ? 1 : store.state.settings.increment);
  return `<li>${badge(rank)}<div><p><b>${esc(rank.name)}</b> <span class="muted">${esc(rank.label)}</span></p>
    <p class="muted small">${esc(markText(rank.best, ex))}. ${next ? 'Sube a ' + esc(rank.next) + ' con <b>' + esc(markText(next, ex)) + '</b>' : 'Ya no se puede subir más'}</p></div></li>`;
}

function muscleHTML(m, rank, body) {
  if (!rank) return `<li class="rank-item off">${badge(null)}<div><b>${esc(label(m))}</b><p class="muted small">Sin medir. Haz un ejercicio de ${esc(label(m).toLowerCase())} y aparecerá aquí</p></div></li>`;
  const alone = rank.exercises.length === 1;
  return `<li><details class="rank-item" data-muscle="${m}">
    <summary>${badge(rank)}<span class="ri-name"><b>${esc(label(m))}</b><small>${esc(rank.label)}</small></span>${barHTML(rank)}<span class="row-n">${rank.points}</span></summary>
    <div><p class="small">${rank.next ? 'Te faltan ' + rank.left + ' para ' + esc(rank.next) + '. ' : ''}${alone ? 'Con un segundo ejercicio de ' + esc(label(m).toLowerCase()) + ' puede subir más.' : 'Es la media de tus dos mejores ejercicios.'}</p>
      <ul class="rank-exercises">${rank.exercises.map(e => exerciseHTML(e, body)).join('')}</ul></div>
  </details></li>`;
}

const HINT = '<p class="muted small">Toca un músculo para ver de dónde sale su rango.</p>';
const HOW = `
  <ul class="dots">
    <li><b>Cada ejercicio:</b> tu mejor serie, comparada con la de referencia de alguien de tu peso y tu sexo. Más de 15 repeticiones cuentan como 15.</li>
    <li><b>Cada músculo:</b> la media de tus dos mejores ejercicios. Con uno solo cuenta el 85 %.</li>
    <li><b>El global:</b> la media de los ocho músculos. Los que no has medido cuentan cero.</li>
    <li><b>No baja por descansar:</b> siempre cuenta tu mejor marca. Sí cambia si cambia tu peso.</li>
  </ul>
  <p class="muted small">Es orientativo. En press banca, a Oro llega más o menos la mitad de la gente de 20 a 29 años a la que se midió en un estudio, y a Platino, una de cada cuatro personas. En los demás ejercicios la referencia es una estimación. Los ejercicios que creas tú no dan rango.</p>`;

/** Los dos datos que hacen falta para comparar. */
const bodyFields = ({ sex, weight }) => `
  <fieldset class="field" data-field="sex"><legend>Con qué marcas te comparo</legend>
    <div class="choice-grid two">${[['hombre', 'De hombres'], ['mujer', 'De mujeres']].map(([value, text]) => '<label class="choice card-choice"><input type="radio" name="sex" value="' + value + '"' + (sex === value ? ' checked' : '') + '><span><b>' + text + '</b></span></label>').join('')}</div>
    <p class="field-error" id="err-sex" hidden></p></fieldset>
  <div class="field" data-field="weight"><label for="b-weight">Tu peso</label>
    <div class="unit-input"><input class="input" id="b-weight" name="weight" type="number" inputmode="decimal" min="30" max="250" step="0.1" value="${weight || ''}"><span>kg</span></div>
    <p class="field-error" id="err-weight" hidden></p></div>`;
const r = validation.rules;
const BODY = { sex: [r.required('Elige una de las dos')], weight: [r.required('Escribe tu peso'), r.number(30, 250, { unit: 'kg' })] };

function render(view) {
  let alive = true, cleanups = [];
  ui.setTopbar('');
  view.innerHTML = subnav.html('progreso', HERE) + '<div id="ranks"><div class="table-state loading" role="status"><span class="spinner" aria-hidden="true"></span><p>Calculando tus rangos…</p></div></div>';
  const root = view.querySelector('#ranks');
  const clear = () => { cleanups.forEach(fn => fn()); cleanups = []; };

  async function saveBody(form, before) {
    const data = forms.submit(form, BODY);
    if (!data) return false;
    const weight = Number(data.weight);
    forms.setBusy(form, true);
    try {
      await ranks.saveBody({ sex: data.sex, weight: weight === before.weight ? 0 : weight });
      return true;
    } catch (err) {
      forms.setBusy(form, false);
      toast.show('No se ha podido guardar: ' + err.message, 'error');
      return false;
    }
  }

  function showForm(body) {
    root.innerHTML = `
      <form class="board" id="body-form" novalidate aria-label="Datos para los rangos">
        <div class="board-in"><h1>Tus rangos</h1><p class="today-text">Cada músculo tiene un rango según lo que levantas, del Hierro al Iridio. Para que sea justo necesito dos datos.</p>
          <div class="form">${bodyFields(body)}</div></div>
        <button class="tray" type="submit">Ver mis rangos</button>
      </form>`;
    const form = root.querySelector('form');
    forms.liveClear(form);
    form.addEventListener('submit', async e => { e.preventDefault(); if (await saveBody(form, body)) start(); });
  }

  /** Cambiar el peso o las marcas con las que se compara. */
  function editBody(body) {
    const dialog = modal.open({ title: 'Con qué te comparo', bodyHTML: '<form novalidate><div class="form">' + bodyFields(body) + '</div><div class="modal-actions"><button class="btn ghost" type="button" data-a="no">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div></form>' });
    const form = dialog.el.querySelector('form');
    forms.liveClear(form);
    form.querySelector('[data-a=no]').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async e => { e.preventDefault(); if (await saveBody(form, body)) { dialog.close(); start(); } });
  }

  function show({ body, all }) {
    const { measured, missing, muscles, global } = all;
    root.innerHTML = `
      ${boardHTML(all)}
      ${measured.length ? `
      <section class="body-card" aria-labelledby="t-body">
        <div class="section-head"><h2 id="t-body">Tus músculos</h2></div>
        ${three.webglAvailable() ? '<div class="body3d-stage" id="body3d"></div><div class="muscle-info" id="info" aria-live="polite">' + HINT + '</div>' : ''}
        <ul class="rank-list">${[...measured, ...missing].map(m => muscleHTML(m, muscles[m], body)).join('')}</ul>
      </section>` : ''}
      <section aria-labelledby="t-ladder">
        <div class="section-head"><h2 id="t-ladder">De Hierro a Iridio</h2></div>
        <ul class="rank-ladder">${TIERS.map(t => '<li' + (measured.length && global.tier === t.key ? ' class="now"' : '') + '>' + badge({ tier: t.key }) + esc(t.name) + '</li>').join('')}</ul>
        <details class="fold"><summary>Cómo se calcula</summary><div>${HOW}</div></details>
        <p class="muted small">Te comparo con marcas de ${body.sex === 'mujer' ? 'mujeres' : 'hombres'} de ${kgText(body.weight)} kg. <button class="link-btn" type="button" id="edit-body">Cambiar</button></p>
      </section>`;
    root.querySelector('#edit-body').addEventListener('click', () => editBody(body));
    if (!measured.length) return;

    const plate = root.querySelector('#plate'), stage = root.querySelector('#body3d'), info = root.querySelector('#info');
    if (plate) cleanups.push(rankPlate.mount(plate, global));
    const boxes = Object.fromEntries([...root.querySelectorAll('details[data-muscle]')].map(d => [d.dataset.muscle, d]));

    function showMuscle(m) {
      const rank = m && muscles[m];
      info.innerHTML = !m ? HINT
        : `<div class="mi-row">${badge(rank)}<div class="mi-main"><p class="mi-name">${esc(label(m))}</p><p class="muted small">${rank ? esc(rank.label) + ', ' + pointsText(rank.points) : 'Sin medir'}</p></div>
          ${rank ? '<button class="btn sm" type="button" data-open="' + m + '">Ver ejercicios</button>' : ''}</div>`;
    }
    if (stage) {
      info.addEventListener('click', e => {
        const button = e.target.closest('[data-open]');
        if (!button) return;
        const box = boxes[button.dataset.open];
        box.open = true;
        box.scrollIntoView({ block: 'center', behavior: three.reducedMotion ? 'auto' : 'smooth' });
        box.querySelector('summary').focus({ preventScroll: true });
      });
      const scene = body3d.mount(stage, Object.fromEntries(measured.map(m => [m, { color: COLOR[muscles[m].tier] }])), showMuscle);
      cleanups.push(() => scene.dispose());
      Object.values(boxes).forEach(box => box.addEventListener('toggle', () => { if (box.open) scene.select(box.dataset.muscle); }));
    }
  }

  async function start() {
    try {
      const result = await ranks.load();
      if (!alive) return;
      clear();
      if (result.all) show(result); else showForm(result.body);
    } catch (err) {
      if (!alive) return;
      root.innerHTML = '<div class="card empty" role="alert"><p>' + icon('aviso') + ' No se han podido calcular tus rangos: ' + esc(err.message) + '</p></div>';
    }
  }
  start();
  return () => { alive = false; clear(); };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'progreso';
export const titulo = 'Rangos';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
