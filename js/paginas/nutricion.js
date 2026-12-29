/**
 * paginas/nutricion.js
 * Diario de comidas de un día (#/nutricion y #/nutricion/dia/:fecha):
 *  - en la pizarra, el día, su semana y el resumen: anillos 3D (o SVG si no hay WebGL), lo que
 *    queda, los macros y el botón para apuntar la comida que toca;
 *  - las cinco comidas con sus alimentos: añadir, cambiar la cantidad, borrar
 *    y repetir lo que se comió el día anterior.
 *
 * Con una sola petición se traen los apuntes de la semana y del día anterior.
 * Después de cada cambio se actualiza la lista en memoria con lo que responde la
 * API y se vuelve a pintar solo lo que ha cambiado.
 */
import { rings } from '../componentes/anillos.js';
import { quantity } from '../componentes/cantidad.js';
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { MACROS, MEAL_PHRASES, MEALS } from '../dominio/catalogo.js';
import { rings3d } from '../escenas3d/anillos.js';
import { three } from '../escenas3d/escenario.js';
import { macrosFor, mealForHour, totals, totalsByDay } from '../logica/nutricion.js';
import { store } from '../servicios/datos.js';
import { nutrition } from '../servicios/nutricion.js';
import { addDays, dayTitle, isDay, isoDay, toDate, weekOf } from '../utilidades/fechas.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, icon } = ui;
const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const dayLink = date => date === isoDay() ? '#/nutricion' : '#/nutricion/dia/' + date;

