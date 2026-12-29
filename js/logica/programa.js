/**
 * logica/programa.js
 * El plan guardado es un bloque de 4 semanas: cada una pide un esfuerzo distinto y la última sirve
 * para recuperar. Aquí se sabe en qué semana estás y qué cambia en la sesión de hoy.
 * RIR = repeticiones que te guardas en cada serie («repeticiones en reserva»).
 */
import { isoDay, toDate } from '../utilidades/fechas.js';

export const WEEKS = [
  { week: 1, label: 'Toma de contacto', rir: 3, detail: 'Elige pesos con los que te sobren 3 repeticiones.' },
  { week: 2, label: 'Más carga', rir: 2, detail: 'Sube el peso donde llegaste al máximo de repeticiones.' },
  { week: 3, label: 'La más dura', rir: 1, detail: 'Una serie más en el primer ejercicio y casi al límite.' },
  { week: 4, label: 'Descarga', rir: 4, detail: 'La mitad de series con el mismo peso, para recuperar.' }
];

/** Semana del bloque: { week, info, finished, left } (left = días que quedan para terminarlo). */
export function programWeek(program, today = isoDay()) {
  const days = Math.round((toDate(today) - toDate(program.start)) / 86400000);
  const week = Math.max(1, Math.floor(days / 7) + 1);
  const finished = week > WEEKS.length;
  return { week: Math.min(week, WEEKS.length), info: WEEKS[Math.min(week, WEEKS.length) - 1], finished, left: Math.max(0, WEEKS.length * 7 - days) };
}

/** Ejercicios de una rutina con las series que tocan en esa semana. */
export function applyWeek(items, week) {
  return items.map((item, i) => {
    if (week === 3 && i === 0) return { ...item, sets: item.sets + 1 };
    if (week === 4) return { ...item, sets: Math.max(1, Math.ceil(item.sets / 2)) };
    return item;
  });
}

/** Bloque en marcha al que pertenece una rutina, o null. */
export function programOf(programs, routineId, today = isoDay()) {
  return programs.find(p => p.routines.map(String).includes(String(routineId)) && !programWeek(p, today).finished) || null;
}
