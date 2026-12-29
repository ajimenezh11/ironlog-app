/**
 * dominio/marcas.js
 * Con qué se comparan las marcas para dar un rango (logica/rangos.js): los rangos, los cortes entre uno
 * y otro y la marca de referencia de cada ejercicio. Por qué son estos números: ADR-035.
 */

/** Rangos, del más bajo al más alto. Cada uno tiene tres divisiones (I, II y III) menos el último. */
export const TIERS = [
  { key: 'hierro', name: 'Hierro', color: '#8B9AA5' },
  { key: 'bronce', name: 'Bronce', color: '#C8793C' },
  { key: 'plata', name: 'Plata', color: '#D9E0E4' },
  { key: 'oro', name: 'Oro', color: '#F3B72E' },
  { key: 'platino', name: 'Platino', color: '#5FD3BF' },
  { key: 'diamante', name: 'Diamante', color: '#5B9DFF' },
  { key: 'iridio', name: 'Iridio', color: '#C783FF' }
];

/**
 * Cuánto de la marca de referencia hace falta para entrar en cada rango (1 = la referencia, que es Oro I).
 * El último número es el tope de la escala. En press banca salen de datos publicados: Oro es la mediana de
 * hombres y mujeres de 20 a 29 años, Platino el 25 % mejor, Diamante el 5 % mejor e Iridio, más o menos, el
 * 10 % mejor de quienes compiten en powerlifting.
 */
export const CUTS = [0, 0.5, 0.75, 1, 1.25, 1.6, 1.95, 2.3];

/** Peso corporal para el que están escritas las referencias (kg). */
export const REFERENCE_WEIGHT = { hombre: 75, mujer: 62 };

/** Qué parte de la referencia de un hombre es la de una mujer, según el músculo. */
export const WOMEN = { pecho: 0.65, espalda: 0.7, hombro: 0.62, biceps: 0.6, triceps: 0.65, pierna: 0.8, gemelos: 0.85, abdominales: 0.75 };

/** Los kilos de estas máquinas son ayuda: cuantos menos, más difícil. */
export const ASSISTED = ['dominadas-asistidas', 'fondos-asistidos'];

/**
 * Marca de referencia (Oro I) de cada ejercicio del catálogo, para un hombre de 75 kg:
 *   load: repetición máxima estimada dividida entre el peso corporal. Con mancuernas, el peso de una.
 *   body: igual, pero contando el propio cuerpo más los kilos añadidos (o menos la ayuda).
 *   reps: repeticiones seguidas sin peso · secs: segundos aguantando.
 *   women: parte que corresponde a una mujer, si no es la de su músculo.
 * Los que no salen no dan rango: o son muy fáciles o cada uno los mide a su manera.
 */
