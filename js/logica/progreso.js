/**
 * logica/progreso.js
 * Toda la "inteligencia" de la app: 1RM estimado, sugerencia de peso
 * (sobrecarga progresiva), récords personales y volumen semanal.
 * Son funciones puras: reciben datos y devuelven resultados.
 */
import { ASSISTED } from '../dominio/marcas.js';
import { isoDay } from '../utilidades/fechas.js';
import { kgText } from '../utilidades/formato.js';

const DAY = 24 * 60 * 60 * 1000;
/** ¿Los kilos de este ejercicio son ayuda? Entonces se progresa quitándolos y no hay récord de peso. */
const isAssisted = exId => ASSISTED.includes(String(exId));

/** 1RM estimado con la fórmula de Epley: peso × (1 + reps / 30). */
function epley(kg, reps) {
  if (!kg || !reps) return 0;
  if (reps === 1) return kg;
  return kg * (1 + reps / 30);
}

function round(n, step) {
  step = step || 0.5;
  return Math.round(n / step) * step;
}

/** Devuelve las entradas (de más antigua a más reciente) de un ejercicio. */
function historyFor(sessions, exId) {
  const out = [];
  sessions.forEach(s => {
    s.entries.forEach(e => {
      if (String(e.exId) === String(exId)) {
        const done = e.sets.filter(x => x.done && x.kg >= 0 && x.reps > 0);
        if (done.length) out.push({ date: s.date, sessionId: s.id, sets: done });
      }
    });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function lastEntry(sessions, exId) {
  const h = historyFor(sessions, exId);
  return h.length ? h[h.length - 1] : null;
}

/**
 * Peso para hacer `reps` repeticiones dejando `rir` en reserva, calculado con el mejor 1RM estimado de
 * las últimas 4 sesiones de ese ejercicio. Se redondea hacia abajo a un peso que se pueda montar.
 */
function weightFor(sessions, exId, reps, rir, step) {
  const recent = historyFor(sessions, exId).slice(-4);
  const best = Math.max(0, ...recent.flatMap(h => h.sets.map(s => epley(s.kg, s.reps))));
  if (!best) return null;
  return Math.max(step, Math.floor(best / (1 + (reps + rir) / 30) / step) * step);
}

/**
 * Qué hacer hoy en un ejercicio (doble progresión): primero se suben repeticiones dentro del rango
 * [reps, repsMax]; cuando todas las series llegan al máximo, se sube el peso y se vuelve al mínimo.
 * - unit: 'seg' en los ejercicios que se miden en segundos, que progresan de 5 en 5.
 * - Si el rango de hoy es otro (de 6-8 a 12-15, por ejemplo), el peso sale del 1RM estimado.
 */
function suggestion(sessions, item, increment, unit) {
  const seconds = unit === 'seg';
  const step = seconds ? 5 : 1;
  const min = item.reps;
  const max = Math.max(item.repsMax || item.reps, min);
  const last = lastEntry(sessions, item.exId);
  if (!last) return { kg: seconds ? 0 : null, reps: min, reason: seconds ? 'Primera vez: aguanta con buena postura' : 'Primera vez: elige un peso con el que te sobren 2 o 3 repeticiones', up: false };

  const assisted = isAssisted(item.exId);
  const topKg = (assisted ? Math.min : Math.max).apply(null, last.sets.map(s => s.kg));
  const workSets = last.sets.filter(s => s.kg === topKg);
  const enoughSets = workSets.length >= item.sets;
  const lowest = Math.min.apply(null, workSets.map(s => s.reps));
  const easy = workSets.every(s => s.rir >= 3); // anotaste que te sobraban 3 o más en todas

  if (topKg > 0 && !seconds && !assisted && (lowest + 2 < min || lowest > max + 2)) {
    const kg = weightFor(sessions, item.exId, min, 2, increment);
    return { kg, reps: min, reason: 'Cambia el rango de repeticiones: peso calculado con tus últimas marcas', up: kg > topKg };
  }
  if (enoughSets && lowest >= max) {
    if (seconds) return { kg: topKg, reps: max + step, reason: 'Llegaste a ' + max + ' segundos: prueba con 5 más', up: true };
    if (topKg === 0) return { kg: 0, reps: max + 2, reason: 'Sin peso y llegaste al máximo: prueba con 2 repeticiones más', up: true };
    if (assisted) return { kg: Math.max(0, round(topKg - increment, 0.25)), reps: min, reason: 'Llegaste a ' + max + ' en todas las series: quita ayuda y vuelve a ' + min, up: true };
    return { kg: round(topKg + increment * (easy ? 2 : 1), 0.25), reps: min, reason: 'Llegaste a ' + max + ' en todas las series' + (easy ? ' y te sobraban' : '') + ': sube peso y vuelve a ' + min, up: true };
  }
  const target = enoughSets ? Math.min(max, lowest + step) : min;
  return {
    kg: topKg,
    reps: target,
    reason: min === max ? 'Repite peso hasta completar ' + item.sets + '×' + min : 'Mismo peso: busca ' + target + (seconds ? ' segundos' : ' repeticiones') + ' en todas las series',
    up: false
  };
}

/** Mejor peso y mejor 1RM estimado de un ejercicio. */
function personalRecords(sessions, exId) {
  let bestKg = 0, best1RM = 0, bestKgDate = null, best1RMDate = null;
  if (!isAssisted(exId)) historyFor(sessions, exId).forEach(h => {
    h.sets.forEach(s => {
      if (s.kg > bestKg) { bestKg = s.kg; bestKgDate = h.date; }
      const e = epley(s.kg, s.reps);
      if (e > best1RM) { best1RM = e; best1RMDate = h.date; }
    });
  });
  return { bestKg, best1RM: round(best1RM, 0.5), bestKgDate, best1RMDate };
}

/** Compara una sesión recién terminada con el historial anterior y devuelve los récords nuevos. */
function newRecords(previousSessions, session, getName) {
  const out = [];
  session.entries.forEach(e => {
    const done = e.sets.filter(s => s.done);
    if (!done.length) return;
    const before = personalRecords(previousSessions, e.exId);
    if (!before.bestKg) return; // la primera vez no cuenta como récord
    const maxKg = Math.max.apply(null, done.map(s => s.kg));
    const max1RM = Math.max.apply(null, done.map(s => epley(s.kg, s.reps)));
    if (maxKg > before.bestKg) out.push(getName(e.exId) + ': ' + kgText(maxKg) + ' kg (récord de peso)');
    else if (max1RM > before.best1RM + 0.01) out.push(getName(e.exId) + ': 1RM ' + kgText(round(max1RM)) + ' kg');
  });
  return out;
}

/** Serie temporal para la gráfica de progreso: mejor 1RM y peso máximo por sesión. */
function progressSeries(sessions, exId) {
  return historyFor(sessions, exId).map(h => ({
    date: h.date,
    oneRM: isAssisted(exId) ? 0 : round(Math.max.apply(null, h.sets.map(s => epley(s.kg, s.reps))), 0.5),
    topKg: Math.max.apply(null, h.sets.map(s => s.kg))
  }));
}

/** Volumen (series × reps × kg) por grupo muscular en los últimos 7 días. */
function weeklyVolume(sessions, getExercise, now) {
  now = now || Date.now();
  const from = now - 7 * DAY;
  const byMuscle = {};
  let sets = 0, count = 0;
  sessions.forEach(s => {
    if (new Date(s.date).getTime() < from) return;
    count++;
    s.entries.forEach(e => {
      const ex = getExercise(e.exId);
      const m = ex ? ex.muscle : 'otros';
      e.sets.forEach(x => {
        if (!x.done) return;
        sets++;
        byMuscle[m] = (byMuscle[m] || 0) + x.kg * x.reps;
      });
    });
  });
  return { byMuscle, sets, sessions: count };
}

/** Series y volumen por músculo en los últimos 7 días: { pecho: { volume, sets }, ... } */
function muscleLoad(sessions, getExercise, now) {
  now = now || Date.now();
  const from = now - 7 * DAY;
  const out = {};
  sessions.forEach(s => {
    if (new Date(s.date).getTime() < from) return;
    s.entries.forEach(e => {
      const ex = getExercise(e.exId);
      const m = ex ? ex.muscle : 'otros';
      e.sets.forEach(x => {
        if (!x.done) return;
        out[m] = out[m] || { volume: 0, sets: 0 };
        out[m].volume += x.kg * x.reps;
        out[m].sets += 1;
      });
    });
  });
  return out;
}

/** Volumen por músculo de cada una de las últimas `weeks` semanas (bloques de 7 días). */
function volumeByWeek(sessions, getExercise, weeks, now) {
  now = now || Date.now();
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const to = now - w * 7 * DAY;
    const from = to - 7 * DAY;
    const byMuscle = {};
    sessions.forEach(s => {
      const t = new Date(s.date).getTime();
      if (t < from || t >= to) return;
      s.entries.forEach(e => {
        const ex = getExercise(e.exId);
        const m = ex ? ex.muscle : 'otros';
        e.sets.forEach(x => { if (x.done) byMuscle[m] = (byMuscle[m] || 0) + x.kg * x.reps; });
      });
    });
    out.push({ label: w === 0 ? 'Esta' : '-' + w + 's', byMuscle });
  }
  return out;
}

/** Días entrenados (para el calendario) y racha de semanas seguidas con al menos 3 sesiones. */
function consistency(sessions, now) {
  now = now || Date.now();
  const days = {};
  sessions.forEach(s => { const k = isoDay(s.date); days[k] = (days[k] || 0) + 1; });
  let streak = 0;
  for (let w = 0; w < 52; w++) {
    const to = now - w * 7 * DAY, from = to - 7 * DAY;
    const n = sessions.filter(s => { const t = new Date(s.date).getTime(); return t >= from && t < to; }).length;
    if (n >= 3) streak++;
    else if (w === 0) continue; // la semana actual puede estar a medias
    else break;
  }
  return { days, streak, total: sessions.length };
}

function sessionVolume(session) {
  let v = 0;
  session.entries.forEach(e => e.sets.forEach(s => { if (s.done) v += s.kg * s.reps; }));
  return v;
}

/** Valida un par peso/repeticiones (o segundos). Devuelve un texto de error o null. */
function validateSet(kg, reps, unit) {
  if (kg === '' || kg === null || isNaN(kg)) return 'Escribe el peso';
  if (kg < 0 || kg > 500) return 'El peso debe estar entre 0 y 500 kg';
  if (Math.round(kg * 4) !== kg * 4) return 'El peso va en saltos de 0,25 kg';
  const seconds = unit === 'seg';
  if (reps === '' || reps === null || isNaN(reps)) return seconds ? 'Escribe los segundos' : 'Escribe las repeticiones';
  const max = seconds ? 600 : 100;
  if (!Number.isInteger(reps) || reps < 1 || reps > max) return (seconds ? 'Segundos' : 'Repeticiones') + ' entre 1 y ' + max;
  return null;
}

export const logic = {
  epley, round, historyFor, lastEntry, weightFor, suggestion, personalRecords, newRecords,
  progressSeries, weeklyVolume, muscleLoad, volumeByWeek, consistency,
  sessionVolume, validateSet
};
