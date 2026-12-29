/**
 * paginas/entrenar.js
 * Entrenamiento en curso (#/entrenar/:id). El ejercicio que toca está en la pizarra y los demás,
 * en filas: los hechos encima y los que faltan debajo.
 *  - Kilos y repeticiones con botones grandes, y los discos que hay que poner en la barra.
 *  - Al marcar una serie empieza el descanso en la misma pizarra y se pregunta cuántas más podías.
 *  - Se puede cambiar un ejercicio si la máquina está ocupada, añadir otro o dejar una nota.
 * El borrador se guarda en cada cambio: si se cierra la app, no se pierde nada.
 */
import { barbell } from '../componentes/barra.js';
import { exerciseSheet } from '../componentes/ficha-ejercicio.js';
import { badge } from '../componentes/insignia.js';
import { modal } from '../componentes/modal.js';
import { timer } from '../componentes/temporizador.js';
import { toast } from '../componentes/toast.js';
import { ASSISTED } from '../dominio/marcas.js';
import { SESSION_PLATES, weekBar } from '../escenas3d/barra.js';
import { three } from '../escenas3d/escenario.js';
import { agenda } from '../logica/agenda.js';
import { trainingContext } from '../logica/contexto.js';
import { warmupSets } from '../logica/discos.js';
import { alternatives, listText } from '../logica/generador.js';
import { programOf, programWeek } from '../logica/programa.js';
import { logic } from '../logica/progreso.js';
import { blocks, buildDraft, buildEntry, nextSet, progress, restAfter, toSession } from '../logica/sesion.js';
import { board as leaderboard } from '../servicios/clasificacion.js';
import { store } from '../servicios/datos.js';
import { ranks } from '../servicios/rangos.js';
import { kgText, repsText, restText } from '../utilidades/formato.js';
import { keepAwake } from '../utilidades/pantalla.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon, num } = ui;
const unitOf = id => (store.getExercise(id) || {}).unit || 'reps';
const setText = (s, seconds) => (s.kg > 0 ? kgText(s.kg) + ' × ' : '') + s.reps + (seconds ? ' s' : '');
/** Saltos de peso: la barra va de disco en disco a cada lado; las mancuernas, de kilo en kilo. */
const stepFor = ex => (ex && ex.equipment === 'Mancuernas' ? 1 : store.state.settings.increment);

function emptyHTML(title, text, href, label) {
  return '<section class="page-head"><div><h1 class="h-sm">' + esc(title) + '</h1><p class="muted">' + esc(text) + '</p></div></section><a class="btn primary" href="' + esc(href) + '">' + esc(label) + '</a>';
}

/** Borrador de la rutina, con las series de la semana del bloque si pertenece a uno. */
function newDraft(routine) {
  const { sessions, settings, programs } = store.state;
  const program = programOf(programs, routine.id);
  const week = program && programWeek(program);
  return buildDraft(routine, { sessions, increment: settings.increment, unitOf, startKg: barbell.startKg, program: program && { id: program.id, week: week.week, rir: week.info.rir } });
}

