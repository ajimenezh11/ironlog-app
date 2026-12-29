/**
 * paginas/historial.js
 * Entrenamientos guardados (#/progreso/historial): tabla con filtros por rutina y
 * periodo, paginación en la API, detalle de cada sesión y borrado con confirmación.
 */
import { modal } from '../componentes/modal.js';
import { paginador } from '../componentes/paginador.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { env } from '../environment.js';
import { logic } from '../logica/progreso.js';
import { store } from '../servicios/datos.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, kg } = ui;
const PERIODS = { '': 'Todo', 7: 'Últimos 7 días', 30: 'Últimos 30 días', 90: 'Últimos 90 días' };
// El filtro y la página se recuerdan al volver al listado
const memo = { page: 1, text: '', days: '' };

const longDate = iso => new Date(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const setsDone = session => session.entries.reduce((acc, e) => acc + e.sets.filter(s => s.done).length, 0);

function render(view) {
  ui.setTopbar('');
  let token = 0, debounce = null, rows = [];

  view.innerHTML = `
    ${subnav.html('progreso', '#/progreso/historial')}
    <section class="page-head"><div><h1>Tus entrenamientos</h1></div></section>
    <form class="filters" id="filters" role="search" novalidate>
      <div class="field grow" data-field="text">
        <label for="h-text">Buscar por rutina</label>
        <input class="input" id="h-text" name="text" type="search" maxlength="40" placeholder="Ej.: pierna…" autocomplete="off">
      </div>
      <div class="field" data-field="days">
        <label for="h-days">Periodo</label>
        <select class="input" id="h-days" name="days">${Object.entries(PERIODS).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('')}</select>
      </div>
      <button class="btn ghost" type="button" id="clear">Limpiar filtros</button>
    </form>
    <div id="table"></div>
    <div id="pager"></div>`;

  const form = view.querySelector('#filters');
  const tableBox = view.querySelector('#table');
  const pagerBox = view.querySelector('#pager');
  form.text.value = memo.text;
  form.days.value = memo.days;

  async function load() {
    const my = ++token;
    view.querySelector('#clear').hidden = !(memo.text || memo.days);
    tabla.state(tableBox, 'loading', 'Cargando entrenamientos…');
    try {
      const res = await store.pageSessions(memo);
      if (my !== token) return;
      rows = res.rows;
      if (!rows.length && res.total && memo.page > 1) { memo.page = Math.ceil(res.total / env.CATALOG_PAGE_SIZE); load(); return; }
      if (!rows.length) {
        const filtered = memo.text || memo.days;
        tabla.state(tableBox, 'empty', filtered ? 'Ningún entrenamiento coincide con los filtros.' : 'Todavía no has guardado ningún entrenamiento.',
          filtered ? '' : '<a class="btn primary sm" href="#/rutinas">Ir a mis rutinas</a>');
        pagerBox.innerHTML = '';
        return;
      }
      tabla.render(tableBox, {
        caption: 'Entrenamientos guardados',
        rows,
        columns: [
          { label: 'Entrenamiento', cell: s => '<button class="cell-title as-link" data-open="' + esc(s.id) + '">' + esc(s.routineName || 'Sesión') + '</button><span class="cell-sub">' + esc(longDate(s.date)) + '</span>' },
          { label: 'Duración', cls: 'num', cell: s => num(s.durationMin) + ' min' },
          { label: 'Series', cls: 'num', cell: s => String(setsDone(s)) },
          { label: 'Volumen', cls: 'num', cell: s => num(logic.sessionVolume(s)) + ' kg' },
          { label: 'Acciones', cls: 'actions', cell: s => {
            const name = esc((s.routineName || 'sesión') + ' del ' + ui.date(s.date));
            return '<button class="btn ghost xs" data-open="' + esc(s.id) + '" aria-label="Ver ' + name + '">Ver</button>' +
              '<button class="btn danger-ghost xs" data-del="' + esc(s.id) + '" aria-label="Eliminar ' + name + '">Eliminar</button>';
          } }
        ]
      });
      paginador.render(pagerBox, { page: memo.page, total: res.total, size: env.CATALOG_PAGE_SIZE, onChange: p => { memo.page = p; load(); } });
    } catch (err) {
      if (my !== token) return;
      tabla.state(tableBox, 'error', 'No se ha podido cargar el historial: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
      pagerBox.innerHTML = '';
    }
  }

  /** Detalle de una sesión: cada ejercicio con sus series. */
  function openDetail(session) {
    const m = modal.open({
      title: session.routineName || 'Sesión',
      wide: true,
      bodyHTML: `
        <p>${esc(longDate(session.date))}. Duró ${num(session.durationMin)} min y moviste ${num(logic.sessionVolume(session))} kg${session.week ? ', en la semana ' + num(session.week) + ' del bloque' : ''}.</p>
        <ul class="session-detail">${session.entries.map(e => {
          const ex = store.getExercise(e.exId);
          return '<li><b>' + esc(ex ? ex.name : 'Ejercicio eliminado') + '</b><span class="muted">' +
            e.sets.filter(s => s.done).map(s => (s.kg ? kg(s.kg) + ' × ' : '') + num(s.reps) + (ex && ex.unit === 'seg' ? ' s' : '')).join(', ') + '</span>' +
            (e.note ? '<span>' + esc(e.note) + '</span>' : '') + '</li>';
        }).join('')}</ul>
        <div class="modal-actions"><button class="btn primary" data-close>Cerrar</button></div>`
    });
    m.el.querySelector('[data-close]').addEventListener('click', () => m.close());
    m.el.querySelector('[data-close]').focus();
  }

  async function remove(session, button) {
    const ok = await modal.confirm('Eliminar entrenamiento', '¿Eliminar «' + (session.routineName || 'Sesión') + '» del ' + ui.date(session.date) + '? Dejará de contar en tus gráficas y récords.', 'Eliminar', true);
    if (!ok) return;
    button.disabled = true;
    try {
      await store.deleteSession(session.id);
      toast.show('Entrenamiento eliminado', 'ok');
      load();
    } catch (err) {
      button.disabled = false;
      toast.show('No se ha podido eliminar: ' + err.message, 'error');
    }
  }

  function applyFilters() {
    clearTimeout(debounce);
    Object.assign(memo, { page: 1, text: form.text.value.trim(), days: form.days.value });
    load();
  }
  form.text.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(applyFilters, 300); });
  form.days.addEventListener('change', applyFilters);
  form.addEventListener('submit', e => { e.preventDefault(); applyFilters(); });
  view.querySelector('#clear').addEventListener('click', () => { form.reset(); applyFilters(); form.text.focus(); });
  tableBox.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    if ('retry' in button.dataset) { load(); return; }
    const session = rows.find(s => String(s.id) === (button.dataset.open || button.dataset.del));
    if (button.dataset.open) openDetail(session);
    if (button.dataset.del) remove(session, button);
  });

  load();
  return () => { clearTimeout(debounce); token++; };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'progreso';
export const titulo = 'Historial';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
