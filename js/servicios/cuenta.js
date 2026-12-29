/**
 * servicios/cuenta.js
 * Quién está usando la app: alguien con cuenta, alguien que la prueba sin cuenta o nadie.
 *
 * Es el único módulo que habla con el servicio de cuentas (Supabase Auth, con su librería oficial en
 * vendor/supabase.js). Las contraseñas pasan por aquí camino del servicio: no se guardan en ningún sitio.
 * Los fallos salen como AccountError, con un mensaje para enseñar y el código original.
 */
import { env } from '../environment.js';

const TRIAL_KEY = 'ironlog:prueba';
const SESSION_KEY = 'ironlog:sesion'; // la escribe la librería de Supabase
const WAIT_MS = 15000;

const MESSAGES = {
  offline: 'No hay conexión. Comprueba tu internet y prueba otra vez',
  invalid_credentials: 'El correo o la contraseña no son correctos',
  email_not_confirmed: 'Falta activar la cuenta: abre el enlace que te enviamos por correo',
  user_already_exists: 'Ya hay una cuenta con ese correo. Prueba a iniciar sesión',
  email_exists: 'Ya hay una cuenta con ese correo. Prueba a iniciar sesión',
  email_address_invalid: 'Ese correo no parece válido',
  email_address_not_authorized: 'Todavía no se pueden enviar correos a esa dirección. Avisa a quien lleva la app',
  weak_password: 'Esa contraseña es fácil de adivinar. Prueba con una más larga',
  same_password: 'Esa ya es tu contraseña. Escribe una distinta',
  over_request_rate_limit: 'Demasiados intentos seguidos. Espera unos minutos',
  over_email_send_rate_limit: 'Se han pedido muchos correos seguidos. Espera un rato y vuelve a pedirlo',
  signup_disabled: 'Ahora mismo no se pueden crear cuentas',
  user_banned: 'Esta cuenta está bloqueada',
  otp_expired: 'Ese enlace ya no vale: se ha usado o ha caducado',
  session: 'Tu sesión ha caducado. Vuelve a entrar'
};
const SESSION_CODES = ['session_expired', 'session_not_found', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt', 'user_not_found'];

export class AccountError extends Error {
  constructor(code) {
    super(MESSAGES[code] || 'No se ha podido completar. Prueba otra vez dentro de un rato (' + code + ')');
    this.name = 'AccountError';
    this.code = code;
  }
}

let client = null;      // conexión con Supabase
let user = null;        // { id, email } de quien ha entrado
let trial = false;      // ¿está probando la app sin cuenta?
let recovering = false; // ¿ha entrado con el enlace de «he olvidado la contraseña»?
let link = null;        // enlace de un correo que está sin usar
let watching = false;
let leaving = false;    // ¿sale porque lo ha pedido?
let listener = () => {};

const readLocal = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const writeLocal = (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch (e) { /* navegador sin almacenamiento */ } };

function toError(error) {
  if (error.name === 'AuthRetryableFetchError' || error.name === 'AbortError' || error.name === 'TimeoutError') return new AccountError('offline');
  if (error.name === 'AuthSessionMissingError' || SESSION_CODES.includes(error.code)) return new AccountError('session');
  return new AccountError(error.code || error.name || 'desconocido');
}

/** Espera la respuesta de la librería ({ data, error }) y devuelve los datos o lanza el error. */
async function call(promise) {
  const { data, error } = await promise;
  if (error) throw toError(error);
  return data;
}

/** Una clave secreta en el navegador daría acceso a los datos de todo el mundo: no se arranca con ella. */
export function isSecretKey(key) {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role !== 'anon'; } catch (e) { return false; }
}

/**
 * Los enlaces de los correos traen lo suyo detrás de la almohadilla. Se lee y se quita de la dirección al
 * momento, para que no se quede en el historial. Hay dos clases:
 *  - los de supabase/correos: #token_hash=…&type=recovery. Se usan al pulsar un botón (confirm), porque
 *    algunos programas de correo abren los enlaces para revisarlos y los gastarían;
 *  - los que envía Supabase si no se cambian los textos: pasan antes por Supabase y vuelven con la sesión
 *    (#access_token=…&refresh_token=…&type=recovery) o con un error (#error_code=otp_expired).
 */
function readLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!account.isLink(location.hash)) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { type: params.get('type'), code: params.get('token_hash'), tokens: { access_token: params.get('access_token'), refresh_token: params.get('refresh_token') } };
}

/** Entra con la sesión que traía el enlace. Si no hay conexión lo guarda para poder reintentarlo. */
async function useLink() {
  if (link.code) return 'confirmar';
  const { error } = link.tokens.access_token ? await client.auth.setSession(link.tokens) : { error: { code: 'otp_expired' } };
  if (error && toError(error).code === 'offline') throw toError(error);
  recovering = !error && link.type === 'recovery';
  link = null;
  return error ? 'caducado' : recovering ? 'clave' : 'activada';
}

function setTrial(on) {
  trial = on;
  writeLocal(TRIAL_KEY, on ? 'si' : null);
}

/** Apunta quién ha entrado y avisa a la app si es otra persona que antes. Devuelve si ha avisado. */
function setUser(session) {
  const before = account.who;
  user = session ? { id: session.user.id, email: session.user.email } : null;
  if (user && trial) setTrial(false);
  if (account.who === before) return false;
  listener();
  return true;
}

