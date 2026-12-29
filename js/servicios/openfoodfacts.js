/**
 * servicios/openfoodfacts.js
 * Búsqueda de productos envasados en Open Food Facts, una base de datos pública y
 * colaborativa (licencia ODbL: hay que citarla). Solo lectura y sin clave.
 *
 *  GET {OFF_URL}/search?q=yogur&langs=es,en&page_size=20&fields=code,product_name,brands,nutriments
 *   → { hits: [{ code, product_name, brands: ['xx:marca'], nutriments: { 'energy-kcal_100g', … } }], count, … }
 *
 * - La API limita las búsquedas por minuto y pide no buscar en cada tecla: la página
 *   solo busca al pulsar «Buscar», y aquí se guardan los resultados ya pedidos.
 * - Los datos los suben los usuarios y pueden venir incompletos: normalizeProduct()
 *   comprueba cada campo y descarta los productos sin nombre o sin calorías.
 */
import { env } from '../environment.js';
import { http } from './http.js';

const FIELDS = 'code,product_name,brands,nutriments';
const SERVICE = 'Open Food Facts';
const cache = new Map(); // consulta → productos, mientras dure la visita

const round1 = n => Math.round(n * 10) / 10;

/** Número de un nutriente por 100 g, o 0 si no viene o no es un número razonable. */
function grams(nutriments, key) {
  const n = Number(nutriments[key]);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? round1(n) : 0;
}

/** Convierte un producto de la API al formato de la app, o null si no sirve. */
export function normalizeProduct(hit) {
  if (!hit || !hit.product_name || !hit.nutriments) return null;
  const n = hit.nutriments;
  // Algunos productos solo traen kilojulios: 1 kcal = 4,184 kJ
  const kcal = Number(n['energy-kcal_100g'] !== undefined ? n['energy-kcal_100g'] : n['energy-kj_100g'] / 4.184);
  if (!Number.isFinite(kcal) || kcal < 0 || kcal > 900) return null;
  return {
    name: String(hit.product_name).trim().slice(0, 80),
    // Las marcas llegan con un prefijo de idioma: «xx:Carrefour»
    brand: (Array.isArray(hit.brands) ? hit.brands : []).map(b => String(b).replace(/^\w\w:/, '')).join(', ').slice(0, 60),
    kcal: Math.round(kcal),
    protein: grams(n, 'proteins_100g'),
    carbs: grams(n, 'carbohydrates_100g'),
    fat: grams(n, 'fat_100g'),
    barcode: String(hit.code || ''),
    source: 'openfoodfacts'
  };
}

async function query(q) {
  if (cache.has(q)) return cache.get(q);
  const data = await http.external(env.OFF_URL, '/search', { q, langs: 'es,en', page_size: 20, fields: FIELDS }, SERVICE);
  if (!data || !Array.isArray(data.hits)) throw new http.HttpError(SERVICE + ' ha devuelto datos con un formato inesperado', 200, env.OFF_URL);
  const products = data.hits.map(normalizeProduct).filter(Boolean);
  cache.set(q, products);
  return products;
}

export const openFoodFacts = {
  /** Productos cuyo nombre o marca coincide con el texto. */
  search(text) {
    // En su sintaxis de búsqueda estos signos son operadores: se quitan para buscar solo palabras
    return query(String(text).replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').replace(/\s+/g, ' ').trim());
  },
  /** Producto con ese código de barras, o null si no está. */
  async byBarcode(code) {
    const [product] = await query('code:"' + code + '"');
    return product || null;
  }
};
