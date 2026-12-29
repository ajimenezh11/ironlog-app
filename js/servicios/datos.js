/**
 * servicios/datos.js
 * store: acceso a los datos del entrenamiento (los de nutrición están en nutricion.js).
 *
 * - Rutinas, bloques, ejercicios, sesiones, ajustes y la ficha del generador se piden y se guardan con
 *   http.js. Al arrancar se descargan una vez y se mantienen en memoria para que Hoy, Entrenar y
 *   Progreso no repitan peticiones.
 * - Los listados paginados (Rutinas, Ejercicios e Historial) piden cada página.
 * - En localStorage solo queda el entrenamiento a medias (borrador), que es de este dispositivo.
 */
import { env } from '../environment.js';
import { toApiRoutine } from '../logica/generador.js';
import { isoDay } from '../utilidades/fechas.js';
import { http } from './http.js';

const R = env.RESOURCES;
const LOCAL = { draft: 'ironlog:draft', owner: 'ironlog:owner' };
const DEFAULT_SETTINGS = { increment: 2.5, maxMinutes: 90, sound: true, barKg: 20, barZKg: 10 };

const state = { exercises: {}, routines: [], programs: [], sessions: [], settings: Object.assign({}, DEFAULT_SETTINGS), profile: null, loaded: false };

function readLocal(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
}
function writeLocal(key, value) {
  try {
    value === null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* almacenamiento lleno o bloqueado: no es crítico */ }
}

const byId = id => String(id);

