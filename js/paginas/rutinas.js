/**
 * paginas/rutinas.js
 * El plan en marcha (semana del bloque y rutinas que lo forman) y el listado de todas las rutinas,
 * que son la entidad principal:
 *  - tabla con nombre, día, nº de ejercicios y origen (propia / generada)
 *  - búsqueda por nombre con botón para limpiar el filtro
 *  - paginación en la API (_page, _limit) usando la cabecera X-Total-Count
 *  - acciones: Entrenar, Editar y Eliminar (con confirmación)
 */
import { modal } from '../componentes/modal.js';
import { paginador } from '../componentes/paginador.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { env } from '../environment.js';
import { agenda } from '../logica/agenda.js';
import { sessionMinutes } from '../logica/generador.js';
import { WEEKS } from '../logica/programa.js';
import { store } from '../servicios/datos.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
// El filtro y la página se recuerdan al volver al listado
const memo = { page: 1, text: '' };

/** Pizarra con el bloque en marcha: en qué semana está y qué pide. */
function planHTML({ program, week }) {
  return `
    <section class="board plan-now" aria-label="Plan en marcha">
      <div class="board-in">
        <h1>${esc(program.name)}</h1>
        <p>${week.finished ? 'Has terminado las 4 semanas. Toca crear el siguiente bloque.' : 'Semana ' + week.week + ' de 4. ' + esc(week.info.detail)}</p>
        <ol class="weeks4" aria-label="Las 4 semanas del bloque">${WEEKS.map(w => {
          const now = !week.finished && w.week === week.week, past = week.finished || w.week < week.week;
          return '<li class="' + (now ? 'now' : past ? 'past' : '') + '"' + (now ? ' aria-current="step"' : '') + '><b>' + w.week + '</b>' + esc(w.label) + '</li>';
        }).join('')}</ol>
      </div>
      <a class="tray" href="${week.finished ? '#/generador' : '#/generador/plan'}"><span>${week.finished ? 'Crear el siguiente' : 'Ver y cambiar el plan'}</span></a>
    </section>`;
}

