/**
 * environment.js
 * Configuración separada de la lógica. Aquí NO van secretos: todo lo que se carga en el
 * navegador lo puede leer cualquiera.
 */

/* ---------- Lo que rellenas tú para ponerla en internet (doc/poner-en-internet.md) ---------- */

/**
 * Los dos datos PÚBLICOS de tu proyecto de Supabase: su dirección y la clave publicable.
 * Con ellos nadie puede leer lo de otra persona: lo impiden las reglas de supabase/esquema.sql.
 * Aquí nunca van la clave secreta (sb_secret_… o service_role) ni la contraseña de la base de datos.
 */
const SUPABASE = {
  URL: 'https://hhxpoohbikghgauzlvwm.supabase.co',
  KEY: 'sb_publishable_0SZl031IEhgTjkYfELPHxQ_lx41cXKe'
};

/** Lo que sale en el aviso de privacidad (#/privacidad): quien usa la app tiene derecho a saberlo. */
const OWNER = {
  NAME: '',   // nombre y apellidos de quien lleva la app
  EMAIL: '',  // correo para preguntas sobre los datos
  REGION: 'Irlanda', // dónde está la base de datos
  MAIL: ''    // servicio que envía los correos de la app: vacío mientras no tenga uno propio (paso 4 de la guía)
};

/* ---------- Lo demás no hace falta tocarlo ---------- */

/** Con «npm start» la web va en el puerto 3000 y scripts/nube-local.js hace de Supabase en tu ordenador. */
const LOCAL = location.port === '3000';

export const env = Object.freeze({
  LOCAL,
  CLOUD: Object.freeze(LOCAL ? { URL: location.origin, KEY: 'sb_publishable_local' } : SUPABASE),
  OWNER: Object.freeze(OWNER),
  /**
   * ¿La app puede enviar correos? Mientras no pueda, la cuenta se crea sin activarla («Confirm email» apagado
   * en Supabase) y el registro avisa de que la contraseña no se puede recuperar.
   */
  MAIL_READY: LOCAL || OWNER.MAIL !== '',
  /** Fecha del aviso de privacidad. Se guarda con cada cuenta para saber qué texto aceptó. */
  PRIVACY_VERSION: '2026-12-29',
  /** Dirección inventada: las peticiones de datos no salen del navegador, las contesta servicios/api-local.js. */
  API_URL: 'https://api.ironlog.local',
  /** false en un alojamiento que no deja llamar a otros dominios: se ocultan wger y Open Food Facts. */
  EXTERNAL_APIS: true,
  /** Recursos de la API. */
  RESOURCES: Object.freeze({
    routines: 'routines', programs: 'programs', exercises: 'exercises', sessions: 'sessions',
    foods: 'foods', meals: 'meals', weights: 'weights', goal: 'nutritionGoal', settings: 'settings', profile: 'profile'
  }),
  /** Registros por página: listado de rutinas y catálogos largos (ejercicios, alimentos, historial). */
  PAGE_SIZE: 5,
  CATALOG_PAGE_SIZE: 8,
  /** Tiempo máximo de espera de una petición (ms). */
  TIMEOUT_MS: 10000,
  /** API pública de wger (solo lectura) para importar ejercicios. */
  WGER_URL: 'https://wger.de/api/v2',
  /** API pública de Open Food Facts (solo lectura) para buscar productos envasados. */
  OFF_URL: 'https://search.openfoodfacts.org'
});
