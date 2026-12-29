/**
 * paginas/progreso-cuerpo.js
 * Peso corporal y calorías (#/progreso/cuerpo):
 *  - formulario para apuntar el peso (uno por día) y su evolución en una gráfica;
 *  - calorías de los últimos 14 días comparadas con el objetivo, y media de macros;
 *  - lista de pesos con paginación para corregir errores.
 */
import { rings } from '../componentes/anillos.js';
import { columns } from '../componentes/columnas.js';
import { charts } from '../componentes/graficas.js';
import { modal } from '../componentes/modal.js';
import { paginador } from '../componentes/paginador.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { env } from '../environment.js';
import { averageDay, totalsByDay, weightTrend } from '../logica/nutricion.js';
import { forms } from '../servicios/formularios.js';
import { nutrition } from '../servicios/nutricion.js';
import { validation } from '../servicios/validaciones.js';
import { addDays, isDay, isoDay, toDate } from '../utilidades/fechas.js';
import { ui } from '../utilidades/ui.js';

const { esc, num, kg, icon } = ui;
const r = validation.rules;
const DAYS = 14;

const schema = {
  date: [r.required('Elige el día'), r.custom(v => isDay(v) ? null : 'Esa fecha no es válida'), r.custom(v => v <= isoDay() ? null : 'No puede ser un día futuro')],
  kg: [r.required('Escribe tu peso'), r.number(30, 250, { unit: 'kg' })]
};

