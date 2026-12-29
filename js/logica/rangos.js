/**
 * logica/rangos.js
 * El rango de cada ejercicio, de cada músculo y el global. Funciones puras.
 *
 *  - Ejercicio: tu mejor serie entre la marca de referencia de alguien de tu peso y tu sexo (dominio/marcas.js).
 *  - Músculo: la media de tus dos mejores ejercicios. Con uno solo cuenta el 85 %.
 *  - Global: la media de los ocho músculos. Los que no has medido cuentan cero.
 *
 * Siempre vale la mejor marca y ninguna cuenta resta al apuntar algo nuevo, así que descansar o probar un
 * ejercicio no baja el rango. Se mide en puntos, de 0 a 700: un rango son 100 y una división, la tercera parte.
 */
import { ASSISTED, CUTS, REFERENCE_WEIGHT, STANDARDS, TIERS, WOMEN } from '../dominio/marcas.js';
import { logic } from './progreso.js';

/** Músculos con rango. */
export const RANKED = Object.keys(WOMEN);
export const MAX_POINTS = 700;
const DIVISIONS = ['I', 'II', 'III'];
const TOP_LEVEL = (TIERS.length - 1) * 3;                 // el último rango no tiene divisiones
const MAX_REPS = { load: 15, body: 30 };                  // más repeticiones ya no dicen cuánta fuerza tienes
const pointsAt = level => Math.ceil(level * 100 / 3);     // puntos con los que se entra en una división

/** Puntos de una marca que es `ratio` veces la referencia. */
export function pointsFor(ratio) {
  if (!(ratio > 0)) return 0;
  const i = CUTS.findLastIndex(cut => ratio >= cut);
  if (i >= CUTS.length - 1) return MAX_POINTS;
  return Math.floor((i + (ratio - CUTS[i]) / (CUTS[i + 1] - CUTS[i])) * 100 + 1e-6);
}

/** Lo contrario: cuántas veces la referencia hay que hacer para llegar a unos puntos. */
function ratioFor(points) {
  const i = Math.min(CUTS.length - 2, Math.floor(points / 100));
  return CUTS[i] + (points / 100 - i) * (CUTS[i + 1] - CUTS[i]);
}

/**
 * Rango que corresponde a unos puntos: { points, level, tier, division, label: 'Plata II', next: 'Plata III', left, progress }.
 * left son los puntos que faltan para el siguiente y progress, de 0 a 1, lo que se lleva de la división.
 */
export function rankOf(points) {
  const level = Math.min(TOP_LEVEL, Math.floor((points + 1e-6) * 3 / 100));
  const tier = TIERS[Math.floor(level / 3)], division = level === TOP_LEVEL ? '' : DIVISIONS[level % 3];
  const top = level === TOP_LEVEL, goal = top ? MAX_POINTS : pointsAt(level + 1), from = pointsAt(level);
  return {
    points, level, tier: tier.key, division, label: labelOf(level),
    next: top ? '' : labelOf(level + 1), left: goal - points, progress: Math.min(1, (points - from) / (goal - from))
  };
}
const labelOf = level => TIERS[Math.floor(level / 3)].name + (level === TOP_LEVEL ? '' : ' ' + DIVISIONS[level % 3]);

/** Marca de referencia de un ejercicio para una persona: kilos a una repetición, repeticiones o segundos. */
function referenceFor(exercise, { sex, weight }) {
  const standard = STANDARDS[exercise.id];
  const share = sex === 'mujer' ? standard.women || WOMEN[exercise.muscle] : 1;
  if (standard.reps || standard.secs) return (standard.reps || standard.secs) * share;
  // La fuerza no crece tanto como el peso corporal: escala alométrica con exponente 2/3
  const base = REFERENCE_WEIGHT[sex];
  return (standard.load || standard.body) * share * base * Math.pow(weight / base, 2 / 3);
}

/** Lo que vale una serie en la misma unidad que su referencia. */
function valueOf(exercise, { kg, reps }, { weight }) {
  const standard = STANDARDS[exercise.id];
  if (standard.reps || standard.secs) return reps * (1 + 1.5 * kg / weight); // con peso añadido cuentan más
  const load = !standard.body ? kg : ASSISTED.includes(exercise.id) ? weight - kg : weight + kg;
  return load > 0 ? logic.epley(load, Math.min(reps, MAX_REPS[standard.body ? 'body' : 'load'])) : 0;
}

