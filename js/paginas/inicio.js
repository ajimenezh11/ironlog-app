/**
 * paginas/inicio.js
 * Hoy: qué toca entrenar, cómo va la semana, lo que llevas comido y qué músculos están descansados.
 */
import { barbell } from '../componentes/barra.js';
import { badge } from '../componentes/insignia.js';
import { three } from '../escenas3d/escenario.js';
import { SESSION_PLATES, weekBar } from '../escenas3d/barra.js';
import { agenda } from '../logica/agenda.js';
import { recovery } from '../logica/contexto.js';
import { listText, sessionMinutes } from '../logica/generador.js';
import { mealForHour, totals } from '../logica/nutricion.js';
import { logic } from '../logica/progreso.js';
import { applyWeek } from '../logica/programa.js';
import { progress } from '../logica/sesion.js';
import { store } from '../servicios/datos.js';
import { nutrition } from '../servicios/nutricion.js';
import { ranks } from '../servicios/rangos.js';
import { isoDay } from '../utilidades/fechas.js';
import { repsText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon, num, relDate } = ui;
const WEEKDAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const whenText = (days, name) => (days === 0 ? 'hoy' : days === 1 ? 'mañana' : 'el ' + name.toLowerCase());

/** Los primeros ejercicios de la rutina, con lo que toca esta semana. */
function listHTML(items) {
  const shown = items.length > 5 ? items.slice(0, 4) : items;
  return '<ul class="today-list">' + shown.map(item => {
    const ex = store.getExercise(item.exId);
    return '<li><b>' + esc(ex ? ex.name : 'Ejercicio') + '</b><span class="row-n">' + item.sets + ' × ' + repsText(item, ex) + '</span></li>';
  }).join('') + (items.length > shown.length ? '<li class="muted">Y ' + (items.length - shown.length) + ' más</li>' : '') + '</ul>';
}

/** Lo que va en la pizarra: { title, text, list, tray, href, note, bar } según el momento. */
function boardFor(plan) {
  const draft = store.getDraft();
  if (draft) {
    const p = progress(draft.entries);
    return { title: draft.routineName, text: 'Lo tienes a medias: ' + p.done + ' de ' + p.total + ' series hechas.', tray: 'Seguir entrenando', href: '#/entrenar/' + draft.routineId, live: true };
  }
  if (!plan.next) return { title: 'Aún no tienes plan', text: 'Dime cuántos días puedes entrenar y qué buscas, y lo tienes en un momento.', tray: 'Crear mi plan', href: '#/generador' };
  if (plan.week && plan.week.finished) {
    return { title: 'Bloque terminado', text: 'Has completado las 4 semanas. El siguiente puede partir de los pesos que ya mueves.', tray: 'Crear el siguiente', href: '#/generador', bar: true };
  }
  const { routine, days } = plan.next;
  const when = whenText(days, routine.day || '');
  const items = plan.week ? applyWeek(routine.items, plan.week.week) : routine.items;
  const exById = new Map(Object.values(store.state.exercises).map(e => [String(e.id), e]));
  const note = '≈ ' + sessionMinutes(items, exById, 0) + ' min';
  const href = '#/entrenar/' + routine.id;
  if (plan.today) {
    return { title: 'Hecho por hoy', text: (plan.today.routineName || 'Sesión') + ': ' + plan.today.durationMin + ' min y ' + num(logic.sessionVolume(plan.today)) + ' kg movidos. Lo siguiente es ' + routine.name + ', ' + when + '.', tray: 'Ver mi progreso', href: '#/progreso', bar: true };
  }
  if (days > 0) return { title: 'Hoy descansas', text: 'Lo siguiente es ' + routine.name + ', ' + when + '.', list: items, tray: 'Adelantar la sesión', href, note, bar: true };
  const effort = plan.week ? 'Semana ' + plan.week.week + ' de 4. ' + (plan.week.week === 4 ? 'Descarga: la mitad de series, para recuperar.' : 'Guárdate ' + plan.week.info.rir + (plan.week.info.rir === 1 ? ' repetición' : ' repeticiones') + ' en cada serie.') : 'Es lo que toca hoy.';
  return { title: routine.name, text: effort, list: items, tray: 'Empezar', href, note, bar: true };
}

/** Los siete días: disco lleno si has entrenado (con el color del que cargó en la barra) o aro si toca. */
function weekHTML(plan) {
  let n = 0;
  return '<ol class="week-row" aria-label="Tu semana">' + plan.days.map((d, i) => {
    const plate = d.session ? SESSION_PLATES[Math.min(n++, SESSION_PLATES.length - 1)].css : null;
    const state = d.session ? 'entrenado' : d.planned ? 'toca ' + d.planned.name : 'descanso';
    return `<li class="${d.today ? 'today' : ''}"><span class="sr-only">${esc(d.name)}: ${esc(state)}</span><span aria-hidden="true">${WEEKDAY_LETTERS[i]}</span>
      <i class="mini ${d.session ? 'on' : d.planned ? 'todo' : ''}"${plate ? ' style="background:var(' + plate + ')"' : ''}></i></li>`;
  }).join('') + '</ol>';
}

