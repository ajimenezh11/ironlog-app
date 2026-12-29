/**
 * servicios/nutricion.js
 * nutrition: acceso a los datos de nutrición de la API.
 *  - foods          catálogo de alimentos (valores por 100 g)
 *  - meals          diario: cada apunte es un alimento, una cantidad, un día y una comida
 *  - weights        peso corporal, como mucho uno por día
 *  - nutritionGoal  objetivo diario (un único objeto, no una lista)
 *
 * Cada apunte del diario guarda foodId (la relación con el alimento) y también una
 * copia del nombre y las calorías: si luego se corrige o se borra el alimento, los
 * días anteriores no cambian.
 *
 * A diferencia de las rutinas, aquí no se descarga todo al arrancar: el diario crece
 * cada día y se pide solo el periodo que se va a mostrar.
 */
import { env } from '../environment.js';
import { http } from './http.js';

const R = env.RESOURCES;
const one = (resource, id) => resource + '/' + encodeURIComponent(id);

let goalCache = null; // el objetivo lo usan varias páginas: se pide una vez

export const nutrition = {
  // ---------- Alimentos ----------
  /** Página de alimentos filtrada en la API: { rows, total } */
  async pageFoods({ page = 1, text = '', group = '', source = '', size = env.CATALOG_PAGE_SIZE }) {
    const res = await http.get(R.foods, {
      _page: page, _limit: size, _sort: 'name', _order: 'asc',
      name_like: text ? http.likeValue(text) : '', group, source
    });
    return { rows: res.data || [], total: res.total || 0 };
  },
  async getFood(id) { return (await http.get(one(R.foods, id))).data; },
  async favorites() { return (await http.get(R.foods, { favorite: true, _sort: 'name', _order: 'asc' })).data || []; },
  /** Alimento propio con ese código de barras, o null. */
  async foodByBarcode(barcode) {
    if (!barcode) return null; // sin código, el filtro se perdería y la API devolvería el primer alimento
    return (await http.get(R.foods, { barcode, _limit: 1 })).data[0] || null;
  },
  /** ¿Hay otro alimento con el mismo nombre y marca? (^ y $ obligan a que coincida entero) */
  async foodExists(name, brand, selfId) {
    const { data } = await http.get(R.foods, { name_like: '^' + http.likeValue(name) + '$' });
    return data.some(f => String(f.id) !== String(selfId) && (f.brand || '').toLowerCase() === (brand || '').toLowerCase());
  },
  async createFood(food) { return (await http.post(R.foods, food)).data; },
  async updateFood(id, food) { return (await http.put(one(R.foods, id), food)).data; },
  /** PATCH: solo viaja el campo que cambia. */
  async setFavorite(id, favorite) { return (await http.patch(one(R.foods, id), { favorite })).data; },
  async deleteFood(id) { await http.del(one(R.foods, id)); },
  /** Cuántas veces aparece un alimento en el diario (total que da la API, sin traer los apuntes). */
  async timesLogged(foodId) { return (await http.get(R.meals, { foodId, _page: 1, _limit: 1 })).total; },

  // ---------- Diario ----------
  /** Apuntes entre dos días, incluidos ('AAAA-MM-DD' se ordena igual como texto que como fecha). */
  async mealsBetween(from, to) {
    return (await http.get(R.meals, { date_gte: from, date_lte: to, _sort: 'createdAt', _order: 'asc' })).data || [];
  },
  /** Últimos alimentos apuntados, sin repetir, con la cantidad de la última vez. */
  async recentMeals(max) {
    const { data } = await http.get(R.meals, { _sort: 'createdAt', _order: 'desc', _limit: 60 });
    const seen = new Set();
    return data.filter(m => !seen.has(m.foodId) && seen.add(m.foodId)).slice(0, max);
  },
  async addMeal(entry) { return (await http.post(R.meals, Object.assign({ createdAt: new Date().toISOString() }, entry))).data; },
  async updateMeal(id, changes) { return (await http.patch(one(R.meals, id), changes)).data; },
  async deleteMeal(id) { await http.del(one(R.meals, id)); },

  // ---------- Peso ----------
  async weights() { return (await http.get(R.weights, { _sort: 'date', _order: 'asc' })).data || []; },
  /** Un peso por día: si ese día ya tiene uno, se corrige en vez de añadir otro. */
  async saveWeight(date, kg) {
    const { data } = await http.get(R.weights, { date });
    return data.length ? (await http.patch(one(R.weights, data[0].id), { kg })).data : (await http.post(R.weights, { date, kg })).data;
  },
  async deleteWeight(id) { await http.del(one(R.weights, id)); },

  // ---------- Objetivo ----------
  /** Objetivo diario, o null si todavía no se ha calculado. */
  async goal() {
    if (!goalCache) goalCache = (await http.get(R.goal)).data || {};
    return goalCache.kcal ? goalCache : null;
  },
  async saveGoal(goal) {
    goalCache = (await http.put(R.goal, goal)).data;
    return goalCache;
  }
};
