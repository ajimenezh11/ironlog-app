/**
 * paginas/nutricion-anadir.js
 * Añadir alimentos a una comida (#/nutricion/anadir/:fecha/:comida).
 *
 * Sin escribir nada se ven los favoritos y lo último que se ha comido, que es lo que
 * más se repite. Al escribir se busca en el catálogo propio (API de IronLog). Si no
 * está, el mismo texto se puede buscar en Open Food Facts, y también se puede buscar
 * por código de barras, a mano o con la cámara si el navegador lo permite.
 *
 * Un producto de Open Food Facts se guarda primero en el catálogo (POST /foods) y
 * después en el diario (POST /meals): la próxima vez ya aparece como propio.
 */
import { quantity } from '../componentes/cantidad.js';
import { barcodeScanner } from '../componentes/escaner.js';
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { MACROS, MEAL_PHRASES, MEALS } from '../dominio/catalogo.js';
import { env } from '../environment.js';
import { macrosFor, totals, validBarcode } from '../logica/nutricion.js';
import { forms } from '../servicios/formularios.js';
import { nutrition } from '../servicios/nutricion.js';
import { openFoodFacts } from '../servicios/openfoodfacts.js';
import { validation } from '../servicios/validaciones.js';
import { dayTitle, isDay, isoDay } from '../utilidades/fechas.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, dec, icon } = ui;
const MAX_RESULTS = 12;

