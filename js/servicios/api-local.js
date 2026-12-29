/**
 * servicios/api-local.js
 * Contesta dentro del navegador a las peticiones de datos de la app, como lo haría una API REST:
 * filtros, orden, páginas, X-Total-Count, 201 al crear y 404 si no existe.
 *
 * Los datos se cargan una vez y se tienen en memoria, así que filtrar o pasar de página es inmediato.
 * Cada cambio se guarda antes de darlo por bueno; dónde, lo decide el almacén que recibe startApi:
 *  - almacen-nube.js: en la cuenta de quien ha entrado (Supabase);
 *  - almacen-navegador.js: en este navegador, para quien prueba la app sin cuenta.
 */
import { http } from './http.js';

function reply(status, data = {}, total = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (total !== null) headers['X-Total-Count'] = String(total);
  return new Response(JSON.stringify(data), { status, headers });
}

/** Id para un registro nuevo. Es al azar para que dos dispositivos con la misma cuenta no repitan ninguno. */
function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), n => (n % 36).toString(36)).join('');
}

/** ¿Cumple un registro un filtro de la URL? Se compara como texto: en una URL todo lo es. */
function matches(item, key, value) {
  const [, field, operator] = key.match(/^(.*?)(_gte|_lte|_ne|_like)?$/);
  const own = item[field];
  if (own === undefined || own === null) return false;
  if (operator === '_gte') return own >= value;
  if (operator === '_lte') return own <= value;
  if (operator === '_ne') return String(own) !== value;
  if (operator === '_like') return new RegExp(value, 'i').test(String(own));
  return String(own) === value;
}

/** GET de una lista: filtra, ordena y corta la página que se pide. */
function query(list, params) {
  let rows = [...list];
  for (const [key, value] of params) {
    if (!key.startsWith('_')) rows = rows.filter(item => matches(item, key, value));
  }
  const field = params.get('_sort');
  if (field) {
    const way = params.get('_order') === 'desc' ? -1 : 1;
    rows.sort((a, b) => (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0) * way);
  }
  if (!params.has('_page') && !params.has('_limit')) return reply(200, rows);
  const total = rows.length;
  const limit = Number(params.get('_limit')) || 10;
  const from = (Math.max(1, Number(params.get('_page')) || 1) - 1) * limit;
  return reply(200, rows.slice(from, from + limit), total);
}

/**
 * Crea la API sobre un objeto con los datos. Devuelve una función (url, options) → Response.
 * onChange(recurso, id, registro, señal) guarda cada cambio; registro es null si se ha borrado, e id es
 * null en los recursos que son un único objeto (nutritionGoal, settings y profile). Si falla, se deshace
 * y se responde 503.
 */
export function createApi(db, onChange = () => {}) {
  /** Aplica un cambio en memoria y lo guarda; si no se puede guardar, lo deshace. */
  async function commit(signal, resource, next, id, item, status, data) {
    const previous = db[resource];
    db[resource] = next;
    try {
      await onChange(resource, id, item, signal);
    } catch (err) {
      console.error('No se ha podido guardar el cambio', err);
      db[resource] = previous;
      return reply(503);
    }
    return reply(status, data);
  }

  return async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    const [resource, id] = pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : {};
    if (resource === 'db') return reply(200, db);
    if (!(resource in db)) return reply(404);

    // Recurso único: un objeto en vez de una lista
    if (!Array.isArray(db[resource])) {
      if (method === 'GET') return reply(200, db[resource]);
      const next = method === 'PATCH' ? { ...db[resource], ...body } : body;
      return commit(options.signal, resource, next, null, next, method === 'POST' ? 201 : 200, next);
    }

    const list = db[resource];
    if (!id) {
      if (method === 'GET') return query(list, searchParams);
      const item = { ...body, id: body.id === undefined ? newId() : body.id };
      if (list.some(x => x.id === item.id)) return reply(500);
      return commit(options.signal, resource, [...list, item], item.id, item, 201, item);
    }

    const index = list.findIndex(x => String(x.id) === id);
    if (index < 0) return reply(404);
    const current = list[index];
    if (method === 'GET') return reply(200, current);
    if (method === 'DELETE') return commit(options.signal, resource, list.filter(x => x !== current), current.id, null, 200);
    const item = method === 'PATCH' ? { ...current, ...body } : { ...body, id: current.id };
    return commit(options.signal, resource, list.map(x => (x === current ? item : x)), current.id, item, 200, item);
  };
}

/** Carga los datos del almacén y se queda contestando a las peticiones. La llama app.js cuando sabe quién ha entrado. */
export async function startApi(storage) {
  const db = await storage.load();
  const api = createApi(db, (...change) => storage.save(db, ...change));
  http.setApiHandler((url, options) => new Promise((resolve, reject) => {
    // Si http.js se cansa de esperar, avisa por la señal: hay que contestar con el mismo error que fetch
    options.signal.addEventListener('abort', () => reject(new DOMException('Tiempo agotado', 'AbortError')));
    api(url, options).then(resolve, reject);
  }));
}
