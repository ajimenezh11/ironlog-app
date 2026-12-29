/**
 * servicios/motor.js
 * Quién diseña los planes. La página del generador solo conoce estas funciones, así que se puede
 * cambiar el motor sin tocarla (ADR-024):
 *
 *   info(texto)                       → frase que explica con qué se va a hacer
 *   create({ profile, text, seed, today, context }, io) → { plan, profile, reply }
 *   change({ plan, profile, seed, context }, texto, io) → { plan, profile, seed, reply, undo }
 *
 *   io = { onEvent(evento), signal }. Los eventos van contando cómo se construye el plan:
 *     { type: 'status', text } · { type: 'plan', plan } (nombre y motivo) · { type: 'day', routine } ·
 *     { type: 'item', routine, item }
 *
 * Este motor son las reglas de logica/: no necesita internet ni claves.
 */
import { applyChange, arrange } from '../logica/cambios.js';
import { generate, generateToday } from '../logica/generador.js';
import { store } from './datos.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(resolve => setTimeout(resolve, reducedMotion ? 0 : ms));

/** Las reglas tardan milisegundos: se enseñan paso a paso para que se vea cómo se arma la semana. */
async function replay(plan, { onEvent, signal }) {
  onEvent({ type: 'plan', plan });
  for (const routine of plan.routines) {
    if (signal.aborted) return;
    onEvent({ type: 'day', routine });
    await wait(110);
    for (const item of routine.items) {
      onEvent({ type: 'item', routine, item });
      await wait(45);
    }
  }
  await wait(250);
}

async function create({ profile, text, seed, today, context }, io) {
  const exercises = store.exerciseList();
  const fresh = (today ? generateToday : generate)(profile, exercises, seed, context);
  const made = arrange(fresh, profile, text, exercises); // «pierna el viernes»
  made.plan.engine = 'reglas';
  await replay(made.plan, io);
  return { ...made, reply: '' };
}

async function change(state, text) {
  const result = applyChange(state, text, store.exerciseList(), state.context);
  if (result.plan) result.plan = { ...result.plan, engine: state.plan.engine, programId: state.plan.programId };
  return result;
}

/** Mover una sesión de día no necesita rehacer nada: lo hacen siempre las reglas. */
function moveDay(state, from, to, done) {
  const result = applyChange(state, 'mueve el ' + from + ' al ' + to, store.exerciseList(), state.context);
  done({ ...result, plan: { ...state.plan, routines: result.plan.routines } });
}

export const engine = {
  info: () => 'Con reglas y tu historial',
  suggestions: ['Más corta', 'Más espalda', 'Sin barra', 'Con superseries', 'Descansos más cortos', 'Un día menos', 'Otra versión'],
  create, change, moveDay
};
