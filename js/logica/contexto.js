/**
 * logica/contexto.js
 * Resume el historial de entrenamientos para el generador: qué ejercicios haces ya y con qué pesos,
 * cuáles llevan tiempo sin mejorar, cuántas series haces y qué músculos están ya descansados.
 * Funciones puras: reciben los datos y devuelven el resumen.
 */
import { countSets } from './generador.js';
import { logic } from './progreso.js';

const HOUR = 3600000, DAY = 24 * HOUR;
const WEEKS = 8; // hasta dónde se mira

/**
 * ¿Mejora un ejercicio? Compara el mejor 1RM estimado de las 3 últimas sesiones (to) con el mejor de
 * antes (from). Con menos de 5 sesiones no se puede saber.
 */
function trendOf(series) {
  const best = list => Math.max(...list.map(p => p.oneRM));
  const to = best(series.slice(-3)), from = series.length < 5 ? 0 : best(series.slice(0, -3));
  if (!from) return { trend: 'poco', from: to, to }; // pocas sesiones o sin peso
  return { trend: to > from * 1.01 ? 'sube' : to < from * 0.97 ? 'baja' : 'estancado', from, to };
}

/** Lo que sabe la app de cómo entrenas: { sessions, perWeek, known, weekSets } */
export function trainingContext(sessions, exercises, now = Date.now()) {
  const byId = new Map(exercises.map(e => [String(e.id), e]));
  const recent = sessions.filter(s => Date.parse(s.date) > now - WEEKS * 7 * DAY);
  const ids = [...new Set(recent.flatMap(s => s.entries.map(e => String(e.exId))))].filter(id => byId.has(id));
  const known = ids.map(id => {
    const series = logic.progressSeries(recent, id);
    const last = logic.lastEntry(recent, id);
    if (!last) return null;
    const lastKg = Math.max(...last.sets.map(s => s.kg));
    const { trend, from, to } = trendOf(series);
    return {
      id, name: byId.get(id).name, times: series.length, lastKg,
      lastReps: Math.max(...last.sets.filter(s => s.kg === lastKg).map(s => s.reps)),
      oneRM: Math.max(...series.map(p => p.oneRM)), trend, from, to, stalled: trend === 'estancado' || trend === 'baja'
    };
  }).filter(Boolean).sort((a, b) => b.times - a.times);

  const first = recent.length ? Date.parse(recent[0].date) : now;
  const weeks = Math.max(1, Math.min(WEEKS, (now - first) / (7 * DAY)));
  return { sessions: recent.length, perWeek: Math.round(recent.length / weeks * 10) / 10, known, weekSets: setsSince(sessions, byId, now - 7 * DAY) };
}

/** Cómo vas de fuerza en general: { measured, up, stalled, best } (best = el ejercicio que más ha subido). */
export function strengthSummary(known) {
  const measured = known.filter(k => k.trend !== 'poco');
  const up = measured.filter(k => k.trend === 'sube').sort((a, b) => b.to / b.from - a.to / a.from);
  return { measured, up, stalled: measured.filter(k => k.stalled), best: up[0] || null };
}

/** Series por músculo (directas y medias indirectas) desde un momento dado. */
function setsSince(sessions, byId, from) {
  const routines = sessions.filter(s => Date.parse(s.date) > from)
    .map(s => ({ items: s.entries.map(e => ({ exId: e.exId, sets: e.sets.filter(x => x.done).length })) }));
  return countSets(routines, byId);
}

/** Horas que tarda en recuperarse cada músculo después de una sesión dura (unas 10 series). */
const RECOVERY_HOURS = { pecho: 60, espalda: 72, pierna: 72, hombro: 48, biceps: 48, triceps: 48, gemelos: 36, abdominales: 24 };

/**
 * Estado de cada músculo: { pecho: { ready: 0 a 1, state: 'listo' | 'casi' | 'descanso', days } }.
 * Cada sesión cansa según sus series y ese cansancio baja en línea recta hasta desaparecer.
 * Es una estimación para elegir qué entrenar, no una medida.
 */
export function recovery(sessions, exercises, now = Date.now()) {
  const byId = new Map(exercises.map(e => [String(e.id), e]));
  const out = Object.fromEntries(Object.keys(RECOVERY_HOURS).map(m => [m, { tired: 0, days: null }]));
  sessions.filter(s => Date.parse(s.date) > now - 7 * DAY).forEach(s => {
    const hours = (now - Date.parse(s.date)) / HOUR;
    const sets = setsSince([s], byId, 0);
    Object.entries(sets).forEach(([m, n]) => {
      if (!out[m] || !n) return;
      const load = Math.min(1, n / 10);
      out[m].tired += load * Math.max(0, 1 - hours / (RECOVERY_HOURS[m] * (0.5 + load / 2)));
      if (n >= 2) out[m].days = Math.min(out[m].days == null ? 99 : out[m].days, Math.floor(hours / 24));
    });
  });
  return Object.fromEntries(Object.entries(out).map(([m, { tired, days }]) => {
    const ready = Math.max(0, 1 - tired);
    return [m, { ready, days, state: ready >= 0.85 ? 'listo' : ready >= 0.55 ? 'casi' : 'descanso' }];
  }));
}