const longDay = iso => toDate(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toLocaleString('es-ES');

function render(view) {
  let weights = [], goal = null, meals = [], page = 1;
  let alive = true, resizeTimer = null;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(isoDay(), i - DAYS + 1));

  ui.setTopbar('');
  view.innerHTML = `
    ${subnav.html('progreso', '#/progreso/cuerpo')}
    <div id="content"></div>`;
  const content = view.querySelector('#content');

  async function load() {
    tabla.state(content, 'loading', 'Cargando tus datos…');
    try {
      [weights, goal, meals] = await Promise.all([nutrition.weights(), nutrition.goal(), nutrition.mealsBetween(days[0], days[DAYS - 1])]);
      if (alive) draw();
    } catch (err) {
      if (alive) tabla.state(content, 'error', 'No se han podido cargar tus datos: ' + err.message, '<button class="btn ghost sm" data-retry>Reintentar</button>');
    }
  }

  function draw() {
    content.innerHTML = `
      <section class="board" aria-labelledby="t-weight">
        <form class="weight-board" id="weight-form" novalidate>
        <div class="board-in">
          <h1 class="h-sm" id="t-weight">Tu peso</h1>
          <div id="weight-info"></div>
          <div class="weight-form">
          <div class="field" data-field="date">
            <label for="w-date">Día</label>
            <input class="input" id="w-date" name="date" type="date" max="${isoDay()}">
            <p class="field-error" id="err-date" hidden></p>
          </div>
          <div class="field" data-field="kg">
            <label for="w-kg">Peso</label>
            <div class="unit-input"><input class="input" id="w-kg" name="kg" type="number" inputmode="decimal" min="30" max="250" step="any" autocomplete="off"><span aria-hidden="true">kg</span></div>
            <p class="field-error" id="err-kg" hidden></p>
          </div>
          </div>
        </div>
        <button class="tray" type="submit"><span>Apuntar peso</span></button>
        </form>
      </section>
      <div id="weight-list"></div>
      <section aria-labelledby="t-kcal">
        <div class="section-head"><h2 id="t-kcal">Calorías</h2><p class="muted small">Últimos ${DAYS} días</p></div>
        <div id="kcal-info"></div>
      </section>`;
    const form = content.querySelector('#weight-form');
    forms.fill(form, { date: isoDay() });
    forms.liveClear(form);
    form.addEventListener('submit', save);
    drawWeight();
    drawKcal();
  }

  // ---------- Peso ----------
  function drawWeight() {
    const box = content.querySelector('#weight-info'), list = content.querySelector('#weight-list');
    const trend = weightTrend(weights, ui.daysAgo);
    if (!trend) {
      box.innerHTML = '<p class="today-text">Apúntalo un par de veces por semana, por la mañana y antes de desayunar, y aquí verás cómo cambia.</p>';
      list.innerHTML = '';
      return;
    }
    const outdated = goal && Math.abs(trend.last - goal.weight) >= 2;
    box.innerHTML = `
      <div class="stats">
        <div class="stat"><p class="stat-n">${kg(trend.last)}</p><p class="stat-l">último peso</p></div>
        <div class="stat"><p class="stat-n">${trend.weekChange === null ? '—' : signed(trend.weekChange) + ' kg'}</p><p class="stat-l">de media frente a la semana pasada</p></div>
        <div class="stat"><p class="stat-n">${signed(trend.total)} kg</p><p class="stat-l">desde el ${esc(ui.date(toDate(weights[0].date)))}</p></div>
      </div>
      ${weights.length > 1 ? '<canvas class="chart" id="weight-chart" role="img" aria-label="Evolución de tu peso, de ' + kg(weights[0].kg) + ' a ' + kg(trend.last) + '. Los datos están en la lista de abajo."></canvas>' : ''}
      ${outdated ? '<p class="note">' + icon('info') + '<span>Tu peso ha cambiado bastante desde que calculaste tu objetivo. <a class="link" href="#/nutricion/objetivo">Vuelve a calcularlo</a>.</span></p>' : ''}
`;
    list.innerHTML = '<details class="as-table"><summary>Ver y corregir los pesos (' + weights.length + ')</summary><div id="weight-table"></div><div id="weight-pager"></div></details>';
    drawChart();
    drawTable();
  }

  function drawChart() {
    const canvas = content.querySelector('#weight-chart');
    if (!canvas) return;
    const shown = weights.slice(-30);
    charts.line(canvas, shown.map(w => ui.date(toDate(w.date))), [{ name: 'Peso', color: 'accent', values: shown.map(w => w.kg) }], { unit: 'kg' });
  }

  function drawTable() {
    const size = env.PAGE_SIZE;
    const newest = weights.slice().reverse();
    page = Math.min(page, Math.max(1, Math.ceil(newest.length / size)));
    tabla.render(content.querySelector('#weight-table'), {
      caption: 'Pesos apuntados',
      cls: 'slim',
      rows: newest.slice((page - 1) * size, page * size),
      columns: [
        { label: 'Día', cell: w => esc(longDay(w.date)) },
        { label: 'Peso', cls: 'num', cell: w => '<b>' + kg(w.kg) + '</b>' },
        { label: 'Acciones', cls: 'actions', cell: w => '<button class="btn danger-ghost xs" type="button" data-del="' + esc(w.id) + '" aria-label="Eliminar el peso del ' + esc(longDay(w.date)) + '">Eliminar</button>' }
      ]
    });
    paginador.render(content.querySelector('#weight-pager'), { page, total: newest.length, size, onChange: p => { page = p; drawTable(); } });
  }

  async function save(e) {
    e.preventDefault();
    const form = e.target;
    const data = forms.submit(form, schema);
    if (!data) return;
    forms.setBusy(form, true);
    try {
      const saved = await nutrition.saveWeight(data.date, Math.round(Number(data.kg) * 10) / 10);
      // Puede ser nuevo o la corrección de un día que ya tenía peso
      weights = weights.filter(w => w.id !== saved.id).concat(saved).sort((a, b) => a.date.localeCompare(b.date));
      form.kg.value = '';
      drawWeight();
      toast.show('Peso guardado: ' + kg(saved.kg), 'ok');
    } catch (err) {
      toast.show('No se ha podido guardar: ' + err.message, 'error');
    } finally {
      forms.setBusy(form, false);
    }
  }

  async function remove(button) {
    const item = weights.find(w => String(w.id) === button.dataset.del);
    const ok = await modal.confirm('Eliminar peso', '¿Eliminar los ' + kg(item.kg) + ' del ' + longDay(item.date) + '?', 'Eliminar', true);
    if (!ok) return;
    button.disabled = true;
    try {
      await nutrition.deleteWeight(item.id);
      weights = weights.filter(w => w.id !== item.id);
      drawWeight();
      const list = content.querySelector('.as-table');
      if (list) list.open = true;
      toast.show('Peso eliminado', 'ok');
    } catch (err) {
      button.disabled = false;
      toast.show('No se ha podido eliminar: ' + err.message, 'error');
    }
  }

  // ---------- Calorías ----------
  function drawKcal() {
    const box = content.querySelector('#kcal-info');
    const byDay = totalsByDay(meals, days);
    const mean = averageDay(byDay);
    if (!mean) {
      box.innerHTML = '<p class="muted">Todavía no has apuntado comidas en estos días.</p><a class="btn sm" href="#/nutricion">Ir al diario</a>';
      return;
    }
    box.innerHTML = `
      <div class="stats">
        <div class="stat"><p class="stat-n">${num(mean.kcal)}</p><p class="stat-l">kcal de media<br>al día</p></div>
        <div class="stat"><p class="stat-n">${num(mean.protein)} g</p><p class="stat-l">proteína de media<br>al día</p></div>
        <div class="stat"><p class="stat-n">${mean.days}/${DAYS}</p><p class="stat-l">días con algo<br>apuntado</p></div>
      </div>
      <div id="kcal-chart"></div>
      <h3>Media de macros</h3>
      ${rings.macroBars(mean, goal)}`;
    columns.render(content.querySelector('#kcal-chart'), {
      caption: 'Calorías de los últimos ' + DAYS + ' días',
      unit: 'kcal',
      target: goal ? goal.kcal : null,
      targetLabel: 'Objetivo',
      data: byDay.map(d => ({
        label: String(toDate(d.date).getDate()), long: longDay(d.date), value: d.kcal, current: d.date === isoDay(),
        href: d.date === isoDay() ? '#/nutricion' : '#/nutricion/dia/' + d.date
      }))
    });
  }

  content.addEventListener('click', e => {
    if (e.target.closest('[data-retry]')) load();
    const del = e.target.closest('[data-del]');
    if (del) remove(del);
  });
  // La gráfica está en un <canvas>: hay que volver a dibujarla si cambia el ancho
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawChart, 150); };
  window.addEventListener('resize', onResize);

  load();
  return () => { alive = false; clearTimeout(resizeTimer); window.removeEventListener('resize', onResize); };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'progreso';
export const titulo = 'Peso y calorías';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
