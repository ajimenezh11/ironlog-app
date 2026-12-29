/**
 * servicios/rangos.js
 * Junta lo que hace falta para calcular los rangos (logica/rangos.js): los entrenamientos, el peso y el sexo.
 * El sexo solo sirve para elegir con qué marcas se compara.
 */
import { promotions, ranking } from '../logica/rangos.js';
import { isoDay } from '../utilidades/fechas.js';
import { store } from './datos.js';
import { nutrition } from './nutricion.js';

/** Peso y sexo, de donde ya estén: la última pesada, el objetivo de calorías o la ficha del generador. */
async function body() {
  const profile = store.getProfile() || {};
  const [goal, weights] = await Promise.all([nutrition.goal(), nutrition.weights()]);
  const last = weights[weights.length - 1];
  return { sex: profile.sex || (goal && goal.sex) || '', weight: Number(last ? last.kg : (goal && goal.weight) || profile.weight) || 0 };
}
const isReady = ({ sex, weight }) => ['hombre', 'mujer'].includes(sex) && weight >= 30 && weight <= 250;

export const ranks = {
  /** { body, all }: all es null si falta el peso o el sexo. */
  async load(sessions = store.state.sessions) {
    const who = await body();
    return { body: who, all: isReady(who) ? ranking(sessions, store.exerciseList(), who) : null };
  },

  /** Lo que ha subido con una sesión que ya está guardada: { all, up }; null si falta el peso o el sexo. */
  async after(session) {
    const { body: who, all } = await ranks.load();
    if (!all) return null;
    const before = ranking(store.state.sessions.filter(s => s.id !== session.id), store.exerciseList(), who);
    return { all, up: promotions(before, all) };
  },

  /** Guarda el sexo y, si se ha escrito, el peso de hoy. */
  async saveBody({ sex, weight }) {
    if (weight) await nutrition.saveWeight(isoDay(), weight);
    store.saveProfile({ ...(store.getProfile() || {}), sex });
  }
};
