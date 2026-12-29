/**
 * paginas/generador.js
 * Crear un plan (#/generador), una sesión suelta para hoy (#/generador/hoy) o cambiar el plan que ya
 * está en marcha (#/generador/plan).
 *
 *  1. PETICIÓN. Escribes lo que quieres y la app subraya lo que entiende (logica/interprete.js) y
 *     rellena la ficha. La ficha es un formulario normal: se puede usar sola y manda lo último que toques.
 *  2. CREACIÓN. El motor (servicios/motor.js) va contando cómo arma la semana y el cuerpo se enciende.
 *  3. PLAN. componentes/plan.js: se revisa, se cambia y se guarda como rutinas y bloque de 4 semanas.
 */
import { barbell } from '../componentes/barra.js';
import { modal } from '../componentes/modal.js';
import { planView } from '../componentes/plan.js';
import { marker } from '../componentes/rotulador.js';
import { toast } from '../componentes/toast.js';
import { GENERATOR_OPTIONS as O, MUSCLES, STRESS_ZONES, WEEK_DAYS } from '../dominio/catalogo.js';
import { body as body3d } from '../escenas3d/cuerpo.js';
import { three } from '../escenas3d/escenario.js';
import { agenda } from '../logica/agenda.js';
import { ordersToProfile } from '../logica/cambios.js';
import { recovery, trainingContext } from '../logica/contexto.js';
import { bmiInfo, countSets, listText, normalizeProfile, recalc, setRange, toApiRoutine } from '../logica/generador.js';
import { interpret } from '../logica/interprete.js';
import { buildDraft } from '../logica/sesion.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { engine } from '../servicios/motor.js';
import { nutrition } from '../servicios/nutricion.js';
import { validation } from '../servicios/validaciones.js';
import { repsText, timeText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const DEFAULTS = { weight: '', height: '', days: [], goal: 'musculo', level: 'intermedio', place: 'gimnasio', minutes: 60, split: 'auto', prefer: '', cardio: 'auto', supersets: false, priorities: [], avoid: [], exclude: [] };
const HELP = {
  goal: { musculo: '6 a 15 repeticiones', fuerza: 'Pocas y pesadas', grasa: 'Más ritmo y cardio', mantener: 'Un poco de todo' },
  level: { principiante: 'Menos de 6 meses', intermedio: 'De 6 meses a 2 años', avanzado: 'Más de 2 años' }
};
const IDEAS = { false: ['más pecho', 'me molesta la rodilla', 'sin peso muerto', 'un día solo de brazos', 'abdominales todos los días'], true: ['pecho y bíceps', '40 minutos', 'solo mancuernas', 'sin barra'] };
/** Días que se ponen si no se ha dicho ninguno. */
const USUAL_DAYS = { principiante: ['Lunes', 'Miércoles', 'Viernes'], intermedio: ['Lunes', 'Martes', 'Jueves', 'Viernes'], avanzado: ['Lunes', 'Martes', 'Miércoles', 'Viernes', 'Sábado'] };
const TIRED = { listo: 'listo', casi: 'casi', descanso: 'descansa' };

// Se recuerda mientras la app está abierta: puedes ir a mirar otra cosa y volver a tu plan
const memo = {};

/** Solo falla lo que está mal escrito. Lo que falta no impide crear el plan: se pone un valor normal. */
function schema(today) {
  const r = validation.rules;
  const days = r.count(2, 6, 'días');
  return {
    weight: [r.number(30, 250, { unit: 'kg' })],
    height: [r.number(120, 230, { unit: 'cm' })],
    days: today ? [] : [r.custom(v => (v.length ? days(v) : null))],
    minutes: [r.required('Elige el tiempo'), r.number(20, 240, { unit: 'minutos' })],
    goal: [r.required('Elige un objetivo'), r.oneOf(Object.keys(O.goal))],
    level: [r.required('Elige tu nivel'), r.oneOf(Object.keys(O.level))],
    place: [r.required('Elige dónde entrenas'), r.oneOf(Object.keys(O.place))],
    split: [r.oneOf(Object.keys(O.split))],
    priorities: [r.custom(v => (v || []).length > 4 ? 'Si refuerzas más de 4, no refuerzas ninguno' : null)]
  };
}

const radios = (name, options, help) => '<div class="choice-grid g-' + name + '">' + Object.entries(options).map(([k, v]) =>
  '<label class="choice card-choice"><input type="radio" name="' + name + '" value="' + esc(k) + '"><span><b>' + esc(v) + (help ? '<small>' + esc(help[k]) + '</small>' : '') + '</b></span></label>').join('') + '</div>';
const checks = (name, options) => '<div class="choice-row">' + Object.entries(options).map(([k, v]) =>
  '<label class="choice"><input type="checkbox" name="' + name + '" value="' + esc(k) + '" data-multi><span>' + v + '</span></label>').join('') + '</div>';
const select = (name, options) => '<select class="input" id="g-' + name + '" name="' + name + '">' + Object.entries(options).map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>').join('') + '</select>';
const error = name => '<p class="field-error" id="err-' + name + '" hidden></p>';

function formHTML(today, status) {
  const muscles = Object.fromEntries(['pecho', 'espalda', 'hombro', 'pierna', 'biceps', 'triceps', 'gemelos', 'abdominales'].map(m =>
    [m, esc(MUSCLES[m]) + (today ? ' <small class="ready ' + status[m].state + '">' + TIRED[status[m].state] + '</small>' : '')]));
  return `
    <form id="gen" class="brief" novalidate>
      <section class="board brief-board" aria-label="Tu petición">
        <div class="board-in">
          <div id="marker"></div>
          <p class="sr-only" role="status" id="understood"></p>
          <p class="hint-line" id="warn"></p>
          <div class="choice-row ideas" role="group" aria-label="Ideas para añadir">${IDEAS[today].map(i => '<button class="chip-btn" type="button" data-idea="' + esc(i) + '">' + icon('mas') + esc(i) + '</button>').join('')}</div>
        </div>
        <button class="tray" type="submit"><span>${today ? 'Crear sesión' : 'Crear plan'}</span><small id="engine">${esc(engine.info())}</small></button>
      </section>

      <section class="sheet" aria-label="Tu ficha">
        <div class="section-head"><h2>Tu ficha</h2><p class="muted small">Se rellena con lo que escribes</p></div>
        <div class="form">
          ${today ? '' : `
          <fieldset class="field" data-field="days"><legend>Días que puedes entrenar</legend>
            <div class="days-row">${WEEK_DAYS.map(d => '<label class="day-chip"><input type="checkbox" name="days" value="' + d + '" data-multi aria-label="' + d + '"><span>' + d.slice(0, 3) + '</span></label>').join('')}</div>${error('days')}</fieldset>`}
          <div class="field" data-field="minutes"><label for="g-minutes">Tiempo por sesión <output class="big-n" id="time" for="g-minutes"></output></label>
            <input class="range" id="g-minutes" name="minutes" type="range" min="30" max="180" step="5">${error('minutes')}</div>
          <fieldset class="field" data-field="goal"><legend>Objetivo</legend>${radios('goal', O.goal, HELP.goal)}${error('goal')}</fieldset>
          <fieldset class="field" data-field="level"><legend>Tiempo que llevas entrenando</legend>${radios('level', O.level, HELP.level)}${error('level')}</fieldset>
          <fieldset class="field" data-field="place"><legend>Dónde entrenas</legend>${radios('place', O.place)}${error('place')}</fieldset>
          <fieldset class="field" data-field="priorities"><legend>${today ? 'Qué quieres entrenar <span class="muted">(si no marcas nada, elijo yo)</span>' : 'Qué quieres reforzar <span class="muted">(opcional)</span>'}</legend>${checks('priorities', muscles)}${error('priorities')}</fieldset>
          <fieldset class="field" data-field="avoid"><legend>Zonas que hay que cuidar <span class="muted">(opcional)</span></legend>${checks('avoid', STRESS_ZONES)}
            <p class="muted small">Deja fuera los ejercicios que las cargan. No sustituye a un profesional.</p></fieldset>
          <div class="form-grid two">
            <div class="field" data-field="weight"><label for="g-weight"><span>Peso <span class="muted">(opcional)</span></span></label><div class="unit-input"><input class="input" id="g-weight" name="weight" type="number" inputmode="decimal" min="30" max="250" step="0.1"><span>kg</span></div>${error('weight')}</div>
            <div class="field" data-field="height"><label for="g-height"><span>Altura <span class="muted">(opcional)</span></span></label><div class="unit-input"><input class="input" id="g-height" name="height" type="number" inputmode="numeric" min="120" max="230" step="1"><span>cm</span></div>${error('height')}</div>
          </div>
          <p class="muted small" id="bmi" aria-live="polite"></p>
          <details class="fold" id="more"><summary>Más opciones</summary>
            <div class="form-grid two">
              ${today ? '' : '<div class="field" data-field="split"><label for="g-split">Reparto</label>' + select('split', O.split) + error('split') + '</div>'}
              <div class="field"><label for="g-prefer">Material preferido</label>${select('prefer', O.prefer)}</div>
              <div class="field"><label for="g-cardio">Cardio al final</label>${select('cardio', { auto: 'Según el objetivo', si: 'Sí', no: 'No' })}</div>
              <label class="switch"><input type="checkbox" name="supersets"><span>Superseries</span></label>
            </div>
            <div class="field"><label for="g-exclude">Ejercicios que no quieres</label>
              <div class="add-row"><input class="input" id="g-exclude" list="g-names" autocomplete="off" placeholder="Hip thrust, burpees…"><button class="btn" type="button" id="exclude-add">Añadir</button></div>
              <datalist id="g-names">${store.exerciseList().map(e => '<option value="' + esc(e.name) + '">').join('')}</datalist>
              <div class="choice-row" id="excluded"></div></div>
          </details>
          <button class="btn primary big block" type="submit">${today ? 'Crear sesión' : 'Crear plan'}</button>
        </div>
      </section>
    </form>`;
}

function render(view, { mode, swap = null }) {
  const today = mode === 'hoy';
  const context = trainingContext(store.state.sessions, store.exerciseList());
  const status = recovery(store.state.sessions, store.exerciseList());
  Object.assign(context, { recovery: status });
  const active = agenda(store.state);
  let stop = null;    // apaga lo que haya en pantalla (escena 3D, plan…)
  let alive = true;
  ui.setTopbar('');

  const clear = () => { if (stop) stop(); stop = null; window.scrollTo(0, 0); };

  // ================= 1. Petición =================
  function showBrief() {
    clear();
    const saved = store.getProfile() || {};
    const state = memo[mode] || (memo[mode] = { text: '', base: { ...DEFAULTS, ...saved, minutes: Number(saved.minutes) || DEFAULTS.minutes, days: saved.days || [] }, touched: new Set(), patch: {} });
    state.plan = null;

    view.innerHTML = `
      <div class="create">
        <section class="page-head"><div>
          <h1>${today ? 'Sesión para hoy' : 'Crea tu plan'}</h1>
          <p class="muted">${today ? 'Dime cuánto tiempo tienes y qué te apetece. Si no, elijo lo que más falta te hace.' : 'Escríbelo como se lo contarías a alguien del gimnasio. Lo que entiendo se va marcando.'}</p>
        </div></section>
        ${!today && active.program && !active.week.finished ? '<a class="row plan-link" href="#/generador/plan"><div><b>Cambiar el plan que tienes en marcha</b><p class="muted small">' + esc(active.program.name) + ', semana ' + active.week.week + ' de 4</p></div><span class="chev">' + icon('siguiente') + '</span></a>' : ''}
        ${formHTML(today, status)}
      </div>`;
    const $ = s => view.querySelector(s);
    const form = $('#gen');

    /** La ficha: lo guardado o tocado a mano y, encima, lo que se entiende del texto. */
    function effective() {
      const out = { ...state.base };
      Object.entries(state.patch).forEach(([key, value]) => {
        if (state.touched.has(key)) return;
        const join = ['avoid', 'exclude'].includes(key);
        out[key] = join ? [...new Set([...(state.base[key] || []), ...value])] : value;
      });
      if (state.touched.has('days') || state.touched.has('split')) out.sessions = [];
      return out;
    }

    function paint() {
      const p = effective();
      forms.fill(form, { ...p, supersets: !!p.supersets });
      const range = $('#g-minutes');
      range.style.setProperty('--fill', (range.value - range.min) / (range.max - range.min) * 100 + '%');
      $('#time').textContent = timeText(Number(p.minutes));
      const w = Number(p.weight), h = Number(p.height);
      const ok = w >= 30 && w <= 250 && h >= 120 && h <= 230;
      const info = ok ? bmiInfo(w, h) : null;
      $('#bmi').textContent = info ? 'IMC ' + info.bmi.toLocaleString('es-ES') + ' (' + info.label + '). Es orientativo: no distingue músculo de grasa.' : '';
      const names = (p.exclude || []).map(id => store.getExercise(id)).filter(Boolean);
      $('#excluded').innerHTML = names.map(e => '<button class="chip-btn" type="button" data-allow="' + esc(e.id) + '" aria-label="Volver a permitir ' + esc(e.name) + '">' + esc(e.name) + ' ' + icon('cerrar') + '</button>').join('');
      // Los campos que salen del texto se marcan con el mismo rotulador
      form.querySelectorAll('[data-field]').forEach(f => f.classList.toggle('from-text', f.dataset.field in state.patch && !state.touched.has(f.dataset.field)));
    }

    const box = marker.mount($('#marker'), {
      id: 'g-text', name: 'text', label: 'Qué quieres', value: state.text,
      placeholder: today ? 'Tengo 45 minutos y me apetece pecho y espalda' : 'Quiero más pecho y hombro, 4 días a la semana, una hora. Me molesta la rodilla y no quiero peso muerto',
      onChange(text) {
        const read = interpret(text, { exercises: store.exerciseList(), profile: { ...state.base, ...state.patch, days: state.base.days }, today });
        const { hits, warnings } = read, patch = ordersToProfile({ days: state.base.days, minutes: Number(state.base.minutes) }, read.patch, read.actions);
        // Si el texto cambia lo que dice de un campo, vuelve a mandar el texto
        Object.keys(patch).forEach(k => { if (JSON.stringify(patch[k]) !== JSON.stringify(state.patch[k])) state.touched.delete(k); });
        Object.assign(state, { text, patch });
        $('#warn').textContent = warnings.join(' ');
        clearTimeout(state.timer);
        state.timer = setTimeout(() => { if (alive && $('#understood')) $('#understood').textContent = hits.length ? 'Entendido: ' + hits.map(h => h.label).join(', ') : ''; }, 900);
        paint();
        return hits;
      }
    });

    forms.liveClear(form);
    form.addEventListener('input', onField);
    form.addEventListener('change', e => { if (e.target.name === 'height' && forms.toCm(e.target)) onField(e); });
    function onField(e) {
      const { name } = e.target;
      if (!name || name === 'text') return;
      const values = forms.read(form);
      state.base[name] = name === 'minutes' ? Number(values.minutes) : values[name];
      state.touched.add(name);
      paint();
    }
    form.addEventListener('click', e => {
      const idea = e.target.closest('[data-idea]');
      if (idea) box.add(idea.dataset.idea);
      const allow = e.target.closest('[data-allow]');
      if (allow) {
        state.base.exclude = effective().exclude.filter(id => String(id) !== allow.dataset.allow);
        state.touched.add('exclude');
        paint();
      }
    });
    const nameInput = $('#g-exclude');
    function exclude() {
      const found = store.exerciseList().find(x => x.name.toLowerCase() === nameInput.value.trim().toLowerCase());
      if (!found) { toast.show('Elige un ejercicio de la lista', 'error'); nameInput.focus(); return; }
      state.base.exclude = [...new Set([...(effective().exclude || []), String(found.id)])];
      state.touched.add('exclude');
      nameInput.value = '';
      paint();
    }
    $('#exclude-add').addEventListener('click', exclude);
    nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); exclude(); } });

    form.addEventListener('submit', e => {
      e.preventDefault();
      const data = forms.submit(form, schema(today));
      if (!data) { toast.show(forms.firstError(form), 'error'); return; }
      const p = effective();
      let assumed = '';
      if (!today && !(p.days || []).length && !(p.sessions || []).length) {
        p.days = USUAL_DAYS[p.level];
        assumed = 'No me has dicho qué días puedes, así que he puesto ' + listText(p.days.map(d => d.toLowerCase())) + '.';
      }
      // De lo escrito solo se recuerdan las preferencias que valen para la próxima vez
      store.saveProfile({ ...saved, ...Object.fromEntries(Object.keys(DEFAULTS).map(k => [k, p[k]])), priorities: state.base.priorities || [], supersets: state.base.supersets });
      const profile = normalizeProfile({ ...p, weight: data.weight || 75, height: data.height || 175 });
      build({ profile, text: box.value.trim(), seed: Math.floor(Math.random() * 1e6), today, context, assumed });
    });

    paint();
    // El peso y la altura ya pueden estar en Nutrición
    if (!state.base.weight || !state.base.height) {
      Promise.all([nutrition.goal(), nutrition.weights()]).then(([goal, weights]) => {
        if (!alive || !form.isConnected) return;
        const last = weights[weights.length - 1];
        if (!state.base.weight) state.base.weight = last ? last.kg : goal ? goal.weight : '';
        if (!state.base.height && goal) state.base.height = goal.height;
        paint();
      }).catch(() => { /* se escriben a mano */ });
    }
  }

  // ================= 2. Creación =================
  async function build(request) {
    clear();
    const control = new AbortController();
    view.innerHTML = `
      <section class="building" aria-label="Creando tu plan">
        <h1 class="h-sm" role="status" id="step">${request.today ? 'Preparando la sesión' : 'Repartiendo la semana'}</h1>
        <p class="muted building-why" id="why"></p>
        <div class="body3d-stage" id="body" aria-hidden="true"></div>
        <ol class="building-list" id="lines"></ol>
        <button class="btn" type="button" id="stop">Parar</button>
      </section>`;
    const step = view.querySelector('#step'), lines = view.querySelector('#lines');
    const scene = three.webglAvailable() ? body3d.mount(view.querySelector('#body'), {}, null, { scanning: true }) : null;
    if (!scene) view.querySelector('#body').remove();
    stop = () => { control.abort(); if (scene) scene.dispose(); };
    view.querySelector('#stop').addEventListener('click', () => { control.abort(); showBrief(); });

    const byId = new Map(store.exerciseList().map(e => [String(e.id), e]));
    const soFar = [];
    const onEvent = event => {
      if (event.type === 'status') step.textContent = event.text;
      if (event.type === 'plan') view.querySelector('#why').textContent = event.plan.why;
      if (event.type === 'day') {
        step.textContent = (event.routine.day ? event.routine.day + ': ' : '') + event.routine.name;
        soFar.push({ items: [] });
      }
      if (event.type === 'item') {
        const ex = byId.get(String(event.item.exId));
        soFar[soFar.length - 1].items.push(event.item);
        const li = document.createElement('li');
        li.innerHTML = '<b>' + esc(ex.name) + '</b><span class="row-n">' + event.item.sets + ' × ' + repsText(event.item, ex) + '</span>' + (event.item.why ? '<small>' + esc(event.item.why) + '</small>' : '');
        lines.append(li);
        while (lines.children.length > 4) lines.firstChild.remove();
        const sets = countSets(soFar, byId);
        if (scene) scene.update(Object.fromEntries(Object.entries(sets).map(([m, n]) => [m, { share: 0.25 + n / setRange(m, request.profile)[0] * 0.75 }])));
      }
    };
    try {
      const result = await engine.create(request, { onEvent, signal: control.signal });
      if (!alive || control.signal.aborted) return;
      Object.assign(memo[mode] || (memo[mode] = {}), {
        plan: result.plan, profile: result.profile, seed: request.seed, context, past: [], chat: [], assumed: request.assumed
      });
      showPlan();
      if (result.reply) toast.show(result.reply);
    } catch (err) {
      if (!alive || control.signal.aborted) return;
      showBrief();
      toast.show(err.message, 'error');
    }
  }

  // ================= 3. Plan =================
  function showPlan() {
    clear();
    const state = memo[mode];
    stop = planView.mount(view, state, { engine, onBack: mode === 'plan' ? () => { location.hash = '#/rutinas'; } : showBrief, onSave: save, onStart: start });
    ui.setLeaveGuard(null);
    const title = view.querySelector('#plan-title');
    if (title) title.focus({ preventScroll: true });
  }

  /** Viene de Progreso: se pide ya el cambio del ejercicio que no sube. */
  function askSwap() {
    const ex = store.getExercise(swap);
    history.replaceState(null, '', '#/generador/plan'); // al volver atrás o recargar no se pide otra vez
    if (ex && memo.plan.plan.routines.some(r => r.items.some(i => String(i.exId) === String(ex.id)))) stop.ask('Cambia ' + ex.name + ', ya no avanzo');
  }

  /** Guarda las rutinas y el bloque. Si ya hay uno en marcha, pregunta antes de sustituirlo. */
  async function save(button) {
    const { plan, profile } = memo[mode];
    const old = plan.programId ? null : active.program;
    if (old && !active.week.finished) {
      const generated = old.routines.map(id => store.getRoutine(id)).filter(r => r && r.generated).length;
      const ok = await modal.confirm('Sustituir el plan en marcha', 'Vas por la semana ' + active.week.week + ' de «' + old.name + '». Al guardar este empiezas de nuevo' +
        (generated ? ' y se borran sus ' + generated + ' rutinas' : '') + '. Las rutinas que hiciste tú y tu historial no se tocan.', 'Guardar el nuevo');
      if (!ok) return;
    }
    const label = button.querySelector('span');
    button.disabled = true;
    let n = 0;
    try {
      await store.savePlan(plan, { profile, replace: old, onStep: () => { label.textContent = 'Guardando ' + (++n) + ' de ' + plan.routines.length; } });
      delete memo[mode];
      toast.show(plan.programId ? 'Cambios guardados' : 'Plan guardado', 'ok');
      location.hash = '#/rutinas';
    } catch (err) {
      button.disabled = false;
      label.textContent = 'Reintentar';
      toast.show('No se ha podido guardar todo: ' + err.message, 'error');
    }
  }

  /** Una sesión suelta se empieza sin guardarla como rutina. */
  async function start() {
    const draft = store.getDraft();
    if (draft && !(await modal.confirm('Tienes otra sesión a medias', '«' + draft.routineName + '» se perderá si empiezas esta.', 'Empezar esta', true))) return;
    const [routine] = memo[mode].plan.routines;
    const unitOf = id => (store.getExercise(id) || {}).unit;
    store.saveDraft(buildDraft({ ...toApiRoutine(routine), id: 'libre' }, { sessions: store.state.sessions, increment: store.state.settings.increment, unitOf, startKg: barbell.startKg }));
    delete memo[mode];
    location.hash = '#/entrenar/libre';
  }

  /** Carga el bloque guardado como si se acabara de generar, para poder pedirle cambios. */
  function loadActive() {
    const routines = active.program ? active.program.routines.map(id => store.getRoutine(id)).filter(r => r && r.items.length) : [];
    if (!routines.length) return false;
    const byId = new Map(store.exerciseList().map(e => [String(e.id), e]));
    const card = { ...DEFAULTS, ...(store.getProfile() || {}) };
    const { profile: request } = active.program;
    const days = routines.map((r, i) => r.day || WEEK_DAYS[i]);
    // Un plan creado aquí recuerda lo que se pidió. Si no, o si se han cambiado los días a mano, se parte de lo que hay
    const remembered = request && [...request.days].sort().join() === [...days].sort().join();
    const sessions = remembered ? request.sessions : routines.map((r, i) => {
      const sets = countSets([r], byId);
      const main = Object.keys(sets).sort((a, b) => sets[b] - sets[a]).filter(m => sets[m] >= 3 && m in MUSCLES);
      return { day: days[i], muscles: main.length ? main : ['pecho'] };
    });
    const plan = {
      split: active.program.name, why: active.program.why || '', engine: active.program.engine, programId: active.program.id, notes: [],
      routines: routines.map((r, i) => ({ id: r.id, name: r.name, day: days[i], notes: r.notes, items: r.items.map(item => ({ repsMax: item.reps, why: '', ...item })) }))
    };
    const profile = normalizeProfile({ ...card, goal: active.program.goal || card.goal, ...(remembered ? request : {}), weight: card.weight || 75, height: card.height || 175, days, sessions });
    recalc(plan, profile, byId);
    profile.minutes = Math.max(profile.minutes, Math.ceil(Math.max(...plan.routines.map(r => r.estMin)) / 5) * 5);
    memo.plan = { plan, profile, seed: 7, context, past: [], chat: [] };
    return true;
  }

  if (mode === 'plan') {
    if (!(memo.plan && memo.plan.plan) && !loadActive()) { location.replace('#/generador'); return null; }
    showPlan();
    if (swap) askSwap();
  } else if (memo[mode] && memo[mode].plan) showPlan();
  else showBrief();

  return () => { alive = false; if (stop) stop(); };
}

/** Menú que se marca como activo y título de la pestaña del navegador. */
export const nav = 'generador';
export const titulo = 'Crear plan';

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
