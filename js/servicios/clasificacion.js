/**
 * servicios/clasificacion.js
 * La clasificación entre las personas que quieren salir en ella (tabla ranking de supabase/esquema.sql).
 * De cada una solo se envían su apodo y los puntos de sus rangos. Quién puede ver qué lo decide la base de datos.
 */
import { RANKED } from '../logica/rangos.js';
import { explain } from './almacen-nube.js';
import { account } from './cuenta.js';

/** Las mismas reglas que tiene la tabla: así el fallo se ve al escribirlo. */
export const ALIAS = { min: 3, max: 20, pattern: /^[a-z0-9áéíóúüñç][a-z0-9áéíóúüñç ._-]*[a-z0-9áéíóúüñç]$/i };

const points = all => ({ global: all.global.points, ...Object.fromEntries(RANKED.map(m => [m, all.muscles[m] ? all.muscles[m].points : null])) });

function check({ data, error }) {
  if (!error) return data;
  const text = { 23505: 'Ese apodo ya lo tiene otra persona. Prueba con otro', 23514: 'Ese apodo no vale. Prueba con otro' }[error.code];
  throw new Error(text || explain(error), { cause: error });
}

/** La clasificación vista desde una cuenta (servicios/cuenta.js). */
export function leaderboard(who) {
  const table = () => who.client.from('ranking');
  return {
    /** ¿Se puede ver y salir en ella? Hace falta una cuenta. */
    get open() { return !!who.user; },

    /** La fila de quien pregunta: { alias, global, pecho… } o null si no sale. */
    async mine() { return check(await table().select(['alias', 'global', ...RANKED].join(',')).eq('user_id', who.user.id))[0] || null; },

    /** Empieza a salir, o cambia el apodo. */
    async join(alias, all) { check(await table().upsert({ user_id: who.user.id, alias, ...points(all) })); },

    /** Pone al día los puntos de quien ya sale. A quien no sale no lo apunta: no hay fila que cambiar. */
    async sync(all) { if (who.user) check(await table().update(points(all)).eq('user_id', who.user.id)); },

    async leave() { check(await table().delete().eq('user_id', who.user.id)); },

    /** Los primeros de una lista ('global' o un músculo) y quien pregunta: [{ place, alias, points, mine, people }]. */
    async top(list) { return check(await who.client.rpc('leaderboard', { list })); }
  };
}
export const board = leaderboard(account);

/** ¿Han cambiado los puntos desde la última vez que se guardaron? */
export const isStale = (row, all) => Object.entries(points(all)).some(([key, value]) => (row[key] ?? null) !== value);
