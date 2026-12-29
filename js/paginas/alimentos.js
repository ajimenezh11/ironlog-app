/**
 * paginas/alimentos.js
 * Listado del catálogo de alimentos (#/alimentos): tabla con filtros por nombre,
 * grupo y origen, paginación en la API, favoritos y acciones Editar / Eliminar.
 * El formulario está en alimento-editar.js.
 */
import { modal } from '../componentes/modal.js';
import { paginador } from '../componentes/paginador.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { FOOD_GROUPS, FOOD_SOURCES } from '../dominio/catalogo.js';
import { env } from '../environment.js';
import { nutrition } from '../servicios/nutricion.js';
import { ui } from '../utilidades/ui.js';

const { esc, dec, num, icon } = ui;
const EMPTY = { page: 1, text: '', group: '', source: '' };
// El filtro y la página se recuerdan al volver al listado
const memo = Object.assign({}, EMPTY);

const options = list => Object.entries(list).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('');

function starHTML(food) {
  return '<button class="btn-icon star ' + (food.favorite ? 'on' : '') + '" data-fav="' + esc(food.id) + '" aria-pressed="' + !!food.favorite + '" aria-label="Favorito: ' + esc(food.name) + '">' + icon('estrella') + '</button>';
}

function render(view) {
  ui.setTopbar('');
  let token = 0, debounce = null;
  let rows = [];

  view.innerHTML = `
    ${subnav.html('nutricion', '#/alimentos')}
    <section class="page-head">
      <div>
        <h1>Alimentos</h1>
        <p class="muted">Todos los valores son por 100 gramos. Los que marques como favoritos salen primero al apuntar.</p>
      </div>
      <div class="head-actions"><a class="btn" href="#/alimentos/nuevo">${icon('mas')} Nuevo alimento</a></div>
    </section>

    <form class="filters" id="filters" role="search" novalidate>
      <div class="field grow" data-field="text">
        <label for="f-text">Buscar por nombre</label>
        <input class="input" id="f-text" name="text" type="search" maxlength="40" placeholder="Ej.: arroz, pollo…" autocomplete="off">
      </div>
      <div class="field" data-field="group">
        <label for="f-group">Grupo</label>
        <select class="input" id="f-group" name="group"><option value="">Todos</option>${options(FOOD_GROUPS)}</select>
      </div>
      <div class="field" data-field="source">
        <label for="f-source">Origen</label>
        <select class="input" id="f-source" name="source"><option value="">Todos</option>${options(FOOD_SOURCES)}</select>
      </div>
      <button class="btn ghost" type="button" id="clear">Limpiar filtros</button>
    </form>

    <div id="table"></div>
    <div id="pager"></div>
    <p class="muted small">Los alimentos del catálogo llevan los valores del USDA (Departamento de Agricultura de EE. UU.). Los productos envasados vienen de Open Food Facts.</p>`;

  const form = view.querySelector('#filters');
  const tableBox = view.querySelector('#table');
  const pagerBox = view.querySelector('#pager');
  form.text.value = memo.text;
  form.group.value = memo.group;
  form.source.value = memo.source;

  async function load() {
    const my = ++token;
    view.querySelector('#clear').hidden = !(memo.text || memo.group || memo.source);
    tabla.state(tableBox, 'loading', 'Cargando alimentos…');
    try {
      const res = await nutrition.pageFoods(memo);
      if (my !== token) return; // ya hay una petición más nueva
      rows = res.rows;
      if (!rows.length && res.total && memo.page > 1) { memo.page = Math.ceil(res.total / env.CATALOG_PAGE_SIZE); load(); return; }
      if (!rows.length) {
        tabla.state(tableBox, 'empty', 'Ningún alimento coincide con los filtros.', '<a class="btn sm" href="#/alimentos/nuevo">Crear un alimento</a>');
        pagerBox.innerHTML = '';
        return;
      }
      tabla.render(tableBox, {
        caption: 'Catálogo de alimentos, valores por 100 gramos',
        rows,
        columns: [
          { label: 'Alimento', cell: f => '<a class="cell-title" href="#/alimentos/' + esc(f.id) + '">' + esc(f.name) + '</a>' + (f.source === 'catalogo' ? '' : ' <span class="tag">' + esc(FOOD_SOURCES[f.source]) + '</span>') + '<span class="cell-sub">' + esc([f.brand, FOOD_GROUPS[f.group]].filter(Boolean).join(', ')) + '</span>' },
          { label: 'Kcal', cls: 'num', cell: f => num(f.kcal) },
          { label: 'Proteína', cls: 'num', cell: f => dec(f.protein) + ' g' },
          { label: 'Hidratos', cls: 'num', cell: f => dec(f.carbs) + ' g' },
          { label: 'Grasa', cls: 'num', cell: f => dec(f.fat) + ' g' },
          { label: 'Acciones', cls: 'actions', cell: f => starHTML(f) +
            '<a class="btn ghost xs" href="#/alimentos/' + esc(f.id) + '" aria-label="Editar ' + esc(f.name) + '">Editar</a>' +
            '<button class="btn danger-ghost xs" data-del="' + esc(f.id) + '" aria-label="Eliminar ' + esc(f.name) + '">Eliminar</button>' }
        ]
      });
      paginador.render(pagerBox, {
        page: memo.page, total: res.total, size: env.CATALOG_PAGE_SIZE,
        onChange: p => { memo.page = p; load(); }
      });
    } catch (err) {
      if (my !== token) return;
      tabla.state(tableBox, 'error', 'No se han podido cargar los alimentos: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
      pagerBox.innerHTML = '';
    }
  }

  /** Aplica los filtros del formulario empezando por la primera página. */
  function applyFilters() {
    clearTimeout(debounce);
    Object.assign(memo, { page: 1, text: form.text.value.trim(), group: form.group.value, source: form.source.value });
    load();
  }

  /** Marca o desmarca un favorito. Se ve al momento y, si la API falla, se deshace. */
  async function toggleFavorite(button) {
    const food = rows.find(f => String(f.id) === button.dataset.fav);
    const next = !food.favorite;
    const paint = value => { food.favorite = value; button.classList.toggle('on', value); button.setAttribute('aria-pressed', value); };
    paint(next);
    try {
      await nutrition.setFavorite(food.id, next);
    } catch (err) {
      paint(!next);
      toast.show('No se ha podido guardar el favorito: ' + err.message, 'error');
    }
  }

  async function remove(button) {
    const food = rows.find(f => String(f.id) === button.dataset.del);
    button.disabled = true;
    try {
      const times = await nutrition.timesLogged(food.id);
      const ok = await modal.confirm('Eliminar alimento',
        '¿Eliminar «' + food.name + '» del catálogo?' + (times ? ' Está ' + (times === 1 ? 'una vez' : times + ' veces') + ' en tu diario: esos días no cambian, porque cada apunte guarda sus propias calorías.' : ''),
        'Eliminar', true);
      if (!ok) return;
      await nutrition.deleteFood(food.id);
      toast.show('Alimento eliminado', 'ok');
      load();
    } catch (err) {
      toast.show('No se ha podido eliminar: ' + err.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  form.text.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(applyFilters, 300); });
  form.group.addEventListener('change', applyFilters);
  form.source.addEventListener('change', applyFilters);
  form.addEventListener('submit', e => { e.preventDefault(); applyFilters(); });
  view.querySelector('#clear').addEventListener('click', () => {
    form.reset();
    applyFilters();
    form.text.focus();
  });
  tableBox.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    if ('retry' in button.dataset) load();
    else if (button.dataset.fav) toggleFavorite(button);
    else if (button.dataset.del) remove(button);
  });

  load();
  return () => { clearTimeout(debounce); token++; };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'nutricion';
export const titulo = 'Alimentos';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