/** Fila de nutrición: lo que llevas hoy y el atajo para apuntar. */
function foodHTML(goal, entries) {
  if (!goal) return `
    <div><h3>Comida</h3><p class="muted small">Calcula cuántas calorías te tocan con tu peso y tu objetivo.</p></div>
    <a class="btn sm" href="#/nutricion/objetivo">Calcular</a>`;
  const total = totals(entries);
  const left = goal.kcal - total.kcal;
  return `
    <a class="food-link" href="#/nutricion">
      <h3>Comida</h3>
      <p><span class="row-n">${num(total.kcal)}</span> <span class="muted">de ${num(goal.kcal)} kcal</span></p>
      <span class="thin-bar" aria-hidden="true"><i style="width:${Math.min(100, total.kcal / goal.kcal * 100)}%"></i></span>
      <p class="muted small">${left >= 0 ? 'Te quedan ' + num(left) : num(-left) + ' por encima'}. Proteína, ${num(total.protein)} de ${num(goal.protein)} g</p>
    </a>
    <a class="btn-icon accent" href="#/nutricion/anadir/${isoDay()}/${mealForHour(new Date().getHours())}" aria-label="Apuntar comida" title="Apuntar comida">${icon('mas')}</a>`;
}

/** Músculos grandes que ya están descansados según las últimas sesiones. */
function readyText(state) {
  const status = recovery(state.sessions, Object.values(state.exercises));
  const names = ['pecho', 'espalda', 'pierna', 'hombro', 'biceps', 'triceps'];
  const ready = names.filter(m => status[m].state === 'listo'), tired = names.filter(m => status[m].state === 'descanso');
  const text = list => listText(list.map(m => ui.muscleLabel(m).toLowerCase()));
  if (!tired.length && ready.length === names.length) return 'Todos los músculos están descansados.';
  return (ready.length ? 'Listos: ' + text(ready) + '. ' : '') + (tired.length ? 'Aún descansan: ' + text(tired) + '.' : '');
}

function render(view) {
  const { state } = store;
  const plan = agenda(state);
  const board = boardFor(plan);
  const lastSession = state.sessions[state.sessions.length - 1];
  const streak = logic.consistency(state.sessions).streak;
  let alive = true;
  ui.setTopbar('');

  view.innerHTML = `
    <div class="home">
      <section class="board today" aria-label="Qué toca">
        <div class="board-in">
          <p class="today-date">${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>${esc(board.title)}</h1>
          <p class="today-text">${esc(board.text)}</p>
          ${board.bar ? '<div class="week-bar" id="bar" aria-hidden="true"></div>' : ''}
          ${board.list ? listHTML(board.list) : ''}
        </div>
        <a class="tray" href="${esc(board.href)}"><span>${esc(board.tray)}</span>${board.note ? '<small>' + esc(board.note) + '</small>' : ''}</a>
      </section>

      <div class="home-side">
        <section class="home-week" aria-label="Esta semana">
          <div class="section-head"><h2>Esta semana</h2>${plan.total ? '<p class="muted small">' + plan.done + ' de ' + plan.total + (plan.total === 1 ? ' sesión</p>' : ' sesiones</p>') : ''}</div>
          ${weekHTML(plan)}
          ${streak > 1 ? '<p class="muted small streak">' + icon('racha') + ' Llevas ' + streak + ' semanas seguidas entrenando 3 días o más</p>' : ''}
        </section>
        <div class="rows">
          <section class="row home-food" id="nutrition" aria-label="Nutrición de hoy"><div class="skeleton"></div></section>
          ${state.sessions.length ? `
          <a class="row" id="rank" href="#/progreso/rangos"><div><h3>Rangos</h3><p class="muted small">Del Hierro al Iridio: mira en cuál está cada músculo</p></div><span class="chev">${icon('siguiente')}</span></a>
          <a class="row" href="#/progreso"><div><h3>Recuperación</h3><p class="muted small">${esc(readyText(state))}</p></div><span class="chev">${icon('siguiente')}</span></a>
          <a class="row" href="#/progreso/historial"><div><h3>Última sesión</h3><p class="muted small">${esc(lastSession.routineName || 'Sesión')}, ${relDate(lastSession.date)}</p></div><span class="chev">${icon('siguiente')}</span></a>` : ''}
          ${store.getDraft() ? '' : `<a class="row" href="#/generador/hoy"><div><h3>Sesión suelta</h3><p class="muted small">Dime el tiempo que tienes y sale una sesión con lo que más falta te hace</p></div><span class="chev">${icon('siguiente')}</span></a>`}
        </div>
      </div>
    </div>`;

  // La nutrición se pide aparte: si falla, el resto de la página ya está en pantalla
  const box = view.querySelector('#nutrition');
  Promise.all([nutrition.goal(), nutrition.mealsBetween(isoDay(), isoDay())])
    .then(([goal, entries]) => { if (alive) box.innerHTML = foodHTML(goal, entries); })
    .catch(err => { if (alive) box.innerHTML = '<div><h3>Comida</h3><p class="muted small">No se ha podido cargar: ' + esc(err.message) + '</p></div><a class="btn sm" href="#/nutricion">Abrir</a>'; });

  const rankRow = view.querySelector('#rank');
  if (rankRow) ranks.load().then(({ all }) => {
    if (!alive || !all || !all.measured.length) return; // sin peso ni sexo se queda la invitación
    const { global } = all;
    rankRow.querySelector('p').textContent = global.label + (global.next ? '. Te faltan ' + global.left + (global.left === 1 ? ' punto' : ' puntos') + ' para ' + global.next : '. No hay más arriba');
    rankRow.insertAdjacentHTML('afterbegin', badge(global));
  }).catch(() => { /* se queda la invitación */ });

  const stage = view.querySelector('#bar');
  let unmount = null;
  if (stage) {
    if (three.webglAvailable()) unmount = weekBar.mount(stage, { loaded: plan.done, total: plan.total });
    else stage.innerHTML = barbell.svg(SESSION_PLATES.slice(0, plan.done).map(p => Number(p.kg.replace(',', '.'))));
  }
  return () => { alive = false; if (unmount) unmount(); };
}

/** Menú que se marca como activo y título de la pestaña. */
export const nav = 'inicio';
export const titulo = 'Hoy';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