function render(view, params) {
  const routine = store.getRoutine(params.id);
  let draft = store.getDraft();

  if (draft && String(draft.routineId) !== String(params.id)) {
    view.innerHTML = emptyHTML('Tienes otra sesión a medias', draft.routineName + '. Termínala o descártala antes de empezar otra.', '#/entrenar/' + draft.routineId, 'Seguir con esa') +
      ' <button class="btn danger-ghost" id="discard-other">Descartarla</button>';
    let inner = null;
    view.querySelector('#discard-other').addEventListener('click', () => { timer.stop(); store.clearDraft(); inner = render(view, params); });
    return () => { if (inner) inner(); };
  }
  if (!draft) {
    if (!routine) { view.innerHTML = emptyHTML('Esta rutina no existe', 'Puede que la hayas eliminado.', '#/rutinas', 'Ver mis rutinas'); return null; }
    if (!routine.items.length) { view.innerHTML = emptyHTML(routine.name, 'Todavía no tiene ejercicios.', '#/rutina/' + params.id, 'Añadir ejercicios'); return null; }
    draft = newDraft(routine);
    store.saveDraft(draft);
  }
  if (draft.current == null || !draft.entries[draft.current]) draft.current = (nextSet(draft.entries) || { e: 0 }).e;

  const { sessions } = store.state;
  const known = trainingContext(sessions, store.exerciseList()).known;
  const profile = { place: 'gimnasio', level: 'avanzado', goal: 'musculo', minutes: 60, ...(store.getProfile() || {}) };
  const save = () => store.saveDraft(draft);
  const elapsed = () => Math.floor((Date.now() - Date.parse(draft.startedAt)) / 60000);
  const { maxMinutes } = store.state.settings;
  ui.setTopbar('<span class="clock" id="clock" title="Tiempo de sesión"></span>');

  // ---------- Pintar ----------
  function headHTML() {
    const p = progress(draft.entries);
    const rir = draft.program ? draft.program.rir : null;
    return `
      <header class="train-head">
        <h1 class="h-sm">${esc(draft.routineName)}</h1>
        ${rir == null ? '' : '<p class="muted">' + (draft.program.week === 4 ? 'Semana de descarga: la mitad de series y sin apurar.' : 'Semana ' + draft.program.week + ' de 4: guárdate ' + rir + (rir === 1 ? ' repetición.' : ' repeticiones.')) + '</p>'}
        <div class="train-bar" role="progressbar" aria-label="Series completadas" aria-valuemin="0" aria-valuemax="${p.total}" aria-valuenow="${p.done}" aria-valuetext="${p.done} de ${p.total} series">
          ${draft.entries.map(e => '<i style="flex:' + e.sets.length + ';--p:' + e.sets.filter(s => s.done).length / Math.max(1, e.sets.length) * 100 + '%"></i>').join('')}</div>
      </header>`;
  }

  function rowHTML(e, i) {
    const ex = store.getExercise(e.exId);
    const done = e.sets.filter(s => s.done), all = done.length === e.sets.length && done.length > 0;
    const seconds = ex && ex.unit === 'seg';
    const detail = done.length ? done.map(s => setText(s, seconds)).join(', ') : e.sets.length + ' × ' + repsText(e.target, ex);
    return `<button class="row train-row ${all ? 'done' : ''}" type="button" data-open="${i}">
      <span class="train-tick" aria-hidden="true">${all ? icon('hecho') : ''}</span>
      <div><b>${esc(ex ? ex.name : 'Ejercicio')}</b><p class="muted small">${esc(detail)}</p></div>${all ? '<span class="sr-only">Hecho</span>' : ''}</button>`;
  }

  /** Serie abierta del ejercicio: la primera sin hacer. */
  const openSet = e => e.sets.findIndex(s => !s.done);

  function stepperHTML(field, value, label) {
    return `<div class="stepper" data-f="${field}"><label for="in-${field}">${label}</label>
      <input id="in-${field}" class="big-n" type="number" inputmode="decimal" step="any" min="0" value="${value === '' ? '' : value}" placeholder="0">
      <div><button type="button" data-step="-1" aria-label="Menos ${label.toLowerCase()}">−</button><button type="button" data-step="1" aria-label="Más ${label.toLowerCase()}">+</button></div></div>`;
  }

  function setsHTML(e, now, seconds) {
    return '<ol class="set-list" aria-label="Series">' + e.sets.map((s, i) =>
      '<li>' + (s.done ? '<button type="button" class="set on" data-redo="' + i + '" aria-label="Serie ' + (i + 1) + ': ' + setText(s, seconds) + '. Corregir">' + setText(s, seconds) + '</button>'
        : '<span class="set ' + (i === now ? 'now' : '') + '">' + (i + 1) + '</span>') + '</li>').join('') +
      '<li><button type="button" class="set more" data-act="add-set" aria-label="Añadir una serie">+</button></li>' +
      (e.sets.length > 1 && !e.sets[e.sets.length - 1].done ? '<li><button type="button" class="set more" data-act="drop-set" aria-label="Quitar la última serie">−</button></li>' : '') + '</ol>';
  }

  function boardHTML(e, i) {
    const ex = store.getExercise(e.exId);
    const seconds = !!ex && ex.unit === 'seg';
    const si = openSet(e);
    const name = ex ? ex.name : 'Ejercicio';
    const head = `<div class="tb-head"><h2 tabindex="-1" id="ex-title">${esc(name)}</h2>${ex ? '<button class="btn-icon" type="button" data-act="info" aria-label="Cómo se hace y alternativas" title="Cómo se hace y alternativas">' + icon('info') + '</button>' : ''}</div>`;

    if (draft.rest && timer.remaining() > 0) return restHTML(e, i, name);
    if (si < 0) {
      return `<section class="board train-board"><div class="board-in">${head}<p class="tb-goal">Hecho: ${e.sets.map(s => setText(s, seconds)).join(', ')}</p>${setsHTML(e, -1, seconds)}</div>
        <button class="tray" type="button" data-act="${nextSet(draft.entries, i) ? 'next' : 'finish'}"><span>${nextSet(draft.entries, i) ? 'Siguiente ejercicio' : 'Terminar y guardar'}</span></button></section>`;
    }
    const s = e.sets[si];
    const bar = ex ? barbell.barFor(ex.equipment) : 0;
    const last = logic.lastEntry(sessions, e.exId);
    const mate = blocks(draft.entries).find(g => g.includes(i)).find(x => x !== i);
    const warm = si === 0 && ex && ex.kind === 'compuesto' && Number(s.kg) >= 20 ? warmupSets(Number(s.kg), bar) : [];
    const lastNote = lastNoteFor(e.exId);
    const rest = restPreview(i, si);
    return `<section class="board train-board" data-e="${i}">
      <div class="board-in">
        ${head}
        <p class="tb-goal">Serie ${si + 1} de ${e.sets.length}, de ${repsText(e.target, ex)}${seconds ? '' : ' repeticiones'}. ${last ? 'La última vez: ' + last.sets.map(x => setText(x, seconds)).join(', ') + '.' : ''}</p>
        <p class="tb-hint ${e.suggestion.up ? 'up' : ''}">${e.suggestion.up ? '<mark>' + esc(e.suggestion.reason) + '</mark>' : esc(e.suggestion.reason)}</p>
        ${bar ? '<div id="plates"></div>' : ''}
        <div class="tb-inputs ${seconds && !(Number(s.kg) > 0) ? 'one' : ''}">
          ${seconds && !(Number(s.kg) > 0) ? '' : stepperHTML('kg', s.kg, !ex ? 'Kilos' : ASSISTED.includes(ex.id) ? 'Kilos de ayuda' : ex.equipment === 'Mancuernas' ? 'Kilos por mano' : 'Kilos')}
          ${stepperHTML('reps', s.reps, seconds ? 'Segundos' : 'Repeticiones')}
        </div>
        <p class="field-error" id="set-error" role="alert" hidden></p>
        ${setsHTML(e, si, seconds)}
        ${mate == null ? '' : '<p class="tb-pair">' + icon('repetir') + ' Superserie con ' + esc(ui.exerciseName(draft.entries[mate].exId)) + '</p>'}
        ${warm.length ? '<details class="fold tb-fold"><summary>Calentamiento</summary><p>' + warm.map(w => kgText(w.kg) + ' × ' + w.reps).join(', ') + '</p></details>' : ''}
        <details class="fold tb-fold"${e.note ? ' open' : ''}><summary>Nota</summary><div><input class="input" id="note" maxlength="120" autocomplete="off" value="${esc(e.note || '')}" placeholder="${esc(lastNote ? 'La última vez: ' + lastNote : 'Asiento en el 4, agarre ancho…')}" aria-label="Nota de ${esc(name)}"></div></details>
      </div>
      <button class="tray" type="button" data-act="done"><span>Serie hecha</span><small>${rest ? 'descansas ' + restText(rest) : mate == null ? '' : 'y pasas al otro'}</small></button>
    </section>`;
  }

  /** El descanso ocupa la pizarra: cuenta atrás, lo que viene y cuántas repeticiones te quedaban. */
  function restHTML(e, i) {
    const si = openSet(e);
    const s = e.sets[Math.max(0, si)];
    const ex = store.getExercise(e.exId);
    const seconds = !!ex && ex.unit === 'seg';
    const { e: re, s: rs } = draft.rest;
    const done = draft.entries[re] && draft.entries[re].sets[rs];
    const asks = done && done.done && unitOf(draft.entries[re].exId) !== 'seg';
    return `<section class="board train-board resting" data-e="${i}">
      <div class="board-in">
        <p class="tb-goal">Descansa</p>
        ${draft.rest.news ? '<p class="tb-hint up"><mark>' + esc(draft.rest.news) + '</mark></p>' : ''}
        <p class="big-n rest-big" id="rest-big" role="timer" aria-label="Descanso"></p>
        <div class="rest-line" aria-hidden="true"><i id="rest-line"></i></div>
        <div class="rest-tools"><button class="btn sm" type="button" data-act="less">−15 s</button><button class="btn sm" type="button" data-act="more">+15 s</button></div>
        <p class="rest-next">Luego, <b>${esc(ex ? ex.name : 'el siguiente')}</b>${si < 0 ? '' : ', serie ' + (si + 1) + (s.kg !== '' && s.kg != null ? ': ' + setText({ kg: Number(s.kg), reps: s.reps }, seconds) : '')}</p>
        ${asks ? `<fieldset class="rir"><legend>¿Cuántas más podías haber hecho?</legend><div>${[0, 1, 2, 3, 4].map(n =>
          '<label class="choice"><input type="radio" name="rir" value="' + n + '"' + (done.rir === n ? ' checked' : '') + '><span>' + (n === 4 ? '4 o más' : n) + '</span></label>').join('')}</div></fieldset>` : ''}
      </div>
      <button class="tray" type="button" data-act="skip"><span>Seguir ya</span></button>
    </section>`;
  }

  /** Lo que se descansará al marcar esta serie (se calcula como si ya estuviera hecha). */
  function restPreview(e, s) {
    const copy = structuredClone(draft.entries);
    copy[e].sets[s].done = true;
    return restAfter(copy, e, s);
  }
  function lastNoteFor(exId) {
    for (let i = sessions.length - 1; i >= 0; i--) {
      const found = sessions[i].entries.find(x => String(x.exId) === String(exId) && x.note);
      if (found) return found.note;
    }
    return '';
  }

  function draw({ focus = false, scroll = false } = {}) {
    view.innerHTML = `<div class="train">${headHTML()}
      <ol class="train-list">${draft.entries.map((e, i) => '<li>' + (i === draft.current ? boardHTML(e, i) : rowHTML(e, i)) + '</li>').join('')}</ol>
      <div class="row-actions train-end">
        <button class="btn" type="button" data-act="add-ex">${icon('mas')} Añadir ejercicio</button>
        <button class="btn" type="button" data-act="finish">Terminar y guardar</button>
        <button class="btn danger-ghost" type="button" data-act="discard">Descartar</button>
      </div></div>`;
    drawPlates();
    tick();
    const board = view.querySelector('.train-board');
    if (board && (scroll || board.getBoundingClientRect().top < 0)) board.scrollIntoView({ block: 'start', behavior: three.reducedMotion ? 'auto' : 'smooth' });
    if (focus) { // se han creado botones nuevos: el foco del teclado sigue en la acción principal
      const tray = board && board.querySelector('.tray');
      if (tray) tray.focus({ preventScroll: true });
    }
  }

  let lastSide = [];
  function drawPlates() {
    const box = view.querySelector('#plates');
    if (!box) { lastSide = []; return; }
    const e = draft.entries[draft.current];
    const s = e.sets[openSet(e)];
    const load = barbell.load(Number(s.kg) || 0, barbell.barFor(store.getExercise(e.exId).equipment));
    const side = load ? load.side : [];
    let same = 0;
    while (same < side.length && side[same] === lastSide[same]) same++;
    box.innerHTML = barbell.svg(side, { from: same }) + '<p class="plates-text">' + esc(barbell.describe(load)) + '</p>';
    lastSide = side;
  }

  // ---------- Series ----------
  function current() {
    const e = draft.entries[draft.current];
    return { e, set: e.sets[openSet(e)] };
  }
  function setValue(field, value) {
    const { set } = current();
    set[field] = value;
    view.querySelector('#set-error').hidden = true;
    save();
    if (field === 'kg') drawPlates();
  }
  function step(field, way) {
    const { e, set } = current();
    const ex = store.getExercise(e.exId);
    const by = field === 'kg' ? stepFor(ex) : unitOf(e.exId) === 'seg' ? 5 : 1;
    const value = Math.max(field === 'kg' ? 0 : 1, Math.round((Number(set[field] || 0) + way * by) * 100) / 100);
    const input = view.querySelector('#in-' + field);
    input.value = value;
    input.classList.remove('bump');
    void input.offsetWidth; // reinicia la animación
    input.classList.add('bump');
    setValue(field, value);
  }

  function finishSet() {
    const i = draft.current, { e, set } = current();
    const si = e.sets.indexOf(set);
    const unit = unitOf(e.exId);
    const kg = unit === 'seg' && set.kg === '' ? 0 : set.kg === '' ? NaN : Number(set.kg), reps = set.reps === '' ? NaN : Number(set.reps);
    const problem = logic.validateSet(kg, reps, unit);
    if (problem) {
      const box = view.querySelector('#set-error');
      box.textContent = problem;
      box.hidden = false;
      const input = view.querySelector(/peso/i.test(problem) ? '#in-kg' : '#in-reps');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    const news = recordText(e, kg, reps);
    Object.assign(set, { kg, reps, done: true });
    e.sets.slice(si + 1).forEach(s => { if (!s.done) s.kg = kg; }); // las siguientes parten del mismo peso
    const rest = restAfter(draft.entries, i, si);
    const next = nextSet(draft.entries, i);
    if (next) draft.current = next.e;
    draft.rest = rest ? { e: i, s: si, news } : null;
    if (news && !rest) toast.show(news, 'ok');
    ui.haptic(15);
    save();
    if (rest) timer.start(rest);
    draw({ focus: true, scroll: draft.current !== i });
    if (!next) toast.show('Todas las series hechas. Ya puedes guardar', 'ok');
  }

  /** Texto si esta serie supera tu mejor marca (la de otros días y la de hoy) o '' si no. */
  function recordText(e, kg, reps) {
    const before = logic.personalRecords(sessions, e.exId);
    if (!(kg > 0) || !before.bestKg) return ''; // la primera vez no cuenta como récord
    const today = e.sets.filter(s => s.done), name = ui.exerciseName(e.exId);
    if (kg > Math.max(before.bestKg, ...today.map(s => s.kg))) return 'Récord en ' + name + ': ' + kgText(kg) + ' kg';
    if (logic.epley(kg, reps) > Math.max(before.best1RM, ...today.map(s => logic.epley(s.kg, s.reps))) + 0.5) return 'Tu mejor serie en ' + name + ': ' + kgText(kg) + ' × ' + reps;
    return '';
  }

  // ---------- Ejercicios ----------
  function info() {
    const i = draft.current, e = draft.entries[i], ex = store.getExercise(e.exId);
    const items = draft.entries.map(x => ({ exId: x.exId }));
    const item = routine && routine.items.find(x => String(x.exId) === String(e.exId));
    exerciseSheet.open({ ex, why: item && item.why, alternatives: alternatives(items, i, store.exerciseList(), profile, known), onSwap: other => swap(i, other) });
  }
  /** Cambia el ejercicio. Si ya había series hechas, se quedan y el nuevo se lleva las que faltan. */
  function swap(i, other) {
    const e = draft.entries[i];
    const left = e.sets.filter(s => !s.done).length || 1;
    const same = unitOf(e.exId) === other.unit;
    const target = same ? { ...e.target, sets: left } : { sets: left, reps: other.unit === 'seg' ? 30 : 10, repsMax: other.unit === 'seg' ? 45 : 15, rest: e.target.rest };
    const fresh = buildEntry({ exId: other.id, group: e.group, ...target }, sessions, store.state.settings.increment, other.unit, barbell.startKg(other.id));
    if (e.sets.some(s => s.done)) {
      e.sets = e.sets.filter(s => s.done);
      e.group = null;
      draft.entries.splice(i + 1, 0, fresh);
      draft.current = i + 1;
    } else draft.entries[i] = fresh;
    save();
    draw({ focus: true });
    toast.show('Ahora toca ' + other.name, 'ok');
  }
  function addExercise() {
    exerciseSheet.search({
      title: 'Añadir ejercicio',
      onPick: ex => {
        const seconds = ex.unit === 'seg';
        draft.entries.push(buildEntry({ exId: ex.id, sets: 3, reps: seconds ? 30 : 10, repsMax: seconds ? 45 : 12, rest: 75 }, sessions, store.state.settings.increment, ex.unit, barbell.startKg(ex.id)));
        draft.current = draft.entries.length - 1;
        save();
        draw({ focus: true, scroll: true });
      }
    });
  }

  // ---------- Terminar ----------
  /** El descanso se para antes: al pararse, vuelve a guardar el borrador. */
  function close() {
    timer.stop();
    store.clearDraft();
  }
  async function discard() {
    if (!(await modal.confirm('Descartar la sesión', 'Se perderán las series que has apuntado hoy.', 'Descartar', true))) return;
    close();
    location.hash = '#/';
  }
  async function finish(button) {
    const p = progress(draft.entries);
    if (!p.done) { toast.show('Marca al menos una serie antes de guardar', 'error'); return; }
    if (p.done < p.total && !(await modal.confirm('Quedan series sin hacer', 'Has completado ' + p.done + ' de ' + p.total + '. ¿Guardar la sesión así?', 'Guardar'))) return;
    const session = toSession(draft, Math.max(1, elapsed()));
    const records = logic.newRecords(sessions, session, ui.exerciseName);
    button.disabled = true;
    let saved;
    try {
      saved = await store.addSession(session);
    } catch (err) { // el borrador sigue guardado: se puede reintentar
      button.disabled = false;
      toast.show('No se ha podido guardar la sesión: ' + err.message, 'error');
      return;
    }
    close();
    stopAll();
    stopAll = showSummary(view, saved, records);
  }

  // ---------- Eventos ----------
  const ACTIONS = {
    done: finishSet, info, finish, discard, 'add-ex': addExercise,
    skip: () => timer.stop(),
    less: () => timer.add(-15),
    more: () => timer.add(15),
    next: () => { draft.current = nextSet(draft.entries, draft.current).e; save(); draw({ focus: true, scroll: true }); },
    'add-set': () => {
      const { sets, target } = draft.entries[draft.current];
      const before = sets[sets.length - 1];
      sets.push({ kg: before ? before.kg : '', reps: target.reps, done: false });
      save(); draw();
    },
    'drop-set': () => { draft.entries[draft.current].sets.pop(); save(); draw(); }
  };
  function onClick(ev) {
    const act = ev.target.closest('[data-act]');
    if (act) { ACTIONS[act.dataset.act](act); return; }
    const row = ev.target.closest('[data-open]');
    if (row) { draft.current = Number(row.dataset.open); draft.rest = null; save(); draw({ focus: true, scroll: true }); return; }
    const redo = ev.target.closest('[data-redo]');
    if (redo) { // corregir una serie: vuelve a quedar pendiente con lo que tenía
      const { sets } = draft.entries[draft.current];
      const [set] = sets.splice(Number(redo.dataset.redo), 1);
      set.done = false;
      const at = sets.findIndex(s => !s.done);
      sets.splice(at < 0 ? sets.length : at, 0, set);
      draft.rest = null;
      save(); draw({ focus: true });
    }
  }
  function onInput(ev) {
    if (ev.target.id === 'note') { draft.entries[draft.current].note = ev.target.value.trim(); save(); return; }
    if (ev.target.name === 'rir' && draft.rest) {
      draft.entries[draft.rest.e].sets[draft.rest.s].rir = Number(ev.target.value);
      save();
      return;
    }
    const box = ev.target.closest('.stepper');
    if (box) { ev.target.removeAttribute('aria-invalid'); setValue(box.dataset.f, ev.target.value === '' ? '' : Number(ev.target.value)); }
  }
  // Botones + y −: una pulsación, un paso; si se mantiene pulsado, sigue subiendo
  let hold = null;
  const release = () => { clearTimeout(hold); hold = null; };
  function onPress(ev) {
    const button = ev.target.closest('[data-step]');
    if (!button || ev.button) return;
    const field = button.closest('.stepper').dataset.f, way = Number(button.dataset.step);
    step(field, way);
    const again = delay => { hold = setTimeout(() => { step(field, way); again(90); }, delay); };
    release();
    again(420);
  }
  function onKey(ev) { // con el teclado no hay «pointerdown»
    const button = ev.target.closest('[data-step]');
    if (button && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); step(button.closest('.stepper').dataset.f, Number(button.dataset.step)); }
    if (ev.target.closest('.stepper input') && ev.key === 'Enter') { ev.preventDefault(); finishSet(); }
  }

  // ---------- Reloj y descanso ----------
  function tick() {
    const clock = document.getElementById('clock');
    if (!clock) return;
    const minutes = elapsed();
    clock.textContent = minutes + ' min';
    clock.classList.toggle('over', minutes >= maxMinutes);
    if (minutes >= maxMinutes && !draft.warned) {
      draft.warned = true;
      save();
      toast.show('Llevas ' + maxMinutes + ' min, tu tiempo máximo de sesión', 'error');
    }
  }
  const unwatch = timer.watch({
    tick(left, total) {
      const big = view.querySelector('#rest-big');
      if (!big) return;
      big.textContent = restText(left);
      view.querySelector('#rest-line').style.width = left / total * 100 + '%';
      view.querySelector('.resting').classList.toggle('ending', left <= 5);
    },
    end() { if (draft.rest) { draft.rest = null; save(); draw({ focus: true }); } }
  });
  const clockTimer = setInterval(tick, 15000);
  const sleepy = keepAwake();
  view.addEventListener('click', onClick);
  view.addEventListener('input', onInput);
  view.addEventListener('pointerdown', onPress);
  view.addEventListener('keydown', onKey);
  ['pointerup', 'pointercancel'].forEach(type => window.addEventListener(type, release));
  if (draft.rest && !timer.remaining()) draft.rest = null; // se recargó la página cuando ya había acabado
  draw();

  let stopAll = () => {
    clearInterval(clockTimer);
    release();
    unwatch();
    sleepy();
    view.removeEventListener('click', onClick);
    view.removeEventListener('input', onInput);
    view.removeEventListener('pointerdown', onPress);
    view.removeEventListener('keydown', onKey);
    ['pointerup', 'pointercancel'].forEach(type => window.removeEventListener(type, release));
  };
  return () => stopAll();
}

