/**
 * nube-local.js
 * Hace de Supabase en tu ordenador, para probar las cuentas sin internet y sin tocar los datos de verdad.
 * Lo usan «npm start» y las pruebas. NO sirve para publicar la app: los correos no salen de aquí, se leen
 * en http://localhost:3000/_correo.
 *
 * La base de datos sí es PostgreSQL (PGlite, que funciona dentro de Node) y usa el mismo archivo
 * supabase/esquema.sql que se sube a Supabase: así se prueban de verdad las reglas de acceso.
 * De las cuentas y de la API solo está lo que usa la app, con las rutas y los errores de Supabase.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const SQL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase');
const TOKEN_SECONDS = 3600;
const LINK_MINUTES = 60;
const SUBJECTS = { email: 'Activa tu cuenta de IronLog', recovery: 'Cambia tu contraseña de IronLog' };

class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const readSql = file => fs.readFileSync(path.join(SQL, file), 'utf8');
const token = () => randomBytes(24).toString('base64url');
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function hashPassword(password) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + scryptSync(password, salt, 32).toString('hex');
}
function samePassword(password, saved) {
  const [salt, key] = saved.split(':').map(x => Buffer.from(x, 'hex'));
  return timingSafeEqual(scryptSync(password, salt, 32), key);
}

/** Crea la nube. Con folder guarda los datos en esa carpeta; sin él, en memoria. */
export async function createCloud({ folder } = {}) {
  if (folder) fs.mkdirSync(folder, { recursive: true });
  const db = new PGlite(folder ? path.join(folder, 'datos') : undefined);
  const { rows: [{ ready }] } = await db.query("select to_regclass('auth.users') is not null as ready");
  if (!ready) await db.exec(readSql('pruebas/preparar.sql'));
  await db.exec(readSql('esquema.sql'));

  // Clave para firmar las sesiones: cada ordenador tiene la suya
  const keyFile = folder && path.join(folder, 'clave');
  const secret = keyFile && fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8') : token();
  if (keyFile) fs.writeFileSync(keyFile, secret);

  const mails = []; // { to, subject, link, at }, el más nuevo primero
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];

  // ---------- Sesiones ----------
  const signature = text => createHmac('sha256', secret).update(text).digest('base64url');
  function readToken(req) {
    const [head, body, sign] = (req.headers.authorization || '').replace(/^Bearer /, '').split('.');
    if (!sign || signature(head + '.' + body) !== sign) return null;
    const claims = JSON.parse(Buffer.from(body, 'base64url'));
    if (claims.exp * 1000 < Date.now()) throw new ApiError(401, 'PGRST303', 'JWT expired');
    return claims;
  }
  function publicUser(row) {
    return { id: row.id, aud: 'authenticated', role: 'authenticated', email: row.email, email_confirmed_at: row.email_confirmed_at, app_metadata: { provider: 'email' },
      user_metadata: row.raw_user_meta_data, identities: [{ id: row.id, provider: 'email' }], created_at: row.created_at };
  }
  async function openSession(user) {
    const refresh = token();
    const { id } = await one('insert into auth.sessions (user_id, refresh_token) values ($1, $2) returning id', [user.id, refresh]);
    return sessionFor(user, id, refresh);
  }
  function sessionFor(user, sessionId, refresh) {
    const now = Math.floor(Date.now() / 1000);
    const body = base64({ alg: 'HS256', typ: 'JWT' }) + '.' + base64({ sub: user.id, email: user.email, role: 'authenticated', session_id: sessionId, iat: now, exp: now + TOKEN_SECONDS });
    return { access_token: body + '.' + signature(body), token_type: 'bearer', expires_in: TOKEN_SECONDS, expires_at: now + TOKEN_SECONDS, refresh_token: refresh, user: publicUser(user) };
  }
  async function currentUser(req) {
    const claims = readToken(req);
    const user = claims && await one('select u.* from auth.users u join auth.sessions s on s.user_id = u.id where s.id = $1', [claims.session_id]);
    if (!user) throw new ApiError(403, 'session_not_found', 'Session from session_id claim in JWT does not exist');
    return { ...user, sessionId: claims.session_id };
  }

  // ---------- Cuentas ----------
  async function sendMail(user, type, req, redirect) {
    const code = token(), host = 'http://' + req.headers.host, back = redirect || host + '/';
    await db.query('insert into auth.links (token, user_id, type) values ($1, $2, $3)', [code, user.id, type]);
    mails.unshift({
      to: user.email, subject: SUBJECTS[type], at: new Date(),
      link: back + '#' + new URLSearchParams({ token_hash: code, type }), // el de supabase/correos
      plain: host + '/auth/v1/verify?' + new URLSearchParams({ token: code, type, redirect_to: back }) // el de Supabase si no se cambian los textos
    });
  }
  const byEmail = email => one('select * from auth.users where email = $1', [String(email || '').toLowerCase()]);
  function checkPassword(password) {
    if (String(password || '').length < 8) throw new ApiError(422, 'weak_password', 'Password should be at least 8 characters.');
  }

  const auth = {
    async 'POST signup'(req, params, { email, password, data }) {
      if (!/^\S+@\S+\.\S+$/.test(email || '')) throw new ApiError(400, 'validation_failed', 'Unable to validate email address: invalid format');
      checkPassword(password);
      let user = await byEmail(email);
      if (user && !cloud.confirmEmail) throw new ApiError(422, 'user_already_exists', 'User already registered');
      if (user && user.email_confirmed_at) return { ...publicUser(user), id: crypto.randomUUID(), identities: [] }; // como Supabase, no dice que ya existe
      user = user || await one('insert into auth.users (email, encrypted_password, raw_user_meta_data) values ($1, $2, $3) returning *', [email.toLowerCase(), hashPassword(password), data || {}]);
      if (!cloud.confirmEmail) return openSession(await one('update auth.users set email_confirmed_at = now() where id = $1 returning *', [user.id]));
      await sendMail(user, 'email', req, params.get('redirect_to'));
      return publicUser(user);
    },
    async 'POST token'(req, params, body) {
      if (params.get('grant_type') === 'refresh_token') {
        const old = await one('select * from auth.sessions where refresh_token = $1', [body.refresh_token]);
        if (!old) throw new ApiError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
        const refresh = token();
        await db.query('update auth.sessions set refresh_token = $1 where id = $2', [refresh, old.id]);
        return sessionFor(await one('select * from auth.users where id = $1', [old.user_id]), old.id, refresh);
      }
      const user = await byEmail(body.email);
      if (!user || !samePassword(String(body.password), user.encrypted_password)) throw new ApiError(400, 'invalid_credentials', 'Invalid login credentials');
      if (!user.email_confirmed_at) throw new ApiError(400, 'email_not_confirmed', 'Email not confirmed');
      return openSession(user);
    },
    async 'GET user'(req) { return publicUser(await currentUser(req)); },
    async 'PUT user'(req, params, { password }) {
      const user = await currentUser(req);
      checkPassword(password);
      if (samePassword(password, user.encrypted_password)) throw new ApiError(422, 'same_password', 'New password should be different from the old password.');
      await db.query('delete from auth.sessions where user_id = $1 and id <> $2', [user.id, user.sessionId]);
      return publicUser(await one('update auth.users set encrypted_password = $1 where id = $2 returning *', [hashPassword(password), user.id]));
    },
    async 'POST recover'(req, params, { email }) {
      const user = await byEmail(email);
      if (user) await sendMail(user, 'recovery', req, params.get('redirect_to'));
      return {};
    },
    async 'POST resend'(req, params, { email }) {
      const user = await byEmail(email);
      if (user && !user.email_confirmed_at) await sendMail(user, 'email', req, params.get('redirect_to'));
      return {};
    },
    async 'POST logout'(req, params) {
      const user = await currentUser(req);
      const others = params.get('scope') === 'others';
      await db.query('delete from auth.sessions where user_id = $1 and (id = $2) = $3', [user.id, user.sessionId, !others]);
      return null;
    }
  };

  /** Gasta el código de un correo y abre la sesión. Si no vale, da el mismo error que Supabase. */
  async function redeem(code) {
    const link = await one("delete from auth.links where token = $1 returning *, created_at > now() - interval '" + LINK_MINUTES + " minutes' as fresh", [code]);
    if (!link || !link.fresh) throw new ApiError(403, 'otp_expired', 'Email link is invalid or has expired');
    return { type: link.type, session: await openSession(await one('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1 returning *', [link.user_id])) };
  }
  auth['POST verify'] = async (req, params, { token_hash }) => (await redeem(token_hash)).session;
  /** Enlace de Supabase sin cambiar: se abre, gasta el código y vuelve a la app con la sesión detrás de la almohadilla. */
  async function followPlain(params, res) {
    let answer;
    try {
      const { type, session: { access_token, expires_at, expires_in, refresh_token, token_type } } = await redeem(params.get('token'));
      answer = { access_token, expires_at, expires_in, refresh_token, token_type, type: type === 'email' ? 'signup' : type };
    } catch (err) {
      answer = { error: 'access_denied', error_code: err.code, error_description: err.message };
    }
    res.writeHead(303, { Location: params.get('redirect_to') + '#' + new URLSearchParams(answer) }).end();
  }

  // ---------- Tablas: la consulta la hace el papel que toque (anon o authenticated), con sus reglas ----------
  async function asUser(req, work) {
    const claims = readToken(req);
    return db.transaction(async tx => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : '']);
      await tx.exec('set local role ' + (claims ? 'authenticated' : 'anon'));
      return work(tx);
    });
  }
  const FIELDS = ['user_id', 'list', 'id', 'data', 'created_at', 'updated_at'];
  const RANKING = ['user_id', 'alias', 'global', 'pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'pierna', 'gemelos', 'abdominales'];
  /** Filtros de la dirección (columna=eq.valor) convertidos en SQL con parámetros. */
  function where(params, fields = FIELDS, from = 1) {
    const used = [...params].filter(([key]) => fields.includes(key));
    return { sql: used.length ? ' where ' + used.map(([key], i) => key + '::text = $' + (i + from)).join(' and ') : '', values: used.map(([, value]) => value.replace(/^eq\./, '')) };
  }

  const rest = {
    async 'GET records'(req, params, body, res) {
      const { sql, values } = where(params);
      const columns = params.get('select').split(',').filter(c => FIELDS.includes(c)).join(', ');
      const order = (params.get('order') || 'id.asc').split(',').map(o => o.split('.')[0]).filter(c => FIELDS.includes(c)).join(', ');
      const from = Number(params.get('offset')) || 0;
      const limit = Math.min(Number(params.get('limit')) || 1000, 1000); // Supabase tampoco da más de 1000 a la vez
      const { rows, total } = await asUser(req, async tx => ({
        rows: (await tx.query(`select ${columns} from public.records${sql} order by ${order} limit ${limit} offset ${from}`, values)).rows,
        total: (await tx.query('select count(*)::int as n from public.records' + sql, values)).rows[0].n
      }));
      res.setHeader('Content-Range', (rows.length ? from + '-' + (from + rows.length - 1) : '*') + '/' + total);
      return rows;
    },
    async 'POST records'(req, params, body) {
      await asUser(req, async tx => {
        for (const row of [body].flat()) {
          const keys = Object.keys(row).filter(k => FIELDS.includes(k));
          await tx.query(`insert into public.records (${keys}) values (${keys.map((k, i) => '$' + (i + 1))})
            on conflict (user_id, list, id) do update set ${keys.map(k => k + ' = excluded.' + k)}`, keys.map(k => row[k]));
        }
      });
      return null;
    },
    async 'DELETE records'(req, params) {
      const { sql, values } = where(params);
      await asUser(req, tx => tx.query('delete from public.records' + sql, values));
      return null;
    },
    async 'GET ranking'(req, params) {
      const { sql, values } = where(params, RANKING);
      const columns = params.get('select').split(',').filter(c => RANKING.includes(c)).join(', ');
      return (await asUser(req, tx => tx.query(`select ${columns} from public.ranking${sql}`, values))).rows;
    },
    async 'POST ranking'(req, params, body) {
      const keys = Object.keys(body).filter(k => RANKING.includes(k));
      await asUser(req, tx => tx.query(`insert into public.ranking (${keys}) values (${keys.map((k, i) => '$' + (i + 1))})
        on conflict (user_id) do update set ${keys.map(k => k + ' = excluded.' + k)}`, keys.map(k => body[k])));
      return null;
    },
    async 'PATCH ranking'(req, params, body) {
      const keys = Object.keys(body).filter(k => RANKING.includes(k)), { sql, values } = where(params, RANKING, keys.length + 1);
      await asUser(req, tx => tx.query(`update public.ranking set ${keys.map((k, i) => k + ' = $' + (i + 1))}${sql}`, [...keys.map(k => body[k]), ...values]));
      return null;
    },
    async 'DELETE ranking'(req, params) {
      const { sql, values } = where(params, RANKING);
      await asUser(req, tx => tx.query('delete from public.ranking' + sql, values));
      return null;
    },
    async 'POST rpc/leaderboard'(req, params, { list }) {
      return (await asUser(req, tx => tx.query('select * from public.leaderboard($1)', [list || 'global']))).rows;
    },
    async 'POST rpc/delete_account'(req) {
      await asUser(req, tx => tx.query('select public.delete_account()'));
      return null;
    }
  };

  function mailbox(res) {
    const esc = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="5"><title>Correos de prueba</title><body style="font: 17px/1.5 system-ui; max-width: 40rem; margin: 2rem auto; padding: 0 1rem"><h1>Correos de prueba</h1>' +
      (mails.map(m => '<p>' + m.at.toLocaleTimeString('es-ES') + ', para ' + esc(m.to) + '<br><a href="' + esc(m.link) + '">' + esc(m.subject) + '</a></p>').join('') || '<p>Todavía no hay ninguno. Se actualiza solo.</p>'));
  }

  /** Contesta a una petición. Devuelve false si no es para la nube (es un archivo de la web). */
  async function handle(req, res) {
    const url = new URL(req.url, 'http://' + req.headers.host);
    const [, area, route] = url.pathname.match(/^\/(auth|rest)\/v1\/(.+)$/) || [];
    if (url.pathname === '/_correo') { mailbox(res); return true; }
    if (!area) return false;
    try {
      if (req.method === 'GET' && route === 'verify') { await followPlain(url.searchParams, res); return true; }
      const action = (area === 'auth' ? auth : rest)[req.method + ' ' + route];
      if (!action) throw new ApiError(404, 'not_found', 'Not found');
      let text = '';
      for await (const chunk of req) text += chunk;
      const data = await action(req, url.searchParams, text ? JSON.parse(text) : {}, res);
      if (data === null) res.writeHead(204).end();
      else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    } catch (err) {
      const denied = err.code === '42501';
      const status = err.status || (denied ? 403 : /^23/.test(err.code) ? 400 : 500);
      if (status === 500) console.error(err);
      res.writeHead(status, { 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' }).end(JSON.stringify({ code: err.code || 'unexpected_failure', message: err.message }));
    }
    return true;
  }

  /** confirmEmail es el ajuste «Confirm email» de Supabase: si está apagado, la cuenta nace activada. */
  const cloud = { handle, mails, db, confirmEmail: true, close: () => db.close() };
  return cloud;
}
