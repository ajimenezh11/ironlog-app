/**
 * paginas/ejercicios.js
 * Listado de la entidad relacionada «Ejercicios» (cada rutina guarda exId → id del ejercicio):
 * tabla con filtros por nombre, músculo y material, paginación en la API y acciones
 * Editar / Eliminar. Al tocar el nombre se abre su ficha (cómo se hace y tus marcas).
 * El formulario está en ejercicio-editar.js.
 * Regla de negocio: no se puede eliminar un ejercicio que use alguna rutina.
 */
import { exerciseSheet } from '../componentes/ficha-ejercicio.js';
import { modal } from '../componentes/modal.js';
import { paginador } from '../componentes/paginador.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { DIFFICULTY, EQUIPMENT, MUSCLES, ZONES } from '../dominio/catalogo.js';
import { env } from '../environment.js';
import { store } from '../servicios/datos.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const memo = { page: 1, text: '', muscle: '', equipment: '' };

function renderList(view) {
  const T = tabla;
  ui.setTopbar('');
  let token = 0, debounce = null;

  view.innerHTML = `
    ${subnav.html('rutinas', '#/ejercicios')}
    <section class="page-head">
      <div>
        <h1>Ejercicios</h1>
        <p class="muted">Con estos se montan tus rutinas. Toca uno para ver cómo se hace.</p>
      </div>
      <div class="head-actions"><a class="btn" href="#/ejercicios/nuevo">${icon('mas')} Nuevo ejercicio</a></div>
    </section>

    <form class="filters" id="filters" role="search" novalidate>
      <div class="field grow" data-field="text">
        <label for="f-text">Buscar por nombre</label>
        <input class="input" id="f-text" name="text" type="search" maxlength="40" placeholder="Ej.: press, curl…" autocomplete="off">
      </div>
      <div class="field" data-field="muscle">
        <label for="f-muscle">Músculo</label>
        <select class="input" id="f-muscle" name="muscle">
          <option value="">Todos</option>
          ${Object.entries(MUSCLES).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}
        </select>
      </div>
      <div class="field" data-field="equipment">
        <label for="f-eq">Material</label>
        <select class="input" id="f-eq" name="equipment">
          <option value="">Todos</option>
          ${EQUIPMENT.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('')}
        </select>
      </div>
      <button class="btn ghost" type="button" id="clear">Limpiar filtros</button>
    </form>

    <div id="table"></div>
    <div id="pager"></div>`;

  const form = view.querySelector('#filters');
  const tableBox = view.querySelector('#table');
  const pagerBox = view.querySelector('#pager');
  form.text.value = memo.text;
  form.muscle.value = memo.muscle;
  form.equipment.value = memo.equipment;

  async function load() {
    const my = ++token;
    view.querySelector('#clear').hidden = !(memo.text || memo.muscle || memo.equipment);
    T.state(tableBox, 'loading', 'Cargando ejercicios…');
    try {
      const { rows, total } = await store.pageExercises({ page: memo.page, text: memo.text, muscle: memo.muscle, equipment: memo.equipment });
      if (my !== token) return;
      if (!rows.length && total && memo.page > 1) { memo.page = Math.ceil(total / env.CATALOG_PAGE_SIZE); return load(); }
      if (!rows.length) {
        T.state(tableBox, 'empty', memo.text || memo.muscle || memo.equipment ? 'Ningún ejercicio coincide con los filtros.' : 'El catálogo está vacío.');
        pagerBox.innerHTML = '';
        return;
      }
      T.render(tableBox, {
        caption: 'Catálogo de ejercicios',
        cls: 'roomy',
        rows,
        columns: [
          { label: 'Ejercicio', cell: x => '<button class="cell-title as-link" type="button" data-info="' + esc(x.id) + '">' + esc(x.name) + '</button>' + '<span class="cell-sub">' + esc(ui.muscleLabel(x.muscle) + (ZONES[x.zone] ? ', ' + ZONES[x.zone].label : '')) + '</span>' },
          { label: 'Material', cell: x => esc(x.equipment || '—') },
          { label: 'Dificultad', cell: x => esc(DIFFICULTY[x.difficulty] || '—') },
          { label: 'En rutinas', cls: 'num', cell: x => String(store.routinesUsing(x.id).length) },
          { label: 'Acciones', cls: 'actions', cell: x => `
            <a class="btn ghost xs" href="#/ejercicios/${esc(x.id)}" aria-label="Editar ${esc(x.name)}">Editar</a>
            <button class="btn danger-ghost xs" data-del="${esc(x.id)}" aria-label="Eliminar ${esc(x.name)}">Eliminar</button>` }
        ]
      });
      paginador.render(pagerBox, {
        page: memo.page, total, size: env.CATALOG_PAGE_SIZE,
        onChange: p => { memo.page = p; load(); }
      });
    } catch (err) {
      if (my !== token) return;
      T.state(tableBox, 'error', 'No se han podido cargar los ejercicios: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
      pagerBox.innerHTML = '';
    }
  }

  form.text.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { memo.text = form.text.value.trim(); memo.page = 1; load(); }, 300);
  });
  form.muscle.addEventListener('change', () => { memo.muscle = form.muscle.value; memo.page = 1; load(); });
  form.equipment.addEventListener('change', () => { memo.equipment = form.equipment.value; memo.page = 1; load(); });
  form.addEventListener('submit', e => { e.preventDefault(); memo.text = form.text.value.trim(); memo.page = 1; load(); });
  view.querySelector('#clear').addEventListener('click', () => {
    form.reset(); memo.text = ''; memo.muscle = ''; memo.equipment = ''; memo.page = 1; load(); form.text.focus();
  });

  tableBox.addEventListener('click', async e => {
    if (e.target.closest('[data-retry]')) { load(); return; }
    const info = e.target.closest('[data-info]');
    if (info) { exerciseSheet.open({ ex: store.getExercise(info.dataset.info) }); return; }
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const ex = store.getExercise(del.dataset.del);
    if (!ex) { load(); return; }
    const used = store.routinesUsing(ex.id);
    if (used.length) {
      modal.alert('No se puede eliminar',
        '«' + ex.name + '» se usa en ' + used.length + (used.length === 1 ? ' rutina' : ' rutinas') + ': ' + used.map(r => r.name).join(', ') + '. Quítalo de esas rutinas primero.');
      return;
    }
    const inHistory = store.sessionsUsing(ex.id);
    const ok = await modal.confirm('Eliminar ejercicio',
      '¿Eliminar «' + ex.name + '» del catálogo?' + (inHistory ? ' Aparece en ' + inHistory + ' entrenamientos guardados: en el historial se verá como «Ejercicio eliminado».' : ''),
      'Eliminar', true);
    if (!ok) return;
    del.disabled = true;
    try {
      await store.deleteExercise(ex.id);
      toast.show('Ejercicio eliminado', 'ok');
      load();
    } catch (err) {
      del.disabled = false;
      toast.show('No se ha podido eliminar: ' + err.message, 'error');
    }
  });

  load();
  return () => { clearTimeout(debounce); token++; };
}

/** Menú que se marca como activo (los ejercicios están dentro de Rutinas) y título de la pestaña. */
export const nav = 'rutinas';
export const titulo = 'Ejercicios';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return renderList(contenedor);
}