function render(view) {
  const T = tabla;
  const plan = agenda(store.state);
  const inPlan = new Set(plan.program ? plan.program.routines.map(String) : []);
  const exById = new Map(store.exerciseList().map(e => [String(e.id), e]));
  ui.setTopbar('');
  let token = 0;
  let debounce = null;

  view.innerHTML = `
    ${subnav.html('rutinas', '#/rutinas')}
    ${plan.program ? planHTML(plan) : '<section class="page-head"><div><h1>Tus rutinas</h1><p class="muted">Hazlas a mano o deja que IronLog te monte un plan de 4 semanas.</p></div><div class="head-actions"><a class="btn primary" href="#/generador">Crear un plan</a></div></section>'}
    <div class="section-head"><h2>Todas las rutinas</h2><a class="btn sm" href="#/rutinas/nueva">${icon('mas')} Nueva</a></div>

    <form class="filters" id="filters" role="search" novalidate>
      <div class="field grow" data-field="text">
        <label for="f-text">Buscar por nombre</label>
        <input class="input" id="f-text" name="text" type="search" maxlength="40" placeholder="Ej.: pierna, torso, lunes…" autocomplete="off">
      </div>
      <button class="btn ghost" type="button" id="clear">Limpiar filtro</button>
    </form>

    <div id="table"></div>
    <div id="pager"></div>
  `;

  const form = view.querySelector('#filters');
  const input = form.text;
  const tableBox = view.querySelector('#table');
  const pagerBox = view.querySelector('#pager');
  input.value = memo.text;

  async function load() {
    const my = ++token;
    view.querySelector('#clear').hidden = !memo.text;
    T.state(tableBox, 'loading', 'Cargando rutinas…');
    try {
      const { rows, total } = await store.pageRoutines({ page: memo.page, text: memo.text });
      if (my !== token) return; // ya hay una petición más nueva
      // Si se borró el último registro de la última página, retrocede una página
      if (!rows.length && total && memo.page > 1) { memo.page = Math.ceil(total / env.PAGE_SIZE); return load(); }
      if (!rows.length) {
        T.state(tableBox, 'empty', memo.text ? 'No hay rutinas que coincidan con «' + memo.text + '».' : 'Todavía no tienes rutinas.',
          memo.text ? '' : '<div class="row-actions"><a class="btn sm" href="#/rutinas/nueva">Hacer una a mano</a></div>');
        pagerBox.innerHTML = '';
        return;
      }
      T.render(tableBox, {
        caption: 'Listado de rutinas',
        rows,
        columns: [
          { label: 'Rutina', cell: r => '<a class="cell-title" href="#/rutina/' + esc(r.id) + '">' + esc(r.name) + '</a>' + (r.notes ? '<span class="cell-sub">' + esc(r.notes) + '</span>' : '') },
          { label: 'Día', cell: r => esc(r.day || '—') },
          { label: 'Ejercicios', cls: 'num', cell: r => String(r.items.length) },
          { label: 'Duración', cls: 'num', cell: r => r.items.length ? '≈ ' + sessionMinutes(r.items, exById, 0) + ' min' : '—' },
          { label: 'Origen', cell: r => (inPlan.has(String(r.id)) ? 'En el plan' : r.generated ? 'Generada' : 'Propia') },
          { label: 'Acciones', cls: 'actions', cell: r => `
            <a class="btn xs" href="#/entrenar/${esc(r.id)}" aria-label="Entrenar ${esc(r.name)}" ${r.items.length ? '' : 'aria-disabled="true" tabindex="-1"'}>Entrenar</a>
            <a class="btn ghost xs" href="#/rutina/${esc(r.id)}" aria-label="Editar ${esc(r.name)}">Editar</a>
            <button class="btn danger-ghost xs" data-del="${esc(r.id)}" data-name="${esc(r.name)}" aria-label="Eliminar ${esc(r.name)}">Eliminar</button>` }
        ]
      });
      paginador.render(pagerBox, {
        page: memo.page, total, size: env.PAGE_SIZE,
        onChange: p => { memo.page = p; load(); }
      });
    } catch (err) {
      if (my !== token) return;
      T.state(tableBox, 'error', 'No se han podido cargar las rutinas: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
      pagerBox.innerHTML = '';
    }
  }

  input.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { memo.text = input.value.trim(); memo.page = 1; load(); }, 300);
  });
  form.addEventListener('submit', e => { e.preventDefault(); clearTimeout(debounce); memo.text = input.value.trim(); memo.page = 1; load(); });
  view.querySelector('#clear').addEventListener('click', () => {
    input.value = ''; memo.text = ''; memo.page = 1; load(); input.focus();
  });

  tableBox.addEventListener('click', async e => {
    if (e.target.closest('[data-retry]')) { load(); return; }
    const link = e.target.closest('a[aria-disabled="true"]');
    if (link) { e.preventDefault(); toast.show('Añade ejercicios a la rutina antes de entrenarla', 'error'); return; }
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const ok = await modal.confirm('Eliminar rutina', '¿Seguro que quieres eliminar «' + del.dataset.name + '»? Tu historial de entrenamientos se conserva.', 'Eliminar', true);
    if (!ok) return;
    del.disabled = true;
    try {
      await store.deleteRoutine(del.dataset.del);
      const draft = store.getDraft();
      if (draft && String(draft.routineId) === String(del.dataset.del)) store.clearDraft();
      toast.show('Rutina eliminada', 'ok');
      load();
    } catch (err) {
      del.disabled = false;
      toast.show('No se ha podido eliminar: ' + err.message, 'error');
    }
  });

  load();
  return () => { clearTimeout(debounce); token++; };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'rutinas';
export const titulo = 'Mis rutinas';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
