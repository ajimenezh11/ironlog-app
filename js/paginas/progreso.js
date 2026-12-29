/**
 * paginas/progreso.js
 * Fuerza y músculos (#/progreso):
 *  1. En la pizarra, cómo vas: cuántos ejercicios suben, la evolución del que elijas y, si alguno
 *     se ha estancado, el atajo para cambiarlo en el plan.
 *  2. Cuerpo 3D con dos vistas: lo que has trabajado en 7 días o qué está ya recuperado.
 *  3. Volumen por semanas en barras 3D y calendario de las últimas 12 semanas.
 */
import { charts } from '../componentes/graficas.js';
import { subnav } from '../componentes/subnav.js';
import { bars3d } from '../escenas3d/barras.js';
import { ASSISTED } from '../dominio/marcas.js';
import { body } from '../escenas3d/cuerpo.js';
import { three } from '../escenas3d/escenario.js';
import { agenda } from '../logica/agenda.js';
import { recovery, strengthSummary, trainingContext } from '../logica/contexto.js';
import { listText } from '../logica/generador.js';
import { logic } from '../logica/progreso.js';
import { store } from '../servicios/datos.js';
import { isoDay } from '../utilidades/fechas.js';
import { kgText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc, kg, num, date } = ui;
const MUSCLE_ORDER = ['pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'abdominales', 'pierna', 'gemelos'];
const VIEWS = {
  work: { label: 'Trabajo', legend: ['Nada', 'Algo', 'Mucho'], help: 'Series de los últimos 7 días. Toca un músculo para ver sus datos.' },
  rest: { label: 'Recuperación', legend: ['Descansando', 'Casi listo', 'Listo'], help: 'Una estimación según las series y los días que han pasado. Toca un músculo para verlo.' }
};
const REST_TEXT = { listo: 'listo', casi: 'casi listo', descanso: 'descansando' };
let selected = null; // ejercicio elegido: se recuerda al volver
const round1 = n => Math.round(n * 10) / 10;

/** Titular y explicación de la pizarra. */
function headline({ measured, up, stalled, best }) {
  if (!measured.length) return { title: 'Tu fuerza', text: 'Cuando repitas un ejercicio 5 veces te digo si estás mejorando en él.' };
  const names = stalled.slice(0, 2).map(k => k.name);
  const rest = stalled.length ? ' Sin subir: ' + listText(names) + (stalled.length > 2 ? ' y ' + (stalled.length - 2) + ' más' : '') + '.' : '';
  if (!up.length) return { title: 'Toca cambiar algo', text: 'Ninguno de los ' + measured.length + ' ejercicios que más repites ha subido en las últimas semanas.' };
  return { title: 'Subes en ' + up.length + ' de ' + measured.length, text: 'El que más, ' + best.name + ': de ' + kgText(round1(best.from)) + ' a ' + kgText(round1(best.to)) + ' kg de 1RM estimado.' + rest };
}

/** 12 semanas, de lunes a domingo, terminando en la actual. */
function heatmapHTML(days) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today.getTime() - (11 * 7 + (today.getDay() + 6) % 7) * 86400000);
  let cols = '';
  for (let w = 0; w < 12; w++) {
    let cells = '';
    for (let d = 0; d < 7; d++) {
      const day = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const trained = days[isoDay(day)];
      cells += `<span class="hm-cell ${day > today ? 'future' : trained ? 'on' : ''}" title="${day.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${trained ? ': entrenaste' : ''}"></span>`;
    }
    cols += `<div class="hm-col">${cells}</div>`;
  }
  return `<div class="heatmap" role="img" aria-label="Días entrenados en las últimas 12 semanas">
    <div class="hm-days"><span>L</span><span></span><span>X</span><span></span><span>V</span><span></span><span>D</span></div>
    ${cols}
  </div>`;
}