function render(view, params) {
  const date = params.date || isoDay();
  ui.setTopbar('');
  if (!isDay(date)) {
    view.innerHTML = '<div class="card empty"><p>Esa fecha no existe.</p><a class="btn sm" href="#/nutricion">Ir a hoy</a></div>';
    return null;
  }

  const week = weekOf(date);
  const before = addDays(date, -1);
  let entries = [];   // apuntes de la semana y del día anterior
  let goal = null;
  let scene = null;
  let alive = true;   // pasa a false al salir de la página: evita pintar con una respuesta tardía

  // Título: «Hoy» y debajo «lunes, 28 de diciembre», o «sábado» y debajo «19 de diciembre»
  const [heading, rest] = dayTitle(date).split(', ');
  const longDate = toDate(date).toLocaleDateString('es-ES', { weekday: rest ? undefined : 'long', day: 'numeric', month: 'long' });
  view.innerHTML = `
    ${subnav.html('nutricion', '#/nutricion')}
    <div class="diary">
      <section class="board day-board" aria-label="Resumen del día">
        <div class="board-in">
          <div class="day-head">
            <a class="btn-icon quiet" href="${dayLink(before)}" aria-label="Día anterior">${icon('anterior')}</a>
            <div>
              <h1>${esc(heading)}</h1>
              <label class="day-pick">${esc(longDate)}<input type="date" id="pick" value="${date}" aria-label="Ir a otro día"></label>
            </div>
            <a class="btn-icon quiet" href="${dayLink(addDays(date, 1))}" aria-label="Día siguiente">${icon('siguiente')}</a>
          </div>
          <nav class="week" id="week" aria-label="Días de esta semana"></nav>
          <div id="summary"></div>
        </div>
        <a class="tray" id="add" href="#/nutricion" hidden></a>
      </section>
      <div class="meals" id="meals"></div>
    </div>`;

  const summary = view.querySelector('#summary'), meals = view.querySelector('#meals');
  view.querySelector('#pick').addEventListener('change', e => { if (isDay(e.target.value)) location.hash = dayLink(e.target.value); });

  const ofDay = () => entries.filter(e => e.date === date);
  const ofMeal = (meal, day = date) => entries.filter(e => e.date === day && e.meal === meal);

  async function load() {
    tabla.state(meals, 'loading', 'Cargando tu diario…');
    try {
      const from = before < week[0] ? before : week[0];
      [goal, entries] = await Promise.all([nutrition.goal(), nutrition.mealsBetween(from, week[6])]);
    } catch (err) {
      if (alive) tabla.state(meals, 'error', 'No se ha podido cargar el diario: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
      return;
    }
    if (!alive) return;
    summary.innerHTML = `
      <div class="day-summary">
        <div class="day-rings"><div class="rings-stage" id="rings"></div><div class="rings-center" id="center"></div></div>
        <div id="facts"></div>
      </div>
      <p class="day-note" id="note"></p>`;
    meals.innerHTML = Object.keys(MEALS).map(meal => '<section class="meal" data-meal="' + meal + '"></section>').join('');
    if (goal && three.webglAvailable()) scene = rings3d.mount(summary.querySelector('#rings'), rings.forDay(totals(ofDay()), goal));
    drawWeek();
    drawSummary();
    Object.keys(MEALS).forEach(drawMeal);
  }

  /** Semana: cada día es un enlace con un aro que indica cuánto se llenó el objetivo. */
  function drawWeek() {
    view.querySelector('#week').innerHTML = totalsByDay(entries, week).map((d, i) => {
      const pct = goal ? Math.min(100, d.kcal / goal.kcal * 100) : 0;
      const label = toDate(d.date).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + (d.count ? num(d.kcal) + ' kcal' : 'sin apuntes');
      return `<a class="wday ${d.date === isoDay() ? 'today' : ''}" href="${dayLink(d.date)}" style="--p:${pct}%" aria-label="${esc(label)}" ${d.date === date ? 'aria-current="date"' : ''}>
        <span aria-hidden="true">${LETTERS[i]}</span><b aria-hidden="true">${toDate(d.date).getDate()}</b></a>`;
    }).join('');
  }

  /** La comida que toca apuntar: hoy, la de esta hora; otro día, la primera que esté vacía. */
  const nextMeal = () => (date === isoDay() ? mealForHour(new Date().getHours()) : Object.keys(MEALS).find(m => !ofMeal(m).length) || 'cena');

  function drawSummary() {
    const total = totals(ofDay());
    const facts = summary.querySelector('#facts'), note = summary.querySelector('#note');
    const session = store.state.sessions.filter(s => isoDay(s.date) === date).pop();
    const trained = session ? ' Entrenaste ' + esc(session.routineName || 'este día') + '.' : '';
    const add = view.querySelector('#add');
    add.hidden = false;
    add.href = '#/nutricion/anadir/' + date + '/' + nextMeal();
    add.innerHTML = '<span>Añadir ' + MEAL_PHRASES[nextMeal()] + '</span>';

    summary.querySelector('.day-summary').classList.toggle('no-goal', !goal);
    if (!goal) { // sin objetivo no hay con qué comparar: los anillos no dicen nada
      facts.innerHTML = '<p class="day-kcal"><b class="big-n">' + num(total.kcal) + '</b> kcal apuntadas</p>' + rings.macroBars(total, null);
      note.innerHTML = '<a href="#/nutricion/objetivo">Calcula tu objetivo</a> para ver cuánto te queda cada día.' + trained;
      return;
    }
    const left = goal.kcal - total.kcal;
    summary.querySelector('#center').innerHTML = '<p class="big-n">' + num(Math.abs(left)) + '</p><p class="small">' + (left >= 0 ? 'te quedan' : 'de más') + '</p>';
    facts.innerHTML = rings.macroBars(total, goal);
    note.innerHTML = 'Llevas <b>' + num(total.kcal) + '</b> de ' + num(goal.kcal) + ' kcal.' + trained;
    if (scene) scene.update(rings.forDay(total, goal));
    else summary.querySelector('#rings').innerHTML = rings.svg(rings.forDay(total, goal));
  }

  function drawMeal(meal) {
    const list = ofMeal(meal);
    const previous = list.length ? [] : ofMeal(meal, before);
    const sum = totals(list);
    meals.querySelector('[data-meal="' + meal + '"]').innerHTML = `
      <header class="meal-head">
        <h2>${esc(MEALS[meal])}</h2>
        ${list.length ? '<p class="row-n">' + num(sum.kcal) + ' <span class="muted">kcal</span></p>' : ''}
        <a class="btn-icon" href="#/nutricion/anadir/${date}/${meal}" aria-label="Añadir ${esc(MEAL_PHRASES[meal])}" title="Añadir ${esc(MEAL_PHRASES[meal])}">${icon('mas')}</a>
      </header>
      ${list.length ? '<ul class="entries">' + list.map(entryHTML).join('') + '</ul>' : '<p class="muted small">Nada apuntado.</p>'}
      ${previous.length ? '<button class="chip-btn repeat" type="button" data-repeat="' + meal + '">' + icon('repetir') + ' Repetir lo del día anterior: ' + num(totals(previous).kcal) + ' kcal</button>' : ''}`;
  }

  function entryHTML(e) {
    const macros = Object.entries(MACROS).map(([key, m]) => m.short + '\u00a0' + num(e[key])).join(', ');
    return `<li>
      <button class="entry" data-edit="${esc(e.id)}">
        <span class="entry-name"><span class="sr-only">Cambiar </span>${esc(e.name)}</span>
        <span class="muted small">${ui.dec(e.grams)} g. ${macros}</span>
        <b class="row-n entry-kcal">${num(e.kcal)}<span class="sr-only"> kcal</span></b>
      </button>
      <button class="btn-icon quiet" data-del="${esc(e.id)}" aria-label="Borrar ${esc(e.name)}">${icon('borrar')}</button>
    </li>`;
  }

  /** Vuelve a pintar lo que depende de los apuntes del día. */
  function refresh(...names) {
    drawWeek();
    drawSummary();
    new Set(names).forEach(drawMeal);
  }

  /** Alimento de un apunte. Si ya se borró del catálogo (404), se calcula desde el propio apunte. */
  async function foodOf(entry) {
    try {
      return await nutrition.getFood(entry.foodId);
    } catch (err) {
      if (err.status !== 404) throw err;
      const per100 = v => v * 100 / entry.grams;
      return { name: entry.name, kcal: per100(entry.kcal), protein: per100(entry.protein), carbs: per100(entry.carbs), fat: per100(entry.fat) };
    }
  }

  async function edit(entry) {
    const food = await foodOf(entry);
    const result = await quantity.open({ food, grams: entry.grams, meal: entry.meal, okLabel: 'Guardar' });
    if (!result) return;
    const saved = await nutrition.updateMeal(entry.id, Object.assign(result, macrosFor(food, result.grams)));
    entries = entries.map(e => e.id === saved.id ? saved : e);
    refresh(entry.meal, saved.meal);
    toast.show('Apunte actualizado', 'ok');
  }

  async function remove(entry) {
    const ok = await modal.confirm('Borrar del diario', '¿Borrar «' + entry.name + '» (' + ui.dec(entry.grams) + ' g) de ' + MEALS[entry.meal].toLowerCase() + '?', 'Borrar', true);
    if (!ok) return;
    await nutrition.deleteMeal(entry.id);
    entries = entries.filter(e => e.id !== entry.id);
    refresh(entry.meal);
    toast.show('Borrado del diario', 'ok');
  }

  /** Copia en este día los alimentos que había en la misma comida el día anterior. */
  async function repeat(meal) {
    for (const e of ofMeal(meal, before)) {
      const { foodId, name, grams, kcal, protein, carbs, fat } = e;
      entries.push(await nutrition.addMeal({ date, meal, foodId, name, grams, kcal, protein, carbs, fat }));
    }
    refresh(meal);
    toast.show(MEALS[meal] + ' copiada del día anterior', 'ok');
  }

  meals.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || button.disabled) return;
    if ('retry' in button.dataset) { load(); return; }
    const find = id => entries.find(x => String(x.id) === id);
    button.disabled = true; // evita un doble clic mientras se guarda
    try {
      if (button.dataset.edit) await edit(find(button.dataset.edit));
      if (button.dataset.del) await remove(find(button.dataset.del));
      if (button.dataset.repeat) await repeat(button.dataset.repeat);
    } catch (err) {
      toast.show('No se ha podido guardar el cambio: ' + err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  load();
  return () => { alive = false; if (scene) scene.dispose(); };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'nutricion';
export const titulo = 'Diario de comidas';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
