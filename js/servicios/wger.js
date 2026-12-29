/**
 * servicios/wger.js
 * Integración OPCIONAL con la API pública de wger (https://wger.de/api/v2/),
 * solo de lectura: sirve para rellenar el formulario de alta de un ejercicio.
 * Los datos de la app (rutinas, ejercicios, sesiones) están en la API propia.
 *
 * Estrategia:
 *  1. Se descarga una vez una lista de ejercicios (/exerciseinfo/) y se guarda
 *     en caché (localStorage) durante 24 h para no repetir peticiones.
 *  2. Las búsquedas se hacen en local sobre esa caché.
 *  3. Si wger falla, se lanza el error y la vista lo muestra: el alta
 *     manual del ejercicio sigue funcionando.
 */
import { env } from '../environment.js';
import { http } from './http.js';

const CACHE_KEY = 'ironlog:wger-cache';
const CACHE_TTL = 24 * 60 * 60 * 1000;

// Categorías de wger (en inglés) -> grupos musculares de la app
const CATEGORY_MAP = {
  abs: 'abdominales', arms: 'biceps', back: 'espalda', calves: 'gemelos',
  chest: 'pecho', legs: 'pierna', shoulders: 'hombro', cardio: 'otros'
};

let memoryCache = null;

/** Traduce el material de wger (en inglés) a uno de EQUIPMENT, o '' si no se sabe. */
function guessEquipment(list) {
  const names = list.map(e => String(e.name || '').toLowerCase()).join(' ');
  if (/sz-bar/.test(names)) return 'Barra Z';
  if (/barbell/.test(names)) return 'Barra';
  if (/dumbbell|kettlebell/.test(names)) return 'Mancuernas';
  if (/none|bodyweight|pull-up|gym mat/.test(names) || !names) return 'Peso corporal';
  return '';
}

function readCache() {
  if (memoryCache) return memoryCache;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (c && Array.isArray(c.items) && Date.now() - c.savedAt < CACHE_TTL) {
      memoryCache = c.items;
      return memoryCache;
    }
  } catch (e) { /* caché corrupta: se ignora */ }
  return null;
}

function writeCache(items) {
  memoryCache = items;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items })); } catch (e) { /* lleno */ }
}

/** Convierte un ejercicio de wger al formato de la app (o null si no sirve). */
function normalize(raw, langEs, langEn) {
  const translations = Array.isArray(raw.translations) ? raw.translations : [];
  const tr = translations.find(t => t.language === langEs) || translations.find(t => t.language === langEn);
  if (!tr || !tr.name) return null;
  const cat = raw.category && raw.category.name ? String(raw.category.name).toLowerCase() : '';
  const images = Array.isArray(raw.images) ? raw.images : [];
  const main = images.find(i => i.is_main) || images[0];
  return {
    id: 'w-' + raw.id,
    name: String(tr.name).trim(),
    muscle: CATEGORY_MAP[cat] || 'otros',
    equipment: (raw.equipment || []).map(e => e.name).filter(Boolean).join(', ') || '—',
    equipmentGuess: guessEquipment(raw.equipment || []),
    image: main && main.image ? main.image : null,
    inSpanish: tr.language === langEs,
    source: 'wger'
  };
}

/** Descarga (o recupera de caché) la lista de ejercicios de wger. */
async function loadWgerExercises() {
  const cached = readCache();
  if (cached) return cached;

  const langs = await http.external(env.WGER_URL, 'language/', { limit: 100 }, 'wger');
  const list = langs.results || [];
  const es = (list.find(l => l.short_name === 'es') || {}).id;
  const en = (list.find(l => l.short_name === 'en') || {}).id;

  const data = await http.external(env.WGER_URL, 'exerciseinfo/', { limit: 400 }, 'wger');
  const items = (data.results || [])
    .map(r => normalize(r, es, en))
    .filter(Boolean);

  // Sin duplicados por nombre
  const seen = new Set();
  const unique = items.filter(i => {
    const k = i.name.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  writeCache(unique);
  return unique;
}

function normalizeText(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function filter(items, term, muscle) {
  const q = normalizeText(term || '');
  return items.filter(i =>
    (!muscle || i.muscle === muscle) &&
    (!q || normalizeText(i.name).includes(q))
  );
}

/** Busca ejercicios en wger. Devuelve una lista; lanza Error si wger no responde. */
async function searchExercises(term, muscle) {
  const all = await loadWgerExercises();
  return filter(all, term, muscle).slice(0, 20);
}

export const wger = { searchExercises };
