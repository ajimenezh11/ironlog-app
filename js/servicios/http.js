/**
 * servicios/http.js
 * Servicio HTTP: las páginas y los demás servicios piden con él los datos de IronLog
 * (los contesta servicios/api-local.js) y los de las APIs públicas (con fetch).
 *
 * - fetch NO rechaza la promesa si la respuesta es 404 o 500: por eso se
 *   comprueba response.ok y se lanza un HttpError con el código de estado.
 * - Un fallo de red (sin conexión, CORS, tiempo agotado) se convierte en un
 *   HttpError con status 0, para que la vista pueda distinguirlo.
 */
import { env } from '../environment.js';

class HttpError extends Error {
  constructor(message, status, url) {
    super(message);
    this.name = 'HttpError';
    this.status = status; // 0 = error de red
    this.url = url;
  }
}

/** URL completa de un recurso, con sus parámetros de consulta (se omiten los vacíos). */
function buildUrl(base, path, params) {
  const url = new URL(path.replace(/^\//, ''), base.replace(/\/?$/, '/'));
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  });
  return url.toString();
}

function describe(status) {
  if (status === 404) return 'El registro no existe (404)';
  if (status === 429) return 'Demasiadas peticiones seguidas: espera un minuto (429)';
  if (status === 503) return 'No hay conexión o el servidor no responde. Prueba otra vez'; // lo que contesta api-local.js si no se guarda
  if (status >= 500) return 'Error del servidor (' + status + ')';
  if (status >= 400) return 'Petición no válida (' + status + ')';
  return 'Respuesta inesperada (' + status + ')';
}

let callApi = null;

/** Quién contesta a las peticiones de datos de IronLog. fn(url, options) debe responder como fetch, con un Response. */
function setApiHandler(fn) { callApi = fn; }

/**
 * Hace la petición con `call` y devuelve { data, total, status }.
 * `service` es el nombre que se muestra al usuario si no responde.
 */
async function send(call, method, url, body, service) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), env.TIMEOUT_MS);
  let res;
  try {
    res = await call(url, {
      method,
      signal: ctrl.signal,
      headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch (err) {
    const msg = err.name === 'AbortError' ? service + ' tarda demasiado en responder' : 'No hay conexión con ' + service;
    throw new HttpError(msg, 0, url);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new HttpError(describe(res.status), res.status, url);

  // Algunas respuestas (DELETE) pueden venir vacías: no suponemos que siempre hay JSON
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch (e) { throw new HttpError('La respuesta no es JSON válido', res.status, url); }
  }
  const total = res.headers.get('X-Total-Count');
  return { data, total: total !== null ? Number(total) : null, status: res.status };
}

/** Petición de datos de IronLog. */
function request(method, path, { params, body } = {}) {
  return send(callApi, method, buildUrl(env.API_URL, path, params), body, 'el servidor');
}

/** GET a una API pública externa (wger, Open Food Facts). Devuelve directamente los datos. */
async function external(base, path, params, service) {
  const { data } = await send((url, options) => fetch(url, options), 'GET', buildUrl(base, path, params), undefined, service);
  return data;
}

const ACCENTS = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' };

/**
 * Prepara lo que escribe el usuario para un filtro *_like de api-local.js, que lo
 * trata como expresión regular:
 *  1. quita tildes y mayúsculas          «Plátano (canario)» → «platano (canario)»
 *  2. escapa los signos especiales       «(» → «\(»  (sin esto, la búsqueda fallaría)
 *  3. admite cada vocal con y sin tilde  «a» → «[aáàä]»
 *  4. permite palabras en medio          «arroz pollo» encuentra «Arroz con pollo»
 */
function likeValue(text) {
  return String(text).trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[aeioun]/g, letter => ACCENTS[letter])
    .replace(/\s+/g, '.*');
}

export const http = {
  HttpError,
  setApiHandler,
  likeValue,
  external,
  get: (path, params) => request('GET', path, { params }),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: path => request('DELETE', path)
};