/** Dirección de la app, sin index.html ni nada detrás: a ella vuelven los enlaces de los correos. */
const home = () => new URL('.', location.href).href;

export const account = {
  /** ¿Está conectado el servicio de cuentas? Sin él solo se puede probar la app. */
  get ready() { return !!client; },
  get client() { return client; },
  get user() { return user; },
  get trial() { return trial; },
  get recovering() { return recovering; },
  get leaving() { return leaving; },
  /** Id de quien usa la app, 'prueba' si no tiene cuenta o null si todavía no ha elegido. */
  get who() { return user ? user.id : trial ? 'prueba' : null; },

  /** Qué enlace de correo está sin confirmar: 'email' (activar la cuenta), 'recovery' (contraseña) o null. */
  get pending() { return link && link.code ? link.type : null; },
  /** ¿Es lo de detrás de la almohadilla el enlace de un correo y no una página de la app? */
  isLink: hash => /^#(.*&)?(token_hash|access_token|error|error_code)=/.test(hash),

  /** fn() se llama cuando entra o sale alguien, también si ha sido en otra pestaña. */
  onChange(fn) { listener = fn; },

  /**
   * Conecta con el servicio y recupera la sesión que hubiera. Si se ha llegado con el enlace de un correo,
   * devuelve qué ha pasado: 'confirmar' (falta pulsar el botón), 'activada', 'clave' (toca poner contraseña
   * nueva) o 'caducado'. Si la sesión que había ya no vale, devuelve 'sesion'.
   */
  async start() {
    trial = readLocal(TRIAL_KEY) === 'si';
    if (!env.CLOUD.URL || !env.CLOUD.KEY) return null;
    if (isSecretKey(env.CLOUD.KEY)) throw new Error('En js/environment.js hay una clave secreta. Quítala, cámbiala en Supabase y pon la publicable');
    const before = readLocal(SESSION_KEY);
    if (!client) {
      link = readLink();
      client = globalThis.supabase.createClient(env.CLOUD.URL, env.CLOUD.KEY, {
        auth: { storageKey: SESSION_KEY, detectSessionInUrl: false }, // del enlace se encarga readLink
        global: { fetch: (url, options = {}) => fetch(url, { ...options, signal: options.signal || AbortSignal.timeout?.(WAIT_MS) }) }
      });
    }
    const result = link && await useLink();
    const { data: { session }, error } = await client.auth.getSession();
    if (error && toError(error).code === 'offline') throw toError(error);
    setUser(session);
    if (!watching) client.auth.onAuthStateChange((event, next) => { setTimeout(() => setUser(next)); });
    watching = true;
    return result || (before && !session ? 'sesion' : null);
  },

  /** Usa el enlace que estaba sin confirmar: entra y deja abierta la página que toca. */
  async confirm() {
    const { session } = await call(client.auth.verifyOtp({ token_hash: link.code, type: link.type }));
    recovering = link.type === 'recovery';
    link = null;
    history.replaceState(null, '', recovering ? '#/nueva-clave' : '#/');
    if (!setUser(session)) listener(); // ya estaba dentro: también hay que cambiar de página
  },

  /** Crea la cuenta. Devuelve 'correo' si hay que activarla con el enlace que se envía, o 'dentro'. */
  async register(email, password) {
    const { session } = await call(client.auth.signUp({
      email, password,
      options: { emailRedirectTo: home(), data: { consent_at: new Date().toISOString(), privacy_version: env.PRIVACY_VERSION } }
    }));
    if (session) setUser(session); // proyecto que no pide activar la cuenta
    return session ? 'dentro' : 'correo';
  },
  /** Vuelve a enviar el correo para activar la cuenta. */
  async resend(email) { await call(client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: home() } })); },
  async enter(email, password) {
    const { session } = await call(client.auth.signInWithPassword({ email, password }));
    setUser(session);
  },
  /** Envía el enlace para cambiar la contraseña. No dice si existe una cuenta con ese correo. */
  async recover(email) { await call(client.auth.resetPasswordForEmail(email, { redirectTo: home() })); },

  /** Cambia la contraseña y cierra la sesión en los demás dispositivos. */
  async changePassword(password) {
    await call(client.auth.updateUser({ password }));
    recovering = false;
    await client.auth.signOut({ scope: 'others' }); // si falla, la contraseña ya está cambiada
  },
  /** Comprueba la contraseña de quien ha entrado, antes de cambiarla o de borrar la cuenta. */
  async check(password) { await account.enter(user.email, password); },

  /** Cierra la sesión en este dispositivo o termina la prueba. */
  async leave() {
    leaving = true;
    try {
      if (user) {
        await call(client.auth.signOut({ scope: 'local' }));
        setUser(null);
      } else {
        setTrial(false);
        listener();
      }
    } catch (err) {
      leaving = false;
      throw err;
    }
  },
  /** Borra la cuenta y todo lo que tenía guardado (supabase/esquema.sql, delete_account). */
  async remove() {
    const { error } = await client.rpc('delete_account');
    if (error) throw new AccountError(error.code || 'borrar');
    await account.leave();
  },

  startTrial() { setTrial(true); listener(); }
};
