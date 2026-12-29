/**
 * componentes/plan.js
 * Pantalla de un plan ya hecho: los días en la pizarra, cambios pedidos con palabras o a mano,
 * series por músculo con el cuerpo 3D, revisión y el bloque de 4 semanas.
 *
 *   planView.mount(contenedor, state, { engine, onBack, onSave, onStart }) → función de limpieza, que
 *     además tiene ask(texto) para pedir un cambio desde fuera
 *   state = { plan, profile, seed, context, past: [], chat: [], assumed }: la página lo guarda y aquí se va
 *     cambiando. assumed: lo que faltaba por decir y se ha puesto por defecto.
 */
import { exerciseSheet } from './ficha-ejercicio.js';
import { modal } from './modal.js';
import { toast } from './toast.js';
import { MUSCLES, WEEK_DAYS } from '../dominio/catalogo.js';
import { body as body3d } from '../escenas3d/cuerpo.js';
import { three } from '../escenas3d/escenario.js';
import { diffPlans, itemKey, mergeProfile } from '../logica/cambios.js';
import { alternatives, prescription, normalizeProfile, recalc, replaceItem, slotOf, usable } from '../logica/generador.js';
import { applyWeek, WEEKS } from '../logica/programa.js';
import { logic } from '../logica/progreso.js';
import { review } from '../logica/revision.js';
import { pairWithNext, tidyGroups, unpair } from '../logica/sesion.js';
import { store } from '../servicios/datos.js';
import { kgText, repsText, restText } from '../utilidades/formato.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const comma = n => String(n).replace('.', ',');
const RESTS = [30, 45, 60, 75, 90, 105, 120, 150, 180, 240];

