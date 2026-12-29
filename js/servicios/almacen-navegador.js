/**
 * servicios/almacen-navegador.js
 * Guarda los datos de quien prueba IronLog sin cuenta: se quedan en este navegador (localStorage).
 * Lo usa api-local.js (load y save) y Ajustes (clear). created() dice qué ha creado la persona, para
 * poder pasarlo a su cuenta si al final se la hace.
 */
import { sampleData } from './datos-partida.js';

const KEY = 'ironlog:prueba-datos';
const EMPTY_KEY = 'ironlog:prueba-vacia';

function saved() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY));
    return db && Array.isArray(db.meals) ? db : null;
  } catch (e) { return null; } // datos estropeados o navegador sin almacenamiento
}
const isEmpty = () => { try { return localStorage.getItem(EMPTY_KEY) === 'si'; } catch (e) { return false; } };

export const browserStorage = {
  async load() { return saved() || sampleData(isEmpty()); },
  save(db) {
    // Si el navegador no deja guardar (sin espacio), la app sigue y lo apuntado se pierde al cerrarla
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('No se ha podido guardar la prueba en este navegador', e); }
  },
  /** Borra lo apuntado. Con empty, la próxima vez se empieza sin los datos de ejemplo. */
  clear(empty = false) {
    try {
      localStorage.removeItem(KEY);
      if (empty) localStorage.setItem(EMPTY_KEY, 'si'); else localStorage.removeItem(EMPTY_KEY);
    } catch (e) { /* navegador sin almacenamiento: no hay nada que borrar */ }
  },
  /** Lo que ha creado o cambiado la persona, sin lo que venía de ejemplo: [{ list, id, item }] (id null en objetos únicos). */
  async created() {
    const db = saved();
    if (!db) return [];
    const sample = await sampleData();
    const known = Object.fromEntries(Object.keys(sample).filter(k => Array.isArray(sample[k])).map(k => [k, new Map(sample[k].map(x => [String(x.id), x]))]));
    const dated = ['programs', 'sessions', 'meals', 'weights']; // sus fechas se mueven cada día: aquí solo cuentan los nuevos
    const lists = ['exercises', 'foods', 'routines', ...dated].flatMap(list => db[list]
      .filter(x => { const old = known[list].get(String(x.id)); return !old || (!dated.includes(list) && JSON.stringify(old) !== JSON.stringify(x)); })
      .map(item => ({ list, id: item.id, item })));
    const singles = ['nutritionGoal', 'settings', 'profile']
      .filter(list => db[list] && Object.keys(db[list]).length && JSON.stringify(db[list]) !== JSON.stringify(sample[list]))
      .map(list => ({ list, id: null, item: db[list] }));
    return [...lists, ...singles];
  }
};