/** Lo que ha subido de rango con esta sesión. */
function rankUpsHTML(up) {
  const shown = up.slice(0, 5), more = up.length - shown.length;
  return '<h2 class="records-title">' + (up.some(u => u.from) ? 'Subes de rango' : 'Tus primeros rangos') + '</h2><ul class="rank-ups">' + shown.map(({ key, from, to }) =>
    '<li>' + badge(to) + '<div><b>' + esc(key === 'global' ? 'Global' : ui.muscleLabel(key)) + ': ' + esc(to.label) + '</b><small>' + (from ? 'Antes, ' + esc(from.label) : 'Nuevo') + '</small></div></li>').join('') + '</ul>' +
    '<p><a class="link" href="#/progreso/rangos">' + (more ? 'Ver los ' + up.length + ' que cambian' : 'Ver mis rangos') + '</a></p>';
}

/** Final de la sesión: un disco más en la barra de la semana, los números, los récords y los rangos. */
function showSummary(view, session, records) {
  const week = agenda(store.state);
  const volume = logic.sessionVolume(session);
  const sets = session.entries.reduce((n, e) => n + e.sets.length, 0);
  const before = store.state.sessions.filter(s => s.id !== session.id && String(s.routineId) === String(session.routineId)).pop();
  const diff = before ? Math.round(volume - logic.sessionVolume(before)) : null;
  const full = week.done >= week.total;
  ui.setTopbar('');
  window.scrollTo(0, 0);
  view.innerHTML = `
    <section class="board summary" aria-label="Resumen">
      <div class="board-in">
        <h1>${full ? 'Semana completa' : 'Un disco más'}</h1>
        <p class="today-text">${esc(session.routineName)} guardada. Llevas ${week.done} de ${week.total} ${week.total === 1 ? 'sesión' : 'sesiones'} esta semana.</p>
        <div class="week-bar" id="bar" aria-hidden="true"></div>
        <div class="stats">
          <div class="stat"><p class="stat-n">${session.durationMin}</p><p class="stat-l">${session.durationMin === 1 ? 'minuto' : 'minutos'}</p></div>
          <div class="stat"><p class="stat-n">${sets}</p><p class="stat-l">${sets === 1 ? 'serie' : 'series'}</p></div>
          <div class="stat"><p class="stat-n">${num(volume)}</p><p class="stat-l">kg movidos</p></div>
        </div>
        ${diff ? '<p>' + (diff > 0 ? '<mark>' + num(diff) + ' kg más</mark> que la última vez que la hiciste.' : num(-diff) + ' kg menos que la última vez. También cuenta.') + '</p>' : ''}
        ${records.length ? '<h2 class="records-title">' + (records.length === 1 ? 'Récord nuevo' : records.length + ' récords nuevos') + '</h2><ul class="records">' + records.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul>' : ''}
        <div id="ups" aria-live="polite"></div>
      </div>
      <a class="tray" href="#/progreso"><span>Ver mi progreso</span></a>
    </section>
    <div class="row-actions">${session.routineId === 'libre' ? '<button class="btn" type="button" id="keep">Guardar como rutina</button>' : ''}<a class="btn" href="#/">Volver a Hoy</a></div>`;
  const keep = view.querySelector('#keep');
  if (keep) keep.addEventListener('click', async () => {
    keep.disabled = true;
    try {
      const items = session.entries.map(e => ({ exId: e.exId, sets: e.sets.length, reps: Math.min(...e.sets.map(s => s.reps)), repsMax: Math.max(...e.sets.map(s => s.reps)), rest: 90 }));
      const muscles = [...new Set(session.entries.map(e => (store.getExercise(e.exId) || {}).muscle))].slice(0, 2).map(m => ui.muscleLabel(m).toLowerCase());
      const saved = await store.createRoutine({ name: 'Mi sesión de ' + listText(muscles), items });
      toast.show('Rutina guardada', 'ok');
      location.hash = '#/rutina/' + saved.id;
    } catch (err) {
      keep.disabled = false;
      toast.show('No se ha podido guardar: ' + err.message, 'error');
    }
  });
  const stage = view.querySelector('#bar');
  let unmount = null;
  if (three.webglAvailable()) unmount = weekBar.mount(stage, { loaded: week.done, total: week.total, onlyLast: true });
  else stage.innerHTML = barbell.svg(SESSION_PLATES.slice(0, week.done).map(p => Number(p.kg.replace(',', '.'))), { from: week.done - 1 });
  if (records.length) ui.confetti();
  // Los rangos se calculan aparte: si algo falla, el entrenamiento ya está guardado y el resumen, en pantalla
  ranks.after(session).then(result => {
    if (!result) return;
    if (result.up.length && view.isConnected) {
      view.querySelector('#ups').innerHTML = rankUpsHTML(result.up);
      if (!records.length) ui.confetti();
    }
    return leaderboard.sync(result.all);
  }).catch(() => { /* la clasificación se pone al día al abrirla */ });
  return () => { if (unmount) unmount(); };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'rutinas';
export const titulo = 'Entrenar';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