function mount(root, state, { engine, onBack, onSave, onStart }) {
  let day = 0;                 // sesión que se ve en la pizarra
  let marked = new Set();      // lo que ha cambiado, para subrayarlo
  let scene = null;
  let working = null;          // AbortController del cambio en marcha
  const exercises = store.exerciseList();
  const byId = new Map(exercises.map(e => [String(e.id), e]));
  const single = !!state.plan.single;

  root.innerHTML = `
    <div class="plan ${single ? 'single' : ''}">
      <div class="plan-top">
        <button class="btn-icon quiet" type="button" data-act="back" aria-label="Volver a los datos" title="Volver a los datos">${icon('anterior')}</button>
        <span class="muted small" id="version"></span>
        <div class="plan-tools"><button class="btn-icon quiet" type="button" data-act="undo" aria-label="Deshacer el último cambio" title="Deshacer el último cambio">${icon('deshacer')}</button>
          <button class="btn primary sm" type="button" data-act="${single ? 'start' : 'save'}"><span>${single ? 'Empezar' : 'Guardar'}</span></button></div>
      </div>
      <div class="plan-title"><h1 class="h-sm" id="plan-title" tabindex="-1"></h1><p class="muted" id="plan-why"></p>${state.assumed ? '<p class="plan-assumed">' + esc(state.assumed) + ' <button class="link-btn" type="button" data-act="back">Elegir otros días</button></p>' : ''}</div>
      <section class="board plan-board" aria-label="Sesiones del plan">
        <div class="board-in"><div id="tabs"></div><div id="session" ${single ? '' : 'role="tabpanel"'}></div></div>
        <button class="tray" type="button" data-act="${single ? 'start' : 'save'}"><span id="save-label"></span><small id="save-note"></small></button>
      </section>
      <section class="chat" aria-label="Pedir cambios">
        <h2>Pide un cambio</h2>
        <ol class="chat-log" id="log"></ol>
        <div class="choice-row" id="ideas">${(single ? engine.suggestions.filter(s => !/día|semana/i.test(s)) : engine.suggestions).map(s => '<button class="chip-btn" type="button" data-ask="' + esc(s) + '">' + esc(s) + '</button>').join('')}</div>
      </section>
      <div class="plan-info" id="info"></div>
      <div class="composer">
        <p class="composer-reply" id="reply" role="status" hidden></p>
        <form id="ask"><input class="input" id="ask-text" type="text" maxlength="300" autocomplete="off" enterkeyhint="send" placeholder="Más espalda, cambia el press…" aria-label="Pide un cambio"><button class="btn-icon accent" type="submit" aria-label="Pedir el cambio">${icon('enviar')}</button></form>
      </div>
    </div>`;
  const $ = selector => root.querySelector(selector);

  // ---------- Pizarra ----------
  function startWeight(item, ex) {
    const s = logic.suggestion(store.state.sessions, item, store.state.settings.increment, ex.unit);
    return s.kg > 0 ? kgText(s.kg) + ' kg' : '';
  }

  function tabsHTML() {
    if (single) return '';
    const { routines } = state.plan;
    return '<div class="week-row plan-days" role="tablist" aria-label="Días">' + WEEK_DAYS.map((name, i) => {
      const at = routines.findIndex(r => r.day === name);
      if (at < 0) return '<span class="rest" aria-hidden="true">' + LETTERS[i] + '<i class="mini"></i></span>';
      return `<button type="button" role="tab" id="tab-${at}" aria-controls="session" aria-selected="${at === day}" tabindex="${at === day ? 0 : -1}" data-day="${at}">
        <span class="sr-only">${esc(name + ': ' + routines[at].name)}</span><span aria-hidden="true">${LETTERS[i]}</span><i class="mini todo ${at === day ? 'on' : ''}"></i></button>`;
    }).join('') + '</div>';
  }

  function itemHTML(item, i, r) {
    const ex = byId.get(String(item.exId));
    const mates = item.group ? r.items.filter(x => x.group === item.group) : [];
    const pair = mates.length > 1 ? (mates[0] === item ? 'pair-a' : 'pair-b') : '';
    const name = esc(ex ? ex.name : 'Ejercicio');
    return `<li class="${pair}"><button type="button" data-item="${i}">
      <span class="pi-name">${marked.has(itemKey(r, item)) ? '<mark>' + name + '</mark>' : name}</span>
      <span class="pi-sets row-n">${item.sets} × ${repsText(item, ex)}</span>
      <span class="pi-why">${esc(item.why || (ex ? ex.cue : ''))}</span>
      <span class="pi-kg">${ex ? esc(startWeight(item, ex)) : ''}</span></button>${pair === 'pair-a' ? '<span class="pair-note">Superserie: seguidos y luego descansas</span>' : ''}</li>`;
  }

  function drawDay() {
    const { plan } = state;
    day = Math.min(day, plan.routines.length - 1);
    const r = plan.routines[day];
    const free = WEEK_DAYS.filter(d => d === r.day || !plan.routines.some(x => x.day === d));
    $('#tabs').innerHTML = tabsHTML();
    if (!single) $('#session').setAttribute('aria-labelledby', 'tab-' + day);
    $('#session').innerHTML = `
      <div class="plan-day-head">
        <h2${single ? ' class="sr-only"' : ''}>${esc(r.name)}</h2>
        ${single ? '' : '<label class="day-move"><span class="sr-only">Día de ' + esc(r.name) + '</span><select id="move">' + free.map(d => '<option' + (d === r.day ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></label>'}
      </div>
      <p class="plan-time"><b class="row-n">≈ ${r.estMin} min</b> con ${plan.warmup} de calentamiento${plan.cardio ? ' y ' + plan.cardio + ' de cardio al final' : ''}</p>
      <ol class="plan-items">${r.items.map((item, i) => itemHTML(item, i, r)).join('')}</ol>
      <button class="add-item" type="button" data-act="add">${icon('mas')} Añadir ejercicio</button>`;
  }

  function draw() {
    const { plan } = state;
    $('#version').textContent = state.past.length ? 'Versión ' + (state.past.length + 1) : '';
    $('[data-act="undo"]').disabled = !state.past.length;
    $('#plan-title').textContent = plan.split;
    $('#plan-why').textContent = plan.why;
    $('#save-label').textContent = single ? 'Empezar ahora' : plan.programId ? 'Guardar cambios' : 'Guardar plan';
    $('#save-note').textContent = single ? '≈ ' + plan.routines[0].estMin + ' min' : plan.routines.length + ' días a la semana';
    drawDay();
    drawInfo();
    drawChat();
  }

  // ---------- Volumen, revisión y semanas ----------
  function volumeHTML() {
    const rows = Object.entries(state.plan.volume).filter(([, v]) => v.status !== 'fuera');
    const top = Math.max(...rows.map(([, v]) => Math.max(v.sets, v.max)));
    const pct = n => Math.round(n / top * 1000) / 10 + '%';
    return '<ul class="vol">' + rows.map(([m, v]) => `
      <li class="${v.status}"><span>${esc(MUSCLES[m])}</span>
        <i class="vbar" style="--from:${pct(v.min)};--to:${pct(v.max)};--val:${pct(v.sets)}"></i>
        <b class="row-n">${comma(v.sets)}</b><span class="sr-only">${v.status === 'ok' ? 'dentro de lo recomendado' : v.status === 'bajo' ? 'por debajo de lo recomendado' : 'por encima de lo recomendado'}, de ${v.min} a ${v.max}</span></li>`).join('') + '</ul>';
  }

  const shares = () => Object.fromEntries(Object.entries(state.plan.volume).map(([m, v]) => [m, { share: single ? (v.sets ? 0.45 + v.sets / 12 : 0) : v.max ? v.sets / v.max : 0 }]));

  function drawInfo() {
    const { plan, profile } = state;
    const checks = review(plan, profile, exercises);
    const bad = checks.filter(c => !c.ok), good = checks.filter(c => c.ok);
    const has3d = three.webglAvailable();
    if (!$('#body')) {
      $('#info').innerHTML = `
        <section class="plan-body"><h2>${single ? 'Qué trabajas' : 'Series por semana'}</h2>
          ${has3d ? '<div class="body3d-stage" id="body" aria-hidden="true"></div>' : '<span id="body" hidden></span>'}
          <div id="volume"></div></section>
        <section class="plan-review" id="review"></section>
        ${single ? '' : '<section class="plan-weeks" id="weeks"></section><section class="plan-notes" id="notes"></section>'}`;
      if (has3d) scene = body3d.mount($('#body'), shares(), null);
    } else if (scene) scene.update(shares());
    $('#volume').innerHTML = single ? '' : volumeHTML() + '<p class="muted small vol-note"><i class="vzone"></i> Lo recomendado para tu nivel</p>';
    $('#review').innerHTML = `
      <h2>Revisión</h2>
      <p class="muted">${bad.length ? good.length + ' de ' + checks.length + ' comprobaciones bien.' : 'Todo bien: ' + checks.length + ' de ' + checks.length + ' comprobaciones.'}</p>
      ${bad.length ? '<ul class="checks">' + bad.map(c => '<li class="bad">' + icon('aviso') + '<div><b>' + esc(c.title) + '</b><p class="muted small">' + esc(c.detail) + '</p>' + (c.fix ? '<button class="chip-btn" type="button" data-ask="' + esc(c.fix) + '">Pedir «' + esc(c.fix) + '»</button>' : '') + '</div></li>').join('') + '</ul>' : ''}
      <details class="fold"${bad.length ? '' : ' open'}><summary>Lo que está bien</summary><ul class="checks">${good.map(c => '<li>' + icon('hecho') + '<div><b>' + esc(c.title) + '</b><p class="muted small">' + esc(c.detail) + '</p></div></li>').join('')}</ul></details>`;
    if ($('#weeks')) $('#weeks').innerHTML = weeksHTML(plan.routines[0].items[0]);
    if ($('#notes')) $('#notes').innerHTML = plan.notes.length ? '<h2>Ten en cuenta</h2><ul class="plan-tips">' + plan.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '';
  }

  /**
   * Cómo cambia el esfuerzo cada semana, dibujado con el primer ejercicio: cada fila es una serie y
   * cada punto una repetición. Los huecos son las que te guardas.
   */
  function weeksHTML(item) {
    const ex = byId.get(String(item.exId));
    const reps = Math.min(12, ex.unit === 'seg' ? 10 : item.repsMax);
    return `<h2>Las 4 semanas</h2><p class="muted">Así cambia ${esc(ex.name)}: cada fila es una serie y los huecos, las repeticiones que te guardas.</p>
      <ol class="weeks-chart">${WEEKS.map(w => {
        const { sets } = applyWeek([item], w.week)[0];
        const row = '<i>' + '<b></b>'.repeat(Math.max(1, reps - w.rir)) + '<s></s>'.repeat(Math.min(w.rir, reps - 1)) + '</i>';
        return '<li><div class="reps" aria-hidden="true">' + row.repeat(sets) + '</div><h3>' + w.week + '. ' + esc(w.label) + '</h3><p class="muted small">' + esc(w.detail) + '</p></li>';
      }).join('')}</ol>`;
  }

  // ---------- Conversación ----------
  function drawChat() {
    $('#log').innerHTML = state.chat.map(m => '<li class="' + (m.me ? 'me' : 'it') + '">' + (m.me ? '<span class="sr-only">Tú: </span>' : '<span class="sr-only">IronLog: </span>') + esc(m.text) + '</li>').join('');
    $('#log').hidden = !state.chat.length;
  }
  function say(text) {
    const box = $('#reply');
    box.textContent = text;
    box.hidden = !text;
  }

  /** Guarda la versión actual y pasa a la nueva, subrayando lo que cambia. */
  function apply(next, focusChange = true) {
    const diff = diffPlans(state.plan, next.plan);
    state.past.push({ plan: state.plan, profile: state.profile, seed: state.seed });
    marked = diff.changed;
    Object.assign(state, { plan: next.plan, profile: next.profile || state.profile, seed: next.seed == null ? state.seed : next.seed });
    if (focusChange) {
      const here = state.plan.routines[Math.min(day, state.plan.routines.length - 1)];
      const touched = r => r.items.some(i => marked.has(itemKey(r, i)));
      if (!touched(here)) day = Math.max(0, state.plan.routines.findIndex(touched));
    }
    draw();
  }
  function undo() {
    const previous = state.past.pop();
    if (!previous) { toast.show('No hay nada que deshacer', 'error'); return; }
    marked = new Set();
    Object.assign(state, previous);
    draw();
  }

  async function ask(text) {
    if (working) return;
    working = new AbortController();
    state.chat.push({ me: true, text });
    drawChat();
    setBusy(true);
    say(engine.thinking || '');
    try {
      const result = await engine.change(state, text, { signal: working.signal, onEvent: e => { if (e.type === 'status') say(e.text); } });
      if (!working) return; // se ha salido de la pantalla
      if (result.undo) undo();
      else if (result.plan) apply(result);
      else if (result.profile) state.profile = result.profile;
      state.chat.push({ me: false, text: result.reply });
      say(result.reply);
      drawChat();
    } catch (err) {
      state.chat.push({ me: false, text: err.message });
      say(err.message);
      drawChat();
    } finally {
      if (working) setBusy(false);
      working = null;
    }
  }
  /** Mientras se piensa el cambio, el botón de enviar sirve para pararlo. */
  function setBusy(on) {
    const button = $('#ask button');
    root.querySelector('.plan').classList.toggle('busy', on);
    button.innerHTML = icon(on ? 'cerrar' : 'enviar');
    button.setAttribute('aria-label', on ? 'Parar' : 'Pedir el cambio');
  }

  // ---------- Cambios a mano ----------
  /** Copia el plan, deja que fn lo cambie y vuelve a calcular tiempos y volumen. */
  function edit(fn, profile) {
    const plan = structuredClone(state.plan);
    fn(plan.routines[day], plan);
    recalc(plan, profile || state.profile, byId);
    apply({ plan, profile }, false);
  }

  function openItem(i) {
    const r = state.plan.routines[day];
    const item = r.items[i], ex = byId.get(String(item.exId));
    if (!ex) return;
    const unit = ex.unit === 'seg' ? 'segundos' : 'repeticiones';
    const next = r.items[i + 1];
    const canPair = next && !item.group && !next.group;
    exerciseSheet.open({
      ex, why: item.why,
      alternatives: alternatives(r.items, i, exercises, state.profile, state.context.known),
      onSwap: other => {
        edit(day_ => { day_.items[i] = replaceItem(item, other, state.profile, i === 0); }, mergeProfile(state.profile, { exclude: [String(ex.id)] }));
        toast.show(ex.name + ' pasa a ser ' + other.name, 'ok');
      },
      extraHTML: `
        <form id="edit-item" class="edit-item">
          <label>Series<input class="input xs" name="sets" type="number" inputmode="numeric" min="1" max="10" value="${item.sets}"></label>
          <label>De<input class="input xs" name="reps" type="number" inputmode="numeric" min="1" max="600" value="${item.reps}" aria-label="Mínimo de ${unit}"></label>
          <label>a ${ex.unit === 'seg' ? 'seg.' : 'reps'}<input class="input xs" name="repsMax" type="number" inputmode="numeric" min="1" max="600" value="${item.repsMax}" aria-label="Máximo de ${unit}"></label>
          <label>Descanso<select class="input xs" name="rest">${[...new Set([...RESTS, item.rest])].sort((a, b) => a - b).map(s => '<option value="' + s + '"' + (s === item.rest ? ' selected' : '') + '>' + restText(s) + '</option>').join('')}</select></label>
          <p class="field-error" hidden></p>
          <div class="row-actions"><button class="btn primary sm" type="submit">Aplicar</button>
          ${canPair ? '<button class="btn sm" type="button" data-pair>Superserie con el siguiente</button>' : item.group ? '<button class="btn sm" type="button" data-unpair>Deshacer la superserie</button>' : ''}
          <button class="btn danger-ghost sm" type="button" data-drop>Quitar</button></div>
        </form>`,
      onReady: (el, close) => {
        const form = el.querySelector('#edit-item');
        form.addEventListener('submit', e => {
          e.preventDefault();
          const v = Object.fromEntries(['sets', 'reps', 'repsMax', 'rest'].map(k => [k, Number(form.elements[k].value)]));
          const error = !(Number.isInteger(v.sets) && v.sets >= 1 && v.sets <= 10) ? 'Las series van de 1 a 10.'
            : !(Number.isInteger(v.reps) && v.reps >= 1 && Number.isInteger(v.repsMax) && v.repsMax <= 600) ? 'Escribe números enteros en ' + unit + '.'
            : v.repsMax < v.reps ? 'El máximo no puede ser menor que el mínimo.' : null;
          const box = form.querySelector('.field-error');
          box.hidden = !error;
          box.textContent = error || '';
          if (error) return;
          close(true);
          edit(d => { Object.assign(d.items[i], v); if (item.group) d.items.filter(x => x.group === item.group).forEach(x => { x.sets = v.sets; }); });
        });
        form.addEventListener('click', e => {
          const button = e.target.closest('button[type="button"]');
          if (!button) return;
          close(true);
          if (button.dataset.drop !== undefined) {
            if (r.items.length < 2) { toast.show('Una sesión necesita al menos un ejercicio', 'error'); return; }
            edit(d => { d.items.splice(i, 1); tidyGroups(d.items); }, mergeProfile(state.profile, { exclude: [String(ex.id)] }));
          } else if (button.dataset.pair !== undefined) edit(d => pairWithNext(d.items, i));
          else edit(d => unpair(d.items, i));
        });
      }
    });
  }

  function addItem() {
    const r = state.plan.routines[day];
    const p = normalizeProfile(state.profile);
    exerciseSheet.search({
      title: 'Añadir a ' + r.name,
      allowed: e => !r.items.some(i => String(i.exId) === String(e.id)) && usable(e, { ...p, exclude: [], level: 'avanzado' }),
      onPick: ex => {
        edit(d => {
          const item = { exId: ex.id, ...prescription(ex, p, false), slot: slotOf(ex), why: 'Lo has añadido tú.' };
          const core = d.items.findIndex(i => (byId.get(String(i.exId)) || {}).pattern === 'core');
          if (core >= 0 && ex.pattern !== 'core') d.items.splice(core, 0, item); else d.items.push(item); // el abdomen sigue al final
        }, mergeProfile(state.profile, { include: [String(ex.id)] }));
        toast.show('Añadido: ' + ex.name, 'ok');
      }
    });
  }

  // ---------- Eventos ----------
  root.addEventListener('click', onClick);
  function onClick(e) {
    const tab = e.target.closest('[data-day]');
    if (tab) { showDay(Number(tab.dataset.day)); return; }
    const item = e.target.closest('[data-item]');
    if (item) { openItem(Number(item.dataset.item)); return; }
    const chip = e.target.closest('[data-ask]');
    if (chip) { ask(chip.dataset.ask); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'back') onBack();
    if (act.dataset.act === 'undo') { undo(); say(''); }
    if (act.dataset.act === 'add') addItem();
    if (act.dataset.act === 'save') onSave(act);
    if (act.dataset.act === 'start') onStart(act);
  }
  function showDay(i) {
    day = i;
    drawDay();
    $('#tab-' + i).focus({ preventScroll: true });
  }
  // En el plan y no en root: root sigue ahí al volver al formulario y crear otro, y cada uno escucharía a la vez
  const box = $('.plan');
  box.addEventListener('keydown', e => { // flechas para cambiar de día, como en cualquier grupo de pestañas
    if (!e.target.closest('[role="tab"]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const n = state.plan.routines.length;
    showDay((day + (e.key === 'ArrowRight' ? 1 : n - 1)) % n);
  });
  box.addEventListener('change', e => {
    if (e.target.id !== 'move') return;
    const from = state.plan.routines[day].day, to = e.target.value;
    engine.moveDay(state, from, to, next => { apply(next, false); day = state.plan.routines.findIndex(r => r.day === to); drawDay(); });
  });
  $('#ask').addEventListener('submit', e => {
    e.preventDefault();
    if (working) { working.abort(); return; }
    const input = $('#ask-text');
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    input.value = '';
    ask(text);
  });

  draw();
  return Object.assign(() => {
    if (working) working.abort();
    working = null;
    root.removeEventListener('click', onClick);
    modal.closeAll();
    if (scene) scene.dispose();
  }, { ask });
}

export const planView = { mount };