/** El volumen de las barras 3D en una tabla: una fila por músculo y una columna por semana. */
function volumeTableHTML(weeks) {
  const muscles = MUSCLE_ORDER.filter(m => weeks.some(w => w.byMuscle[m]));
  return `
    <div class="table-scroll" tabindex="0" role="region" aria-label="Kilos levantados por músculo: esta semana y las ${weeks.length - 1} anteriores">
      <table class="table">
        <thead><tr><th scope="col">Músculo</th>${weeks.map((w, i) => '<th scope="col" class="num">' + (i === weeks.length - 1 ? 'Esta semana' : 'Hace ' + (weeks.length - 1 - i) + ' sem.') + '</th>').join('')}</tr></thead>
        <tbody>${muscles.map(m => '<tr><th scope="row">' + esc(ui.muscleLabel(m)) + '</th>' + weeks.map(w => '<td class="num">' + num(w.byMuscle[m] || 0) + '</td>').join('') + '</tr>').join('')}</tbody>
      </table>
    </div>`;
}

function render(view) {
  const { sessions } = store.state;
  const exercises = store.exerciseList();
  const getEx = id => store.getExercise(id);
  ui.setTopbar('');

  const counts = {};
  sessions.forEach(s => s.entries.forEach(e => {
    if (!ASSISTED.includes(e.exId) && e.sets.some(x => x.done && x.kg > 0)) counts[e.exId] = (counts[e.exId] || 0) + 1;
  }));
  const exIds = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (!exIds.length) {
    view.innerHTML = `
      ${subnav.html('progreso', '#/progreso')}
      <section class="board" aria-label="Progreso">
        <div class="board-in"><h1>Aún no hay datos</h1><p class="today-text">Cuando guardes entrenamientos verás aquí si subes de fuerza, qué músculos has trabajado y cuáles están descansados.</p></div>
        <a class="tray" href="#/"><span>Ver qué toca hoy</span></a>
      </section>`;
    return null;
  }

  const strength = strengthSummary(trainingContext(sessions, exercises).known);
  if (!selected || !counts[selected]) selected = strength.best ? strength.best.id : exIds[0];
  const top = headline(strength);
  // Un ejercicio que no sube y está en el plan se puede cambiar desde aquí
  const plan = agenda(store.state);
  const planned = new Set(plan.program ? plan.program.routines.map(id => store.getRoutine(id)).filter(Boolean).flatMap(r => r.items.map(i => String(i.exId))) : []);
  const stuck = strength.stalled.find(k => planned.has(k.id));

  const load = logic.muscleLoad(sessions, getEx);
  const rest = recovery(sessions, exercises);
  const cons = logic.consistency(sessions);
  const weeks = logic.volumeByWeek(sessions, getEx, 6);
  const has3d = three.webglAvailable();
  const cleanups = [];

  view.innerHTML = `
    ${subnav.html('progreso', '#/progreso')}
    <section class="board strength" aria-label="Fuerza">
      <div class="board-in">
        <h1>${esc(top.title)}</h1>
        <p class="today-text">${esc(top.text)}</p>
        <label class="select-label">Ejercicio
          <select class="input" id="ex-select">
            ${exIds.map(id => `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(ui.exerciseName(id))}</option>`).join('')}
          </select>
        </label>
        <canvas class="chart" id="chart-line" role="img" aria-label="Evolución del 1RM estimado y del peso máximo del ejercicio elegido. Los datos de las últimas sesiones están en la tabla de abajo."></canvas>
        <div class="legend"><span><i class="lg"></i>1RM estimado</span><span><i class="lg dash"></i>Peso máximo</span></div>
        <div class="stats" id="prs"></div>
        <details class="fold"><summary>Últimas sesiones</summary><div><table class="table" id="hist"></table><p class="muted small">El 1RM estimado es el peso con el que podrías hacer una sola repetición.</p></div></details>
      </div>
      ${stuck ? '<a class="tray" href="#/generador/cambiar/' + esc(stuck.id) + '"><span>Cambiar el que no sube</span><small>' + esc(stuck.name) + '</small></a>' : ''}
    </section>

    <section class="body-card" aria-labelledby="t-body">
      <div class="section-head"><h2 id="t-body">Músculos</h2>
        <div class="seg" role="radiogroup" aria-label="Qué se ve en el cuerpo">${Object.entries(VIEWS).map(([k, v]) => '<label><input type="radio" name="body-view" value="' + k + '"' + (k === 'work' ? ' checked' : '') + '><span>' + v.label + '</span></label>').join('')}</div></div>
      <div class="body3d-stage" id="body3d"></div>
      <div class="muscle-legend" id="legend" aria-hidden="true"></div>
      <div class="muscle-info" id="muscle-info" aria-live="polite"></div>
      <div class="choice-row muscle-list" id="muscles" role="group" aria-label="Músculos"></div>
    </section>

    <section aria-labelledby="t-volume">
      <div class="section-head"><h2 id="t-volume">Kilos por semana</h2></div>
      ${has3d ? '<div class="bars3d-stage" id="bars3d"></div><p class="muted small">Cada barra son los kilos movidos con un músculo en una semana (series × repeticiones × peso). La actual va en lima.</p>' : '<canvas class="chart" id="chart-vol" role="img" aria-label="Kilos de esta semana por grupo muscular"></canvas>'}
      <details class="as-table"><summary>Ver los datos en una tabla</summary>${volumeTableHTML(weeks)}</details>
    </section>

    <section aria-labelledby="t-days">
      <div class="section-head"><h2 id="t-days">Constancia</h2><p class="muted small">${cons.total} sesiones</p></div>
      ${heatmapHTML(cons.days)}
      <p class="muted small">${cons.streak ? 'Llevas ' + cons.streak + (cons.streak === 1 ? ' semana seguida' : ' semanas seguidas') + ' entrenando 3 días o más.' : 'Una semana cuenta para la racha si entrenas al menos 3 días.'}</p>
    </section>`;

  // ---------- 1. Ejercicio ----------
  function drawExercise() {
    const series = logic.progressSeries(sessions, selected);
    charts.line(view.querySelector('#chart-line'), series.map(p => date(p.date)), [
      { name: 'Peso máximo', color: 'dim', values: series.map(p => p.topKg), width: 2, dashed: true },
      { name: '1RM estimado', color: 'accent', values: series.map(p => p.oneRM) }
    ], { unit: 'kg' });
    const pr = logic.personalRecords(sessions, selected);
    const diff = round1(series[series.length - 1].oneRM - series[0].oneRM);
    view.querySelector('#prs').innerHTML = `
      <div class="stat"><p class="stat-n">${kg(pr.bestKg)}</p><p class="stat-l">récord de peso</p></div>
      <div class="stat"><p class="stat-n">${kg(pr.best1RM)}</p><p class="stat-l">mejor 1RM estimado</p></div>
      <div class="stat"><p class="stat-n">${diff > 0 ? '+' : ''}${kg(diff)}</p><p class="stat-l">de 1RM desde el inicio</p></div>`;
    const hist = logic.historyFor(sessions, selected).slice(-5).reverse();
    view.querySelector('#hist').innerHTML = `
      <thead><tr><th scope="col">Fecha</th><th scope="col">Series</th><th scope="col" class="num">1RM</th></tr></thead>
      <tbody>${hist.map(h => `<tr>
        <td>${date(h.date)}</td>
        <td>${h.sets.map(s => kgText(s.kg) + ' × ' + s.reps).join(', ')}</td>
        <td class="num">${kg(logic.round(Math.max(...h.sets.map(s => logic.epley(s.kg, s.reps)))))}</td>
      </tr>`).join('')}</tbody>`;
  }
  view.querySelector('#ex-select').addEventListener('change', e => { selected = e.target.value; drawExercise(); });
  drawExercise();
  document.fonts.ready.then(() => { if (view.isConnected) drawExercise(); }); // la letra del canvas puede llegar después

  // ---------- 2. Cuerpo ----------
  let mode = 'work', muscle = null, scene = null;
  const bodyData = () => (mode === 'work' ? load : Object.fromEntries(MUSCLE_ORDER.map(m => [m, { share: rest[m].state === 'listo' ? 1 : rest[m].ready * 0.7 }])));

  function muscleHTML(m) {
    const { days, state } = rest[m];
    const when = days == null ? 'Sin entrenar en los últimos 7 días' : days === 0 ? 'Lo has entrenado hoy' : 'Lo entrenaste hace ' + days + (days === 1 ? ' día' : ' días');
    const work = load[m];
    const right = mode === 'rest' ? '<p><b>' + REST_TEXT[state] + '</b></p>'
      : work ? '<p><b>' + work.sets + '</b> series</p>' + (work.volume > 0 ? '<p>' + num(work.volume) + ' kg</p>' : '') : '<p><b>0</b> series</p>';
    return '<div class="mi-row"><div><p class="mi-name">' + esc(ui.muscleLabel(m)) + '</p><p class="muted small">' + when + '</p></div><div class="mi-stats">' + right + '</div></div>';
  }
  function showMuscle(m) {
    muscle = m;
    view.querySelector('#muscle-info').innerHTML = m ? muscleHTML(m) : '<p class="muted small">' + VIEWS[mode].help + '</p>';
    view.querySelectorAll('[data-muscle]').forEach(b => {
      b.classList.toggle('on', b.dataset.muscle === m);
      b.setAttribute('aria-pressed', String(b.dataset.muscle === m));
    });
  }
  function drawBody() {
    view.querySelector('#legend').innerHTML = VIEWS[mode].legend.map((text, i) => '<span><i class="ml ' + ['', 'ml-mid', 'ml-hi'][i] + '"></i>' + text + '</span>').join('');
    view.querySelector('#muscles').innerHTML = MUSCLE_ORDER.map(m => '<button class="chip-btn" type="button" data-muscle="' + m + '" aria-pressed="false">' + esc(ui.muscleLabel(m)) + ' <b>' +
      (mode === 'work' ? (load[m] ? load[m].sets : 0) : REST_TEXT[rest[m].state]) + '</b></button>').join('');
    if (scene) scene.update(bodyData());
    showMuscle(muscle);
  }
  if (has3d) {
    scene = body.mount(view.querySelector('#body3d'), bodyData(), showMuscle);
    cleanups.push(() => scene.dispose());
  } else view.querySelector('#body3d').remove(); // sin WebGL quedan los botones, que tienen los mismos datos
  view.querySelector('.seg').addEventListener('change', e => { mode = e.target.value; drawBody(); });
  view.querySelector('#muscles').addEventListener('click', e => {
    const chip = e.target.closest('[data-muscle]');
    if (!chip) return;
    const next = chip.classList.contains('on') ? null : chip.dataset.muscle;
    if (scene) scene.select(next); else showMuscle(next);
  });
  drawBody();

  // ---------- 3. Barras 3D (o 2D si no hay WebGL) ----------
  const used = MUSCLE_ORDER.filter(m => weeks.some(w => w.byMuscle[m]));
  function drawVolume2d() {
    const last = weeks[weeks.length - 1].byMuscle;
    charts.bars(view.querySelector('#chart-vol'), used.map(m => ({ label: ui.muscleLabel(m), value: Math.round(last[m] || 0) })).sort((a, b) => b.value - a.value), { format: v => num(v) + ' kg' });
  }
  if (has3d) cleanups.push(bars3d.mount(view.querySelector('#bars3d'), weeks, used));
  else drawVolume2d();

  // Las gráficas de <canvas> se vuelven a dibujar si cambia el ancho
  let timer = null;
  const onResize = () => { clearTimeout(timer); timer = setTimeout(() => { drawExercise(); if (!has3d) drawVolume2d(); }, 150); };
  window.addEventListener('resize', onResize);
  cleanups.push(() => { clearTimeout(timer); window.removeEventListener('resize', onResize); });

  return () => cleanups.forEach(fn => fn());
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'progreso';
export const titulo = 'Progreso';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
