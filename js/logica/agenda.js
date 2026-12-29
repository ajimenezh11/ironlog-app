/**
 * logica/agenda.js
 * Qué toca entrenar: junta las rutinas, el bloque en marcha y lo que ya se ha hecho esta semana.
 * Función pura: recibe los datos y la fecha.
 */
import { WEEK_DAYS } from '../dominio/catalogo.js';
import { addDays, isoDay, weekOf } from '../utilidades/fechas.js';
import { programWeek } from './programa.js';

/**
 * Devuelve {
 *   program: bloque en marcha o null · week: semana del bloque ({ week, info, finished… })
 *   next: { routine, days } rutina que toca y cuántos días faltan (0 = hoy) o null
 *   days: los siete días de esta semana [{ iso, name, planned, session, today }]
 *   done, total: sesiones hechas y previstas esta semana · today: sesión de hoy o null
 * }
 */
export function agenda({ routines, programs, sessions }, today = isoDay()) {
  const ready = routines.filter(r => r.items.length);
  const program = programs[programs.length - 1] || null; // el último que se guardó es el que está en marcha
  const week = program ? programWeek(program, today) : null;
  const mine = program ? ready.filter(r => program.routines.map(String).includes(String(r.id))) : [];
  const plan = mine.length ? mine : ready;

  const byDay = new Map();
  sessions.forEach(s => byDay.set(isoDay(s.date), s));
  const days = weekOf(today).map((iso, i) => ({
    iso, name: WEEK_DAYS[i], planned: plan.find(r => r.day === WEEK_DAYS[i]) || null, session: byDay.get(iso) || null, today: iso === today
  }));
  const done = days.filter(d => d.session).length;
  const planned = days.filter(d => d.planned).length;

  return {
    program, week, days, done, total: Math.max(done, planned || Math.min(plan.length, 6)),
    today: byDay.get(today) || null, next: nextRoutine(plan, sessions, today, !!byDay.get(today))
  };
}

/** La primera rutina con día fijo a partir de hoy; si ninguna tiene día, la que va después de la última. */
function nextRoutine(plan, sessions, today, trainedToday) {
  if (!plan.length) return null;
  if (plan.some(r => r.day)) {
    for (let i = trainedToday ? 1 : 0; i <= 7; i++) {
      const name = WEEK_DAYS[weekOf(addDays(today, i)).indexOf(addDays(today, i))];
      const routine = plan.find(r => r.day === name);
      if (routine) return { routine, days: i };
    }
  }
  const last = sessions[sessions.length - 1];
  const i = last ? plan.findIndex(r => String(r.id) === String(last.routineId)) : -1;
  return { routine: plan[(i + 1) % plan.length], days: trainedToday ? 1 : 0 };
}