/** Rango de un ejercicio con su mejor serie, o null si no tiene marcas o no da rango. */
export function exerciseRank(exercise, sessions, body) {
  if (!STANDARDS[exercise.id] || !(exercise.muscle in WOMEN)) return null;
  const reference = referenceFor(exercise, body);
  let best = null;
  logic.historyFor(sessions, exercise.id).forEach(entry => entry.sets.forEach(set => {
    const value = valueOf(exercise, set, body);
    if (value > 0 && (!best || value > best.value)) best = { value, kg: set.kg, reps: set.reps, date: entry.date };
  }));
  return best && { id: exercise.id, name: exercise.name, muscle: exercise.muscle, best, ...rankOf(pointsFor(best.value / reference)) };
}

/**
 * La marca con la que ese ejercicio sube de división: { kg, reps } o { reps }; null si ya está arriba del todo.
 * Son las mismas repeticiones con más peso y, si es con el cuerpo, más repeticiones. step: salto de peso.
 */
export function nextMark(rank, exercise, body, step = 2.5) {
  if (!rank.next) return null;
  const standard = STANDARDS[exercise.id];
  const need = referenceFor(exercise, body) * ratioFor(pointsAt(rank.level + 1));
  const { kg, reps } = rank.best, up = n => Math.ceil(n / step - 1e-6) * step;
  if (standard.reps || standard.secs) return { kg, reps: Math.ceil(need / (1 + 1.5 * kg / body.weight) - 1e-6) };
  const r = Math.min(reps, MAX_REPS[standard.body ? 'body' : 'load']), oneRep = r === 1 ? need : need / (1 + r / 30);
  if (standard.load) return { kg: up(oneRep), reps: r };
  const assisted = ASSISTED.includes(exercise.id), less = Math.floor((body.weight - oneRep) / step + 1e-6) * step;
  if (assisted && less > 0) return { kg: less, reps: r }; // con menos ayuda
  const more = Math.ceil((need / (body.weight + (assisted ? 0 : kg)) - 1) * 30 - 1e-6);
  if (assisted) return { kg: 0, reps: Math.max(more, kg ? 1 : reps + 1) };
  return more <= MAX_REPS.body ? { kg, reps: Math.max(more, reps + 1) } : { kg: up(oneRep - body.weight), reps: r };
}

/** Puntos de un músculo a partir de los de sus ejercicios. Añadir uno flojo nunca resta. */
export function musclePoints(list) {
  const [best = 0, second = 0] = [...list].sort((a, b) => b - a);
  return Math.floor(Math.max(best * 0.85, (best + second) / 2) + 1e-6);
}

/**
 * Todos los rangos de una persona: {
 *   global: rango · muscles: { pecho: { ...rango, exercises: [rangos, del mejor al peor] } | null }
 *   measured: músculos con rango, del más alto al más bajo · missing: los que faltan por medir
 * }
 */
export function ranking(sessions, exercises, body) {
  const all = exercises.map(e => exerciseRank(e, sessions, body)).filter(Boolean).sort((a, b) => b.points - a.points);
  const muscles = Object.fromEntries(RANKED.map(m => {
    const own = all.filter(r => r.muscle === m);
    return [m, own.length ? { ...rankOf(musclePoints(own.map(r => r.points))), exercises: own } : null];
  }));
  const measured = RANKED.filter(m => muscles[m]).sort((a, b) => muscles[b].points - muscles[a].points);
  const total = measured.reduce((sum, m) => sum + muscles[m].points, 0);
  return { global: rankOf(Math.floor(total / RANKED.length)), muscles, measured, missing: RANKED.filter(m => !muscles[m]) };
}

/** Qué ha subido entre dos momentos: [{ key: 'global' o un músculo, from: rango | null, to: rango }]. */
export function promotions(before, after) {
  const up = (key, from, to) => (to && to.points > 0 && (!from || !from.points || to.level > from.level) ? [{ key, from: from && from.points ? from : null, to }] : []);
  return [...up('global', before.global, after.global), ...after.measured.flatMap(m => up(m, before.muscles[m], after.muscles[m]))];
}
