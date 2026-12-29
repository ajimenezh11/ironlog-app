/**
 * logica/sesion.js
 * El entrenamiento en curso: prepara la hoja de la sesión a partir de la rutina, sabe qué serie toca
 * ahora (también en las superseries) y cuánto hay que descansar después. Funciones puras.
 */
import { applyWeek } from './programa.js';
import { logic } from './progreso.js';

/**
 * Hoja de un ejercicio: lo que pide la rutina, el peso sugerido y sus series por hacer.
 * startKg: peso que se pone la primera vez ('' si tiene que elegirlo la persona).
 */
export function buildEntry(item, sessions, increment, unit, startKg = '') {
  const suggestion = logic.suggestion(sessions, item, increment, unit);
  if (suggestion.kg == null && startKg === 0) suggestion.reason = 'Primera vez: para cuando te queden 2 o 3 repeticiones';
  return {
    exId: item.exId, group: item.group || null,
    target: { sets: item.sets, reps: item.reps, repsMax: item.repsMax || item.reps, rest: item.rest },
    suggestion,
    sets: Array.from({ length: item.sets }, () => ({ kg: suggestion.kg == null ? startKg : suggestion.kg, reps: suggestion.reps, done: false }))
  };
}

/** Sesión nueva. startKg(exId): ver buildEntry · program: { id, week, rir } si la rutina es de un bloque en marcha. */
export function buildDraft(routine, { sessions, increment, unitOf, startKg = () => '', program = null }) {
  const items = program ? applyWeek(routine.items, program.week) : routine.items;
  return {
    routineId: routine.id, routineName: routine.name, startedAt: new Date().toISOString(),
    program, entries: items.map(item => buildEntry(item, sessions, increment, unitOf(item.exId), startKg(item.exId)))
  };
}

/** Ejercicios que se hacen juntos: los seguidos que llevan la misma letra. Devuelve listas de posiciones. */
export function blocks(entries) {
  const out = [];
  entries.forEach((e, i) => {
    const last = out[out.length - 1];
    if (e.group && last && entries[last[0]].group === e.group) last.push(i);
    else out.push([i]);
  });
  return out;
}

/** Tras mover, quitar o unir ejercicios: solo hay superserie si siguen juntos, y cada una lleva su letra. */
export function tidyGroups(items) {
  let n = 0;
  blocks(items).forEach(group => {
    const letter = group.length > 1 ? String.fromCharCode(65 + n++) : null;
    group.forEach(i => { if (letter) items[i].group = letter; else delete items[i].group; });
  });
}

/** Une un ejercicio con el siguiente en una superserie, con las mismas series los dos. */
export function pairWithNext(items, i) {
  const pair = [items[i], items[i + 1]];
  const sets = Math.max(...pair.map(x => x.sets));
  pair.forEach(x => { x.group = 'nueva'; x.sets = sets; });
  tidyGroups(items);
}

/** Deshace la superserie a la que pertenece un ejercicio. */
export function unpair(items, i) {
  const { group } = items[i];
  items.forEach(x => { if (x.group === group) delete x.group; });
  tidyGroups(items);
}

const pending = entry => entry.sets.findIndex(s => !s.done);

/**
 * Serie que toca ahora: { e, s } o null si no queda ninguna. En una superserie se van alternando:
 * toca el ejercicio al que le quedan más series por hacer. `from` es el ejercicio que se tiene abierto.
 */
export function nextSet(entries, from = 0) {
  const groups = blocks(entries);
  const start = Math.max(0, groups.findIndex(g => g.includes(from)));
  const order = groups.slice(start).concat(groups.slice(0, start));
  for (const group of order) {
    const open = group.filter(e => pending(entries[e]) >= 0).sort((a, b) => pending(entries[a]) - pending(entries[b]) || a - b);
    if (open.length) return { e: open[0], s: pending(entries[open[0]]) };
  }
  return null;
}

/** Segundos de descanso tras una serie: ninguno si falta el otro ejercicio de la superserie en esa ronda. */
export function restAfter(entries, e, s) {
  const group = blocks(entries).find(g => g.includes(e));
  const mateWaiting = group.some(i => i !== e && entries[i].sets[s] && !entries[i].sets[s].done);
  if (mateWaiting || !nextSet(entries, e)) return 0;
  return Math.max(...group.map(i => entries[i].target.rest));
}

/** Series hechas y totales. */
export function progress(entries) {
  const sets = entries.flatMap(e => e.sets);
  return { done: sets.filter(s => s.done).length, total: sets.length };
}

/** Lo que se guarda en la API: solo las series hechas, con el RIR y la nota si se han apuntado. */
export function toSession(draft, minutes) {
  return {
    routineId: draft.routineId, routineName: draft.routineName, date: new Date().toISOString(), durationMin: minutes,
    ...(draft.program ? { programId: draft.program.id, week: draft.program.week } : {}),
    entries: draft.entries.map(e => ({
      exId: e.exId,
      ...(e.note ? { note: e.note } : {}),
      sets: e.sets.filter(s => s.done).map(s => ({ kg: Number(s.kg), reps: Number(s.reps), done: true, ...(s.rir != null ? { rir: s.rir } : {}) }))
    })).filter(e => e.sets.length)
  };
}