function render(view, { date, meal }) {
  ui.setTopbar('');
  if (!isDay(date) || !(meal in MEALS)) {
    view.innerHTML = '<div class="card empty"><p>Esa dirección no es válida.</p><a class="btn sm" href="#/nutricion">Ir al diario</a></div>';
    return null;
  }

  const dayHash = date === isoDay() ? '#/nutricion' : '#/nutricion/dia/' + date;
  const lists = {};        // grupo → alimentos que se están mostrando, para saber cuál se ha pulsado
  let added = [];          // lo que ya hay apuntado ese día
  let token = 0, debounce = null, alive = true;

  view.innerHTML = `
    ${subnav.html('nutricion', '#/nutricion')}
    <section class="board food-board" aria-label="Buscar un alimento">
      <form class="board-in" id="search" role="search" novalidate>
        <h1 class="h-sm">Añadir ${esc(MEAL_PHRASES[meal])}</h1>
        <p class="muted day-of">${esc(dayTitle(date))}</p>
        <label class="sr-only" for="s-text">¿Qué has comido?</label>
        <input class="big-search" id="s-text" name="text" type="search" maxlength="60" placeholder="¿Qué has comido?" autocomplete="off" enterkeyhint="search">
      </form>
      <button class="tray" type="button" id="barcode"><span>Leer código de barras</span><span class="tray-ico">${icon('barras')}</span></button>
    </section>

    <div id="results"></div>
    <p class="muted small">¿No está? <a href="#/alimentos/nuevo">Crea un alimento nuevo</a> con los datos de su etiqueta.</p>
    <div class="savebar" id="mealbar"></div>`;

  const form = view.querySelector('#search');
  const results = view.querySelector('#results');

  /** Fila de un alimento. `last` son los gramos de la última vez: el botón + los repite sin preguntar. */
  function rowHTML(group, food, i, last) {
    const info = last ? num(macrosFor(food, last).kcal) + ' kcal, ' + dec(last) + ' g' : num(food.kcal) + ' kcal por 100 g';
    const macros = Object.entries(MACROS).map(([key, m]) => m.short + '\u00a0' + dec(food[key])).join(', ');
    return `<li class="food-row">
      <button class="food-main" data-open="${group}:${i}">
        <span class="entry-name">${esc(food.name)}${food.brand ? ' <span class="muted">' + esc(food.brand) + '</span>' : ''}</span>
        <span class="muted small">${info}${last ? '' : '. ' + macros}</span>
      </button>
      <button class="btn-icon" data-${last ? 'quick' : 'open'}="${group}:${i}" aria-label="Añadir ${esc(food.name)}${last ? ', ' + dec(last) + ' gramos' : ''}">${icon('mas')}</button>
    </li>`;
  }

  function groupHTML(group, title, foods, note) {
    lists[group] = foods;
    return `<section class="food-group"><h2>${esc(title)}</h2>${note ? '<p class="muted small">' + note + '</p>' : ''}
      <ul class="foods">${foods.map((f, i) => rowHTML(group, f, i, f.lastGrams)).join('')}</ul></section>`;
  }

  // ---------- Pantalla inicial: recientes y favoritos ----------
  async function showStart() {
    const my = ++token;
    tabla.state(results, 'loading', 'Cargando tus alimentos…');
    try {
      const [recent, favorites] = await Promise.all([nutrition.recentMeals(8), nutrition.favorites()]);
      if (my !== token) return;
      // Un apunte guarda los totales de su cantidad: se pasan a valores por 100 g
      const recentFoods = recent.map(m => ({
        id: m.foodId, name: m.name, lastGrams: m.grams,
        kcal: m.kcal * 100 / m.grams, protein: m.protein * 100 / m.grams, carbs: m.carbs * 100 / m.grams, fat: m.fat * 100 / m.grams
      }));
      results.innerHTML =
        (recentFoods.length ? groupHTML('recent', 'Lo último que has comido', recentFoods, 'El botón + repite la misma cantidad.') : '') +
        (favorites.length ? groupHTML('favorites', 'Favoritos', favorites) : '') ||
        '<p class="table-state">Escribe el nombre de un alimento para empezar.</p>';
    } catch (err) {
      if (my === token) showError(err, 'start');
    }
  }

  // ---------- Búsqueda ----------
  async function search() {
    const text = form.text.value.trim();
    if (!text) { showStart(); return; }
    if (validBarcode(text)) { searchBarcode(text); return; }
    const my = ++token;
    tabla.state(results, 'loading', 'Buscando…');
    try {
      const { rows, total } = await nutrition.pageFoods({ text, size: MAX_RESULTS });
      if (my !== token) return;
      results.innerHTML =
        (rows.length
          ? groupHTML('own', 'Tu catálogo', rows, total > rows.length ? 'Se ven ' + rows.length + ' de ' + total + ': escribe algo más para afinar.' : '')
          : '<p class="table-state">En tu catálogo no hay nada con «' + esc(text) + '».</p>') +
        (!env.EXTERNAL_APIS ? '' : `<div class="off-cta"><p>¿Es un producto envasado? Búscalo en <b>Open Food Facts</b>, una base de datos pública.</p>
          <button class="btn sm" id="off">${icon('buscar')} Buscar «${esc(text)}»</button></div>
        <div id="off-results"></div>`);
    } catch (err) {
      if (my === token) showError(err, 'search');
    }
  }

  /** Solo se consulta al pulsar el botón: la API pide no buscar con cada tecla. */
  async function searchOff() {
    const text = form.text.value.trim();
    const box = results.querySelector('#off-results');
    const my = token;
    tabla.state(box, 'loading', 'Buscando en Open Food Facts…');
    try {
      const products = await openFoodFacts.search(text);
      if (my !== token || !alive) return;
      if (!products.length) { tabla.state(box, 'empty', 'Open Food Facts no tiene productos con «' + text + '».'); return; }
      box.innerHTML = groupHTML('off', 'Open Food Facts', products, 'Datos de <a href="https://es.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> (licencia ODbL). Los suben usuarios: compáralos con la etiqueta.');
      results.querySelector('.off-cta').remove();
    } catch (err) {
      if (my === token) tabla.state(box, 'error', err.message + '. Puedes crear el alimento a mano.', '<button class="btn ghost sm" id="off">Reintentar</button>');
    }
  }

  /** Primero en el catálogo propio y, si no está, en Open Food Facts. */
  async function searchBarcode(code) {
    const my = ++token;
    tabla.state(results, 'loading', 'Buscando el código ' + code + '…');
    try {
      const own = await nutrition.foodByBarcode(code);
      const food = own || (env.EXTERNAL_APIS ? await openFoodFacts.byBarcode(code) : null);
      if (my !== token) return;
      if (!food) {
        tabla.state(results, 'empty', 'No hay ningún producto con el código ' + code + '.', '<a class="btn sm" href="#/alimentos/nuevo">Crearlo a mano</a>');
        return;
      }
      results.innerHTML = groupHTML(own ? 'own' : 'off', own ? 'Tu catálogo' : 'Open Food Facts', [food]);
      openFood(own ? 'own' : 'off', 0);
    } catch (err) {
      if (my === token) showError(err, 'barcode');
    }
  }

  function showError(err, retry) {
    tabla.state(results, 'error', 'No se ha podido buscar: ' + err.message, '<button class="btn ghost sm" data-retry="' + retry + '">Reintentar</button>');
  }

  // ---------- Código de barras ----------
  function askBarcode() {
    const canScan = barcodeScanner.supported();
    const m = modal.open({
      title: 'Código de barras',
      onClose: code => { barcodeScanner.stop(); if (code) { form.text.value = code; searchBarcode(code); } },
      bodyHTML: `
        ${canScan ? '<div class="scanner" id="scanner"><button class="btn primary" type="button" id="scan">' + icon('camara') + ' Escanear con la cámara</button></div>' : ''}
        <form class="form" id="code-form" novalidate>
          <div class="field" data-field="code">
            <label for="c-code">${canScan ? 'O escribe los números' : 'Escribe los números que hay debajo de las barras'}</label>
            <input class="input" id="c-code" name="code" inputmode="numeric" maxlength="14" placeholder="Ej.: 8480000205599" autocomplete="off" spellcheck="false">
            <p class="field-error" id="err-code" hidden></p>
          </div>
          <div class="modal-actions">
            <button class="btn ghost" type="button" data-cancel>Cancelar</button>
            <button class="btn primary" type="submit">Buscar</button>
          </div>
        </form>`
    });
    const codeForm = m.el.querySelector('#code-form');
    const r = validation.rules;
    const schema = { code: [r.required('Escribe el código'), r.custom(v => /^\d+$/.test(v) ? null : 'Solo números, sin espacios'), r.custom(v => validBarcode(v) ? null : 'Ese código no es válido: revisa que no falte ni sobre ningún número')] };
    forms.liveClear(codeForm);
    codeForm.addEventListener('submit', e => {
      e.preventDefault();
      const data = forms.submit(codeForm, schema);
      if (data) m.close(data.code);
    });
    m.el.addEventListener('click', async e => {
      if (e.target.closest('[data-cancel]')) m.close(null);
      if (!e.target.closest('#scan')) return;
      try {
        m.close(await barcodeScanner.scan(m.el.querySelector('#scanner'), validBarcode));
      } catch (err) {
        m.el.querySelector('#scanner').innerHTML = '<p class="muted small">' + esc(err.message) + ' Escribe el código.</p>';
      }
    });
    if (!canScan) codeForm.code.focus();
  }

  // ---------- Añadir ----------
  async function openFood(group, i) {
    const food = lists[group][i];
    const result = await quantity.open({ food, grams: food.lastGrams, meal, okLabel: 'Añadir' });
    if (result) await save(food, result.grams, result.meal);
  }

  /** Guarda el apunte. Un producto de Open Food Facts entra antes en el catálogo propio. */
  async function save(food, grams, toMeal) {
    let foodId = food.id;
    if (!foodId) {
      const existing = await nutrition.foodByBarcode(food.barcode);
      const own = existing || await nutrition.createFood(Object.assign({ group: 'envasados', serving: 100, servingLabel: '', favorite: false }, food));
      foodId = food.id = own.id;
    }
    const entry = await nutrition.addMeal(Object.assign({ date, meal: toMeal, foodId, name: food.name, grams }, macrosFor(food, grams)));
    added.push(entry);
    drawBar();
    ui.haptic(15);
    toast.show('Añadido ' + MEAL_PHRASES[toMeal] + ': ' + food.name + ' (' + num(entry.kcal) + ' kcal)', 'ok');
  }

  /** Barra fija con lo que lleva la comida, para saber por dónde se va al añadir varias cosas. */
  function drawBar() {
    const own = added.filter(e => e.meal === meal);
    const summary = own.length ? '<b>' + num(totals(own).kcal) + ' kcal</b> con ' + own.length + (own.length === 1 ? ' alimento' : ' alimentos') : 'nada apuntado todavía';
    view.querySelector('#mealbar').innerHTML = '<span>' + esc(MEALS[meal]) + ': ' + summary + '</span><a class="btn ' + (own.length ? 'primary' : 'ghost') + ' sm" href="' + dayHash + '">Ver diario</a>';
  }

  // ---------- Eventos ----------
  form.text.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(search, 300); });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(debounce); search(); });
  view.querySelector('#barcode').addEventListener('click', askBarcode);
  results.addEventListener('click', async e => {
    const button = e.target.closest('button');
    if (!button || button.disabled) return;
    if (button.id === 'off') { searchOff(); return; }
    if (button.dataset.retry) { form.text.value.trim() ? search() : showStart(); return; }
    const [group, i] = (button.dataset.quick || button.dataset.open || '').split(':');
    if (!group) return;
    button.disabled = true;
    try {
      if (button.dataset.quick) { const food = lists[group][i]; await save(food, food.lastGrams, meal); }
      else await openFood(group, i);
    } catch (err) {
      toast.show('No se ha podido añadir: ' + err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });

  showStart();
  drawBar();
  // En el ordenador se puede escribir directamente; en el móvil no, para no abrir el teclado sin pedirlo
  if (window.matchMedia('(hover: hover)').matches) form.text.focus();
  nutrition.mealsBetween(date, date).then(list => { if (alive) { added = list; drawBar(); } }).catch(() => { /* la barra se queda a cero: no impide añadir */ });
  return () => { alive = false; token++; clearTimeout(debounce); barcodeScanner.stop(); };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'nutricion';
export const titulo = 'Añadir alimento';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
