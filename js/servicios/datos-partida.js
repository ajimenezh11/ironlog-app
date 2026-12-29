/**
 * servicios/datos-partida.js
 * Con qué se empieza. db.seed.json trae los catálogos de ejercicios y alimentos y, para la prueba
 * sin cuenta, las rutinas, los entrenamientos y las comidas de una persona inventada.
 */
import { addDays, isoDay } from '../utilidades/fechas.js';

const EMPTY = { routines: [], programs: [], sessions: [], meals: [], weights: [], nutritionGoal: {}, settings: {}, profile: {} };

async function readSeed() {
  const res = await fetch('db.seed.json');
  if (!res.ok) throw new Error('No se han podido cargar los catálogos (' + res.status + ')');
  return res.json();
}

/** Lo que tiene una cuenta nueva: los catálogos y nada más. */
export async function catalogs() {
  const { exercises, foods } = await readSeed();
  return { ...structuredClone(EMPTY), exercises, foods: foods.map(f => ({ ...f, favorite: false })) };
}

/** Datos de la prueba. Con empty: true quedan los catálogos y las rutinas, sin nada apuntado. */
export async function sampleData(empty = false) {
  const seed = await readSeed();
  const db = { ...structuredClone(EMPTY), ...moveDates(seed) };
  return empty ? { ...structuredClone(EMPTY), exercises: db.exercises, foods: db.foods, routines: db.routines } : db;
}

/** Mueve las fechas de los datos de ejemplo para que terminen hoy, sea cual sea el día en que se abran. */
export function moveDates(db, today = isoDay()) {
  const last = db.meals.reduce((max, m) => (m.date > max ? m.date : max), '');
  if (!last) return db;
  const days = Math.round((Date.parse(today) - Date.parse(last)) / 86400000);
  // Los momentos exactos llevan hora: se cambia el día y se deja la hora como estaba
  const move = date => date.length === 10 ? addDays(date, days) : addDays(date.slice(0, 10), days) + date.slice(10);
  db.sessions.forEach(s => { s.date = move(s.date); });
  db.programs.forEach(p => { p.start = move(p.start); });
  db.weights.forEach(w => { w.date = move(w.date); });
  db.meals.forEach(m => { m.date = move(m.date); m.createdAt = move(m.createdAt); });
  return db;
}