export const STANDARDS = {
  // Pecho
  'press-banca': { load: 1 }, 'press-inclinado-barra': { load: 0.8 }, 'press-inclinado-manc': { load: 0.34 },
  'press-inclinado-maquina': { load: 0.85 }, 'press-pecho-maquina': { load: 1 }, 'press-banca-manc': { load: 0.4 },
  'fondos-paralelas': { body: 1.3 }, 'fondos-asistidos': { body: 1.3 },
  'flexiones': { reps: 28, women: 0.5 }, 'flexiones-pies-elevados': { reps: 22, women: 0.5 }, 'flexiones-inclinadas': { reps: 40, women: 0.6 },
  'contractor': { load: 0.75 }, 'cruce-poleas': { load: 0.33 }, 'cruce-poleas-bajo': { load: 0.25 }, 'aperturas-manc': { load: 0.25 },
  // Espalda
  'jalon': { load: 0.87 }, 'jalon-estrecho': { load: 0.87 }, 'jalon-una-mano': { load: 0.45 },
  'dominadas': { body: 1.2, women: 0.74 }, 'dominadas-asistidas': { body: 1.2, women: 0.74 },
  'remo-barra': { load: 0.85 }, 'remo-t': { load: 0.85 }, 'remo-maquina': { load: 0.9 }, 'remo-manc': { load: 0.42 },
  'remo-pecho-apoyado': { load: 0.32 }, 'remo-polea': { load: 0.9 }, 'remo-invertido': { reps: 18, women: 0.6 },
  'pullover-polea': { load: 0.48 }, 'pullover-manc': { load: 0.4 }, 'encogimientos': { load: 0.5 }, 'hiperextension': { reps: 22, women: 1 },
  // Hombro
  'press-militar': { load: 0.63 }, 'press-hombro-maquina': { load: 0.7 }, 'press-hombro-manc': { load: 0.28 }, 'press-arnold': { load: 0.25 },
  'pike-push-up': { reps: 15, women: 0.5 }, 'elev-laterales': { load: 0.14 }, 'elev-laterales-polea': { load: 0.13 },
  'elev-laterales-maquina': { load: 0.5 }, 'pajaros-maquina': { load: 0.58 }, 'pajaros-manc': { load: 0.16 }, 'face-pull': { load: 0.42 },
  // Bíceps
  'curl-barra': { load: 0.46 }, 'curl-barra-z': { load: 0.45 }, 'curl-martillo': { load: 0.22 }, 'curl-inclinado': { load: 0.18 },
  'curl-concentrado': { load: 0.19 }, 'curl-predicador': { load: 0.48 }, 'curl-polea': { load: 0.48 }, 'dominadas-supinas': { body: 1.22, women: 0.74 },
  // Tríceps
  'ext-polea-cuerda': { load: 0.42 }, 'ext-polea-barra': { load: 0.52 }, 'ext-polea-cabeza': { load: 0.4 }, 'press-frances': { load: 0.43 },
  'ext-triceps-manc': { load: 0.3 }, 'patada-triceps': { load: 0.14 }, 'press-cerrado': { load: 0.88 }, 'fondos-maquina': { load: 1 },
  'fondos-banco': { reps: 25, women: 0.6 }, 'flexiones-diamante': { reps: 20, women: 0.5 },
  // Pierna
  'sentadilla-barra': { load: 1.4 }, 'sentadilla-smith': { load: 1.35 }, 'prensa': { load: 2.3 }, 'hack': { load: 1.6 }, 'sentadilla-goblet': { load: 0.45 },
  'sentadilla-libre': { reps: 45, women: 0.9 }, 'peso-muerto': { load: 1.62 }, 'peso-muerto-rumano': { load: 1.3 }, 'peso-muerto-rumano-manc': { load: 0.5 },
  'hip-thrust': { load: 1.5, women: 0.95 }, 'hip-thrust-maquina': { load: 1.6, women: 0.95 }, 'puente-gluteo': { reps: 40, women: 1 }, 'rumano-una-pierna': { reps: 20, women: 1 },
  'zancadas-manc': { load: 0.33 }, 'bulgara-manc': { load: 0.32 }, 'bulgara': { reps: 20, women: 0.9 }, 'zancadas': { reps: 25, women: 0.9 },
  'zancada-smith': { load: 0.75 }, 'prensa-una-pierna': { load: 1.15 }, 'step-up': { load: 0.3 }, 'extension-cuad': { load: 0.95 }, 'wall-sit': { secs: 90, women: 0.9 },
  'curl-femoral': { load: 0.68 }, 'curl-femoral-sentado': { load: 0.8 }, 'curl-femoral-fitball': { reps: 15, women: 0.9 },
  'aductores': { load: 1 }, 'abductores': { load: 1, women: 0.95 }, 'patada-gluteo-polea': { load: 0.36, women: 0.95 },
  // Gemelos
  'gemelos-maquina': { load: 1.6 }, 'gemelos-prensa': { load: 2.3 }, 'gemelos-sentado': { load: 0.95 }, 'gemelos-manc': { load: 0.48 }, 'gemelos-libre': { reps: 35, women: 0.9 },
  // Abdominales
  'crunch': { reps: 40, women: 0.9 }, 'crunch-maquina': { load: 0.84 }, 'crunch-polea': { load: 0.84 }, 'elev-piernas': { reps: 14, women: 0.65 },
  'elev-rodillas': { reps: 20, women: 0.7 }, 'giros-rusos': { reps: 40, women: 0.9 }, 'plancha-lateral': { secs: 60, women: 0.8 },
  'plancha': { secs: 110, women: 0.75 }, 'rueda-abdominal': { reps: 15, women: 0.65 }
};
