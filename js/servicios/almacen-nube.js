/**
 * servicios/almacen-nube.js
 * Guarda los datos de quien ha entrado con su cuenta en Supabase: cada cosa apuntada es una fila
 * { list, id, data } de la tabla records (supabase/esquema.sql). Lo usa api-local.js.
 *
 * Quién puede leer o cambiar cada fila lo decide la base de datos, no este archivo: aunque alguien
 * cambiase el código en su navegador, solo vería lo suyo.
 *
 * Los catálogos de ejercicios y alimentos no se copian a cada cuenta: salen de db.seed.json y aquí solo
 * se guardan los que se añaden, los que se cambian y, como { deleted: true }, los que se borran.
 */
import { catalogs } from './datos-partida.js';

const PAGE = 1000;  // lo máximo que da Supabase en una petición
const BATCH = 200;  // filas que se envían juntas al pasar lo de la prueba

/** Qué ha pasado, dicho para quien usa la app. */
export function explain({ code, message }) {
  if (!code) return 'No hay conexión. Comprueba tu internet y prueba otra vez';
  if (code.startsWith('PGRST30')) return 'Tu sesión ha caducado. Vuelve a entrar';
  if (['PGRST202', 'PGRST205', '42P01'].includes(code)) return 'Falta poner al día la base de datos con supabase/esquema.sql';
  return 'La base de datos no ha podido hacerlo (' + code + ': ' + message + ')';
}

export function cloudStorage({ client, user }) {
  const table = () => client.from('records');
  let known = {};   // ids que vienen en los catálogos

  function check({ data, error, count }) {
    if (error) throw new Error(explain(error), { cause: error });
    return { data, count };
  }

  /** Todas las filas de esta cuenta, de la más antigua a la más nueva. */
  async function readRows() {
    const rows = [];
    let total = null;
    do {
      const { data, count } = check(await table().select('list,id,data', { count: 'exact' }).eq('user_id', user.id)
        .order('created_at').order('list').order('id').range(rows.length, rows.length + PAGE - 1)
        .retry(globalThis.navigator?.onLine !== false)); // con mala cobertura reintenta unos segundos; sin red, no
      rows.push(...data);
      total = data.length ? count : rows.length;
    } while (rows.length < total);
    return rows;
  }

  return {
    /** ¿No hay nada guardado en la cuenta? Se sabe después de load(). */
    empty: false,

    async load() {
      const [rows, db] = await Promise.all([readRows(), catalogs()]);
      this.empty = !rows.length;
      known = { exercises: new Set(db.exercises.map(x => String(x.id))), foods: new Set(db.foods.map(x => String(x.id))) };
      const lists = Object.fromEntries(Object.keys(db).filter(k => Array.isArray(db[k])).map(k => [k, new Map(db[k].map(x => [String(x.id), x]))]));
      rows.forEach(({ list, id, data }) => {
        if (!lists[list]) db[list] = data;
        else if (data.deleted) lists[list].delete(id);
        else lists[list].set(id, data);
      });
      Object.keys(lists).forEach(list => { db[list] = [...lists[list].values()]; });
      return db;
    },

    async save(db, list, id, item, signal) {
      const key = id === null ? list : String(id);
      const mark = !item && known[list] && known[list].has(key); // uno del catálogo no se puede borrar: se marca
      const query = item || mark
        ? table().upsert({ user_id: user.id, list, id: key, data: item || { deleted: true } })
        : table().delete().eq('user_id', user.id).eq('list', list).eq('id', key);
      check(await (signal ? query.abortSignal(signal) : query));
    },

    /** Guarda de una vez muchos registros [{ list, id, item }], en ese orden. */
    async saveAll(items) {
      const start = Date.now();
      const rows = items.map(({ list, id, item }, i) => ({
        user_id: user.id, list, id: id === null ? list : String(id), data: item, created_at: new Date(start + i).toISOString()
      }));
      while (rows.length) check(await table().upsert(rows.splice(0, BATCH)));
    }
  };
}