export const store = {
  get state() { return state; },

  /** Carga ejercicios, rutinas, bloques, sesiones, ajustes y ficha. Lanza HttpError si no se puede. */
  async load() {
    const [ex, ro, pr, se, settings, profile] = await Promise.all([
      http.get(R.exercises, { _sort: 'name', _order: 'asc' }),
      http.get(R.routines),
      http.get(R.programs),
      http.get(R.sessions, { _sort: 'date', _order: 'asc' }),
      http.get(R.settings),
      http.get(R.profile)
    ]);
    if (![ex, ro, pr, se].every(r => Array.isArray(r.data))) {
      throw new http.HttpError('Los datos han llegado con un formato inesperado', 200, '');
    }
    state.exercises = {};
    ex.data.forEach(e => { state.exercises[byId(e.id)] = e; });
    state.routines = ro.data.map(r => Object.assign({ items: [] }, r));
    state.programs = pr.data;
    state.sessions = se.data;
    state.settings = Object.assign({}, DEFAULT_SETTINGS, settings.data);
    state.profile = Object.keys(profile.data).length ? profile.data : null;
    state.loaded = true;
    return state;
  },

  // ---------- Ejercicios ----------
  getExercise(id) { return state.exercises[byId(id)] || null; },
  exerciseList() { return Object.values(state.exercises).sort((a, b) => a.name.localeCompare(b.name, 'es')); },
  /** Página de ejercicios filtrada en la API: { rows, total } */
  async pageExercises({ page, text, muscle, equipment }) {
    const res = await http.get(R.exercises, {
      _page: page, _limit: env.CATALOG_PAGE_SIZE, _sort: 'name', _order: 'asc',
      name_like: text ? http.likeValue(text) : '', muscle, equipment
    });
    return { rows: res.data || [], total: res.total || 0 };
  },
  async createExercise(data) {
    const { data: saved } = await http.post(R.exercises, Object.assign({ source: 'propio' }, data));
    state.exercises[byId(saved.id)] = saved;
    return saved;
  },
  async updateExercise(id, data) {
    const { data: saved } = await http.put(R.exercises + '/' + encodeURIComponent(id), Object.assign({}, data, { id }));
    state.exercises[byId(saved.id)] = saved;
    return saved;
  },
  async deleteExercise(id) {
    await http.del(R.exercises + '/' + encodeURIComponent(id));
    delete state.exercises[byId(id)];
  },
  /** Rutinas que usan un ejercicio (regla: no se puede borrar si alguna lo usa). */
  routinesUsing(exId) { return state.routines.filter(r => r.items.some(i => byId(i.exId) === byId(exId))); },
  sessionsUsing(exId) { return state.sessions.filter(s => s.entries.some(e => byId(e.exId) === byId(exId))).length; },

  // ---------- Rutinas ----------
  getRoutine(id) { return state.routines.find(r => byId(r.id) === byId(id)) || null; },
  async fetchRoutine(id) {
    const { data } = await http.get(R.routines + '/' + encodeURIComponent(id));
    return Object.assign({ items: [] }, data);
  },
  async pageRoutines({ page, text }) {
    const res = await http.get(R.routines, {
      _page: page, _limit: env.PAGE_SIZE, _sort: 'name', _order: 'asc',
      name_like: text ? http.likeValue(text) : ''
    });
    return { rows: (res.data || []).map(r => Object.assign({ items: [] }, r)), total: res.total || 0 };
  },
  async createRoutine(data) {
    const { data: saved } = await http.post(R.routines, Object.assign({ items: [], notes: '', day: '', generated: false }, data));
    state.routines.push(saved);
    return saved;
  },
  async updateRoutine(routine) {
    const { data: saved } = await http.put(R.routines + '/' + encodeURIComponent(routine.id), routine);
    const i = state.routines.findIndex(r => byId(r.id) === byId(saved.id));
    if (i >= 0) state.routines[i] = saved; else state.routines.push(saved);
    return saved;
  },
  async deleteRoutine(id) {
    await http.del(R.routines + '/' + encodeURIComponent(id));
    state.routines = state.routines.filter(r => byId(r.id) !== byId(id));
  },

  // ---------- Bloques de 4 semanas ----------
  async createProgram(data) {
    const { data: saved } = await http.post(R.programs, data);
    state.programs.push(saved);
    return saved;
  },
  async updateProgram(program) {
    const { data: saved } = await http.put(R.programs + '/' + encodeURIComponent(program.id), program);
    state.programs = state.programs.map(p => (byId(p.id) === byId(saved.id) ? saved : p));
    return saved;
  },
  async deleteProgram(id) {
    await http.del(R.programs + '/' + encodeURIComponent(id));
    state.programs = state.programs.filter(p => byId(p.id) !== byId(id));
  },
  /**
   * Guarda un plan del generador: sus rutinas y el bloque que las une.
   *  - Si el plan viene de un bloque guardado (plan.programId), actualiza sus rutinas y borra las que sobran.
   *  - replace: bloque anterior que se sustituye; sus rutinas generadas se borran al final.
   * Cada rutina guardada recuerda su id, así que si algo falla se puede reintentar sin duplicar nada.
   */
  async savePlan(plan, { profile, replace = null, onStep = () => {} }) {
    for (const r of plan.routines) {
      const body = toApiRoutine(r);
      const mine = r.id === undefined ? null : store.getRoutine(r.id);
      // Una rutina hecha a mano lo sigue siendo aunque se cambie desde el plan
      const saved = mine ? await store.updateRoutine({ ...body, id: r.id, generated: mine.generated, notes: mine.notes }) : await store.createRoutine(body);
      r.id = saved.id;
      onStep();
    }
    const old = plan.programId ? state.programs.find(p => byId(p.id) === byId(plan.programId)) : null;
    const request = { ...profile }; // lo que se pidió; el peso y la altura ya están en la ficha
    delete request.weight;
    delete request.height;
    const data = { name: plan.split, goal: profile.goal, why: plan.why, engine: plan.engine, profile: request, routines: plan.routines.map(r => r.id), start: old ? old.start : isoDay() };
    const program = old ? await store.updateProgram({ ...old, ...data }) : await store.createProgram(data);
    const keep = new Set(program.routines.map(byId));
    const previous = [old, replace].filter(Boolean).flatMap(p => p.routines.map(byId));
    for (const id of previous.filter(x => !keep.has(x))) {
      const routine = store.getRoutine(id);
      if (routine && routine.generated) await store.deleteRoutine(id); // las que hiciste tú se quedan
    }
    if (replace && (!old || byId(replace.id) !== byId(old.id))) await store.deleteProgram(replace.id);
    return program;
  },

  // ---------- Sesiones ----------
  /** Página del historial, de la más reciente a la más antigua. `days` limita a los últimos N días. */
  async pageSessions({ page, text, days }) {
    const res = await http.get(R.sessions, {
      _page: page, _limit: env.CATALOG_PAGE_SIZE, _sort: 'date', _order: 'desc',
      routineName_like: text ? http.likeValue(text) : '',
      date_gte: days ? new Date(Date.now() - days * 86400000).toISOString() : ''
    });
    return { rows: res.data || [], total: res.total || 0 };
  },
  async addSession(session) {
    const { data: saved } = await http.post(R.sessions, session);
    state.sessions.push(saved);
    state.sessions.sort((a, b) => a.date.localeCompare(b.date));
    return saved;
  },
  async deleteSession(id) {
    await http.del(R.sessions + '/' + encodeURIComponent(id));
    state.sessions = state.sessions.filter(s => byId(s.id) !== byId(id));
  },

  // ---------- Ajustes y ficha del generador ----------
  async updateSettings(patch) {
    const { data } = await http.put(R.settings, Object.assign({}, state.settings, patch));
    state.settings = data;
  },
  getProfile() { return state.profile; },
  /** Lo último que se pidió en el generador. Solo sirve para no volver a escribirlo: si no se guarda, no pasa nada. */
  saveProfile(profile) {
    state.profile = profile;
    http.put(R.profile, profile).catch(err => console.warn('No se ha guardado la ficha del generador', err));
  },

  // ---------- Entrenamiento a medias, en este dispositivo ----------
  getDraft() { return readLocal(LOCAL.draft); },
  saveDraft(draft) { writeLocal(LOCAL.draft, draft); },
  clearDraft() { writeLocal(LOCAL.draft, null); },
  /** Apunta quién usa este dispositivo (null si ha salido). Si no es la misma persona, se borra lo que dejó a medias la anterior. */
  claimDevice(who) {
    if (readLocal(LOCAL.owner) !== who) store.clearDraft();
    writeLocal(LOCAL.owner, who);
  },

  /** Copia de seguridad: todos los datos en un JSON (GET /db los devuelve juntos). */
  async exportJSON() {
    const { data } = await http.get('db');
    return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, data), null, 2);
  }
};

