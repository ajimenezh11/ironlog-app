/**
 * logica/generador.js
 * Generador de rutinas por reglas. Lógica pura: no toca el DOM ni la red, así que se
 * prueba directamente con Node (tests/generator.test.js).
 *
 * Cómo construye el plan (ADR-011 y ADR-023):
 *  1. Elige el REPARTO: el que pide la persona o el que mejor encaja con sus días y su nivel.
 *  2. Cada sesión es una lista ordenada de HUECOS: patrones de movimiento (sentadilla, empujes,
 *     tirones…), zonas concretas (femoral, hombro lateral…) y abdomen.
 *  3. Rellena cada hueco con el ejercicio que menos PUNTOS suma: penaliza repetir y premia lo que
 *     ya haces, lo que has pedido y el material que prefieres.
 *  4. Añade ejercicios mientras el TIEMPO ESTIMADO quepa en el que has elegido.
 *  5. Ajusta el VOLUMEN SEMANAL de cada músculo a su rango y explica por qué está cada ejercicio.
 */
import { STRESS_PHRASES, WEEK_DAYS, ZONES } from '../dominio/catalogo.js';
import { timeText } from '../utilidades/formato.js';
import { bmi } from './nutricion.js';

// ---------------- Datos de las reglas ----------------

/** Material permitido según dónde se entrena. */
export const EQUIPMENT_BY_PLACE = {
  gimnasio: ['Máquina', 'Barra', 'Barra Z', 'Polea', 'Mancuernas', 'Peso corporal'],
  mancuernas: ['Mancuernas', 'Peso corporal'],
  casa: ['Peso corporal']
};

/** Repeticiones [mín, máx] y descanso (s): primer básico (main), otros compuestos (c) y aislamiento (a). */
export const GOAL_PARAMS = {
  musculo: { label: 'Ganar músculo', main: { reps: [6, 8], rest: 150 }, c: { reps: [8, 12], rest: 120 }, a: { reps: [12, 15], rest: 75 }, cardio: 0 },
  fuerza: { label: 'Ganar fuerza', main: { reps: [3, 5], rest: 180 }, c: { reps: [5, 8], rest: 150 }, a: { reps: [8, 12], rest: 90 }, cardio: 0 },
  grasa: { label: 'Perder grasa', main: { reps: [6, 10], rest: 120 }, c: { reps: [10, 12], rest: 90 }, a: { reps: [12, 20], rest: 45 }, cardio: 15 },
  mantener: { label: 'Mantenerme en forma', main: { reps: [8, 10], rest: 120 }, c: { reps: [8, 12], rest: 90 }, a: { reps: [10, 15], rest: 60 }, cardio: 10 }
};
const CORE = { reps: [12, 20], rest: 45 };
/** Sin peso que añadir, el esfuerzo sale de hacer más repeticiones. */
const BODYWEIGHT = { reps: [10, 20], rest: 90 };
/** Con poco tiempo se descansa menos entre series: [hasta estos minutos, primer básico, compuestos, aislamiento]. */
const SHORT_RESTS = [[45, 120, 75, 45], [60, 120, 90, 60]];

/**
 * Por nivel: series del primer básico (main), de los compuestos (c), de aislamiento (a) y de abdomen;
 * segundos de una serie isométrica; rango de series semanales de un músculo grande; dificultad máxima
 * (1-3) y número máximo de ejercicios por sesión.
 */
const LEVEL_PARAMS = {
  principiante: { main: 3, c: 3, a: 2, core: 2, hold: [20, 30], volume: [8, 12], maxDifficulty: 2, maxItems: 8 },
  intermedio: { main: 4, c: 3, a: 3, core: 3, hold: [30, 45], volume: [10, 16], maxDifficulty: 3, maxItems: 10 },
  avanzado: { main: 4, c: 4, a: 3, core: 3, hold: [45, 60], volume: [12, 20], maxDifficulty: 3, maxItems: 12 }
};

/**
 * Parte del rango de volumen que toca a cada músculo [mínimo, máximo]: la pierna son varios músculos
 * y los pequeños ya trabajan en los básicos.
 */
const VOLUME_FACTOR = {
  pecho: [1, 1], espalda: [1, 1.1], pierna: [1.5, 1.9], hombro: [0.8, 0.9],
  biceps: [0.6, 0.85], triceps: [0.6, 0.85], gemelos: [0.5, 0.6], abdominales: [0.5, 0.6]
};
export const MUSCLE_KEYS = Object.keys(VOLUME_FACTOR);

/** Con qué músculos encaja cada uno pequeño: los gemelos se añaden a un día de pierna, el bíceps a uno de espalda… */
const NEAR = { gemelos: ['pierna'], biceps: ['espalda'], triceps: ['pecho', 'hombro'], hombro: ['pecho'], abdominales: MUSCLE_KEYS };

/** Básicos de siempre: se prefieren para abrir la sesión. */
const CLASSICS = ['press-banca', 'sentadilla-barra', 'prensa', 'jalon', 'dominadas', 'remo-barra', 'press-militar', 'hip-thrust', 'peso-muerto-rumano', 'sentadilla-goblet', 'press-banca-manc', 'flexiones'];

/** Empujes y tirones contrarios: mientras uno trabaja, el otro descansa, así que valen para una superserie. */
const OPPOSITE = { 'empuje-horizontal': 'tiron', 'empuje-vertical': 'tiron', 'tiron-horizontal': 'empuje', 'tiron-vertical': 'empuje' };

/** Trabajo indirecto: media serie para estos músculos por cada serie del patrón. */
const INDIRECT = { 'empuje-horizontal': ['triceps'], 'empuje-vertical': ['triceps'], 'tiron-horizontal': ['biceps'], 'tiron-vertical': ['biceps'] };

/** Series de un músculo en una sesión a partir de las que añadir más apenas aporta (la pierna, que son varios, admite más). */
const sessionLimit = m => 10 * VOLUME_FACTOR[m][1];

const WARMUP_MIN = 7;                                 // calentamiento
const CHANGE_SEC = 60;                                // preparar cada ejercicio
const WORK_SEC = { compuesto: 35, aislamiento: 30 };  // duración media de una serie

/**
 * Plantillas de sesión. Un hueco es un patrón de movimiento, 'z:<zona>' (aislamiento de esa zona),
 * 'm:<músculo>' (lo que sea de ese músculo) o 'core'. Van en orden de importancia: si no hay tiempo,
 * se quedan fuera los últimos.
 */
const SESSIONS = {
  fullA: { label: 'Cuerpo completo', slots: ['sentadilla', 'empuje-horizontal', 'tiron-vertical', 'bisagra', 'z:hombro-lateral', 'core', 'z:triceps-lateral', 'z:biceps', 'empuje-vertical', 'm:gemelos', 'tiron-horizontal', 'z:pecho-medio'] },
  fullB: { label: 'Cuerpo completo', slots: ['bisagra', 'tiron-horizontal', 'empuje-vertical', 'unilateral', 'empuje-horizontal', 'core', 'z:biceps', 'z:hombro-posterior', 'z:triceps-largo', 'm:gemelos', 'tiron-vertical'] },
  fullC: { label: 'Cuerpo completo', slots: ['sentadilla', 'empuje-horizontal', 'tiron-horizontal', 'z:femoral', 'z:hombro-lateral', 'core', 'z:braquial', 'z:triceps-largo', 'm:gemelos', 'empuje-vertical', 'tiron-vertical'] },
  upperA: { label: 'Torso', slots: ['empuje-horizontal', 'tiron-horizontal', 'empuje-vertical', 'tiron-vertical', 'z:hombro-lateral', 'z:triceps-largo', 'z:biceps', 'z:pecho-medio', 'core', 'z:hombro-posterior', 'z:braquial'] },
  upperB: { label: 'Torso', slots: ['tiron-vertical', 'empuje-horizontal', 'tiron-horizontal', 'z:hombro-lateral', 'z:hombro-posterior', 'z:braquial', 'z:triceps-lateral', 'empuje-vertical', 'z:pecho-alto', 'core', 'z:dorsal'] },
  lowerA: { label: 'Pierna', slots: ['sentadilla', 'bisagra', 'z:cuadriceps', 'z:femoral', 'm:gemelos', 'core', 'unilateral', 'z:aductor', 'core', 'm:gemelos'] },
  lowerB: { label: 'Pierna', slots: ['bisagra', 'unilateral', 'z:femoral', 'sentadilla', 'm:gemelos', 'core', 'z:gluteo', 'z:cuadriceps', 'z:aductor', 'core'] },
  push: { label: 'Empuje', slots: ['empuje-horizontal', 'empuje-vertical', 'empuje-horizontal', 'z:hombro-lateral', 'z:triceps-largo', 'z:pecho-medio', 'z:triceps-lateral', 'core', 'z:pecho-alto', 'z:hombro-lateral'] },
  pull: { label: 'Tirón', slots: ['tiron-vertical', 'tiron-horizontal', 'tiron-horizontal', 'z:hombro-posterior', 'z:biceps', 'z:braquial', 'z:dorsal', 'core', 'z:biceps', 'z:trapecio'] },
  legs: { label: 'Pierna', slots: ['sentadilla', 'bisagra', 'z:cuadriceps', 'z:femoral', 'm:gemelos', 'core', 'unilateral', 'z:aductor', 'm:gemelos', 'z:gluteo'] }
};

/** Plantillas que corresponden a cada palabra de un reparto hecho a mano: «lunes torso, martes pierna, jueves torso». */
const TEMPLATES = { torso: ['upperA', 'upperB'], pierna: ['lowerA', 'lowerB'], empuje: ['push'], tiron: ['pull'], completo: ['fullA', 'fullB', 'fullC'] };
const TORSO = ['pecho', 'espalda', 'hombro', 'biceps', 'triceps'];

/** Huecos de cada músculo para las sesiones «por músculos», del más importante al menos. */
const MUSCLE_SLOTS = {
  pecho: ['empuje-horizontal', 'empuje-horizontal', 'z:pecho-medio', 'z:pecho-alto', 'empuje-horizontal'],
  espalda: ['tiron-vertical', 'tiron-horizontal', 'tiron-horizontal', 'z:dorsal', 'tiron-vertical'],
  pierna: ['sentadilla', 'bisagra', 'z:cuadriceps', 'z:femoral', 'unilateral', 'z:aductor', 'z:gluteo'],
  hombro: ['empuje-vertical', 'z:hombro-lateral', 'z:hombro-posterior', 'z:hombro-lateral'],
  biceps: ['z:biceps', 'z:braquial', 'z:biceps'],
  triceps: ['z:triceps-lateral', 'z:triceps-largo', 'z:triceps-lateral'],
  gemelos: ['m:gemelos', 'm:gemelos'],
  abdominales: ['core', 'core']
};
const SHORT_NAMES = { pecho: 'Pecho', espalda: 'Espalda', hombro: 'Hombro', biceps: 'Bíceps', triceps: 'Tríceps', pierna: 'Pierna', gemelos: 'Gemelos', abdominales: 'Abdomen' };

const WHY = {
  completo: 'Cada sesión trabaja todo el cuerpo, así que cada músculo se repite varias veces por semana.',
  'torso-pierna': 'Alternar torso y pierna da a cada mitad del cuerpo al menos un día de descanso.',
  ppl: 'Junta los músculos que trabajan a la vez: los que empujan, los que tiran y la pierna.',
  musculos: 'Un grupo grande por día, con mucho trabajo en cada sesión y toda la semana para recuperar.'
};

/** Sesiones de cada reparto según el número de días. Un texto es una plantilla; una lista, sus músculos. */
const SPLITS = {
  completo: { name: 'Cuerpo completo', plan: { 2: ['fullA', 'fullB'], 3: ['fullA', 'fullB', 'fullC'], 4: ['fullA', 'fullB', 'fullC', 'fullB'], 5: ['fullA', 'fullB', 'fullC', 'fullA', 'fullB'], 6: ['fullA', 'fullB', 'fullC', 'fullA', 'fullB', 'fullC'] } },
  'torso-pierna': { name: 'Torso y pierna', plan: { 2: ['upperA', 'lowerA'], 3: ['upperA', 'lowerA', 'fullB'], 4: ['upperA', 'lowerA', 'upperB', 'lowerB'], 5: ['upperA', 'lowerA', 'push', 'pull', 'legs'], 6: ['upperA', 'lowerA', 'upperB', 'lowerB', 'upperA', 'lowerA'] } },
  ppl: { name: 'Empuje, tirón y pierna', plan: { 2: ['fullA', 'fullB'], 3: ['push', 'pull', 'legs'], 4: ['push', 'pull', 'legs', 'upperB'], 5: ['push', 'pull', 'legs', 'upperB', 'lowerB'], 6: ['push', 'pull', 'legs', 'push', 'pull', 'legs'] } },
  musculos: { name: 'Por músculos', plan: {
    2: ['upperA', 'lowerA'],
    3: [['pecho', 'triceps'], ['espalda', 'biceps'], ['pierna', 'hombro']],
    4: [['pecho', 'abdominales'], ['pierna', 'gemelos'], ['espalda', 'biceps'], ['hombro', 'triceps']],
    5: [['pecho', 'abdominales'], ['espalda'], ['pierna', 'gemelos'], ['hombro', 'abdominales'], ['biceps', 'triceps']],
    6: [['pecho', 'abdominales'], ['espalda'], ['pierna', 'gemelos'], ['hombro', 'abdominales'], ['biceps', 'triceps'], 'lowerB'] } }
};

/** Reparto que se elige si la persona no pide ninguno. */
function autoSplit(days, level) {
  if (days === 2) return 'completo';
  if (days === 3) return level === 'principiante' ? 'completo' : 'torso-pierna';
  return days === 6 ? 'ppl' : 'torso-pierna';
}

/** Músculo principal de cada patrón: en «empuje horizontal» se prefiere un press de pecho a uno de tríceps. */
const PRIMARY = {
  'empuje-horizontal': 'pecho', 'empuje-vertical': 'hombro', 'tiron-horizontal': 'espalda', 'tiron-vertical': 'espalda',
  'sentadilla': 'pierna', 'bisagra': 'pierna', 'unilateral': 'pierna'
};
/** Músculo que trabaja un hueco de una sesión. */
const slotMuscle = slot => PRIMARY[slot] || (slot === 'core' ? 'abdominales' : slot.startsWith('z:') ? ZONES[slot.slice(2)].muscle : slot.slice(2));

// ---------------- Motivos ----------------

const SLOT_WHY = {
  'sentadilla': 'El básico de pierna: mueve mucho peso y trabaja casi toda la pierna.',
  'bisagra': 'Trabaja glúteo y femoral, la parte de atrás de la pierna.',
  'unilateral': 'Cada pierna por separado, para que la fuerte no ayude a la débil.',
  'empuje-horizontal': 'El empuje principal de pecho, con ayuda de hombro y tríceps.',
  'empuje-vertical': 'El empuje principal de hombro, por encima de la cabeza.',
  'tiron-horizontal': 'Remar equilibra los presses y da grosor a la espalda.',
  'tiron-vertical': 'Tirar desde arriba es lo que más ancha hace la espalda.',
  'z:pecho-medio': 'Remata el pecho sin gastar más el tríceps.',
  'z:pecho-alto': 'La parte alta del pecho se queda corta con el press plano.',
  'z:dorsal': 'Trabaja el dorsal sin que se canse antes el bíceps.',
  'z:trapecio': 'El trapecio completa la parte alta de la espalda.',
  'z:hombro-lateral': 'Da anchura al hombro; los presses apenas trabajan esta parte.',
  'z:hombro-posterior': 'Equilibra el hombro, que ya empuja mucho por delante.',
  'z:biceps': 'Trabajo directo de bíceps, además de lo que hace en los remos.',
  'z:braquial': 'Da grosor al brazo y refuerza el antebrazo.',
  'z:triceps-largo': 'Con el brazo arriba trabaja la cabeza larga, la más grande del tríceps.',
  'z:triceps-lateral': 'Remata el tríceps después de los presses.',
  'z:cuadriceps': 'Remata el cuádriceps sin cargar la espalda.',
  'z:femoral': 'Trabaja el femoral doblando la rodilla, que es lo que falta en los básicos.',
  'z:gluteo': 'Más glúteo, sin cansar el resto de la pierna.',
  'z:aductor': 'Da estabilidad a la cadera y completa la pierna.',
  'z:gemelo': 'El gemelo apenas trabaja en los demás ejercicios de pierna.',
  'z:soleo': 'Con la rodilla doblada trabaja el sóleo, la parte baja del gemelo.',
  'z:recto': 'Trabajo directo de abdomen, que en los demás ejercicios solo sujeta.',
  'z:oblicuo': 'Enseña al tronco a no girarse y protege la espalda.',
  'z:estabilidad': 'Un tronco firme sujeta la espalda en los ejercicios pesados.',
  'z:lumbar': 'Refuerza la zona lumbar con poco peso.'
};

/** Por qué está este ejercicio: lo que has pedido, tu historial, la zona que cuidas o su papel en la sesión. */
function reasonFor(ex, item, ctx, isMain) {
  if (ctx.p.include.includes(idOf(ex))) return 'Lo has pedido tú.';
  const known = ctx.known.get(idOf(ex));
  if (known && known.lastKg > 0) return 'Ya lo haces: tu última marca es ' + known.lastKg.toLocaleString('es-ES') + '\u00a0kg\u00a0×\u00a0' + known.lastReps + '.';
  if (item.extra) return 'Refuerzo de ' + (ctx.p.focus.includes(ex.zone) ? ZONES[ex.zone].label : SHORT_NAMES[ex.muscle].toLowerCase()) + ', que es lo que quieres mejorar.';
  const role = slotOf(ex);
  const spared = ctx.p.avoid.find(z => ctx.spared.has(role + z));
  if (spared) return 'Hace el trabajo sin cargar ' + STRESS_PHRASES[spared] + '.';
  if (isMain && ctx.p.priorities.includes(ex.muscle)) return 'Va primero: quieres más ' + SHORT_NAMES[ex.muscle].toLowerCase() + ' y al empezar es cuando más fuerza tienes.';
  if (isMain) return 'Va primero porque es el que más fuerza pide y aún estás fresco.';
  return SLOT_WHY[role] || SLOT_WHY['z:' + ex.zone] || 'Completa las series de ' + (SHORT_NAMES[ex.muscle] || 'ese músculo').toLowerCase() + ' de la semana.';
}

// ---------------- Utilidades ----------------

/** Generador pseudoaleatorio con semilla (mulberry32): misma semilla → mismo plan. */
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const idOf = e => String(e.id);
const indexById = exercises => new Map(exercises.map(e => [idOf(e), e]));
const isPattern = slot => slot in PRIMARY;

/** Une una lista en una frase: «pecho, espalda y hombro». */
export const listText = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' y ' + list[list.length - 1];

export function bmiInfo(weight, height) {
  const value = bmi(weight, height);
  let label = 'normal';
  if (value < 18.5) label = 'bajo';
  else if (value >= 30) label = 'muy alto';
  else if (value >= 25) label = 'alto';
  return { bmi: value, label };
}

/** Rellena lo que falte del perfil y pasa los números a número. */
export function normalizeProfile(p) {
  const list = value => (Array.isArray(value) ? value : []);
  const skip = list(p.skip).filter(m => m in VOLUME_FACTOR);
  const left = MUSCLE_KEYS.filter(m => !skip.includes(m) && m !== 'abdominales');
  const priorities = list(p.priorities).filter(m => m in VOLUME_FACTOR && !skip.includes(m));
  return {
    weight: Number(p.weight), height: Number(p.height), minutes: Number(p.minutes),
    days: WEEK_DAYS.filter(d => list(p.days).includes(d)),
    goal: p.goal, level: p.level, place: p.place,
    split: p.split || 'auto', prefer: p.prefer || '', cardio: p.cardio || 'auto', supersets: p.supersets === true,
    skip, // los que no quiere entrenar: «sin pierna», «solo torso»
    priorities: priorities.length || left.length > 3 ? priorities : left, // con «solo pecho y espalda», todo el esfuerzo es para ellos
    boost: p.boost || {},                         // veces que ha pedido «más» de un músculo: { pecho: 2 }
    less: list(p.less).filter(m => m in VOLUME_FACTOR && !skip.includes(m)),
    freq: p.freq || {},                           // días a la semana de un músculo: { pecho: 2 }; 7, todos los que entrene
    rest: p.rest || 0,                            // descanso que pide: segundos, 'corto' o 'largo'
    focus: list(p.focus).filter(z => z in ZONES), // zonas dentro de un músculo prioritario: «glúteo»
    avoid: list(p.avoid), noEquipment: list(p.noEquipment), have: list(p.have), // have: «Barra de dominadas» en casa
    exclude: list(p.exclude).map(String), include: list(p.include).map(String),
    sessions: list(p.sessions), // reparto a mano: [{ day, muscles, group }]
    order: list(p.order),       // días en el orden del reparto, si se ha movido alguna sesión de día
    fixed: p.fixed || {}
  };
}

/** Minutos de cardio al final: según el objetivo, sin pasar de la quinta parte de la sesión. */
function cardioMinutes(p) {
  if (p.cardio === 'no' || (p.goal === 'fuerza' && p.minutes < 40)) return 0; // con descansos largos no cabe
  const wanted = p.cardio === 'si' ? 15 : GOAL_PARAMS[p.goal].cardio;
  return Math.min(wanted, Math.round(p.minutes / 5));
}

/** ¿Es el último ejercicio de su superserie? Solo entonces se descansa. */
const restsAfter = (items, i) => !items[i].group || !items[i + 1] || items[i + 1].group !== items[i].group;

/** Minutos estimados de una sesión: calentamiento, series, descansos, cambios de ejercicio y cardio. */
export function sessionMinutes(items, exById, cardio) {
  const seconds = items.reduce((total, item, i) => {
    const ex = exById.get(String(item.exId));
    const work = ex && ex.unit === 'seg' ? (item.reps + item.repsMax) / 2 : WORK_SEC[ex ? ex.kind : 'aislamiento'];
    return total + item.sets * (work + (restsAfter(items, i) ? item.rest : 0)) + CHANGE_SEC;
  }, 0);
  return Math.round(WARMUP_MIN + (cardio || 0) + seconds / 60);
}

/** Series semanales de cada músculo: las directas y media por cada serie en la que solo ayuda. */
export function countSets(routines, exById) {
  const sets = {};
  routines.forEach(r => r.items.forEach(item => {
    const ex = exById.get(String(item.exId));
    if (!ex) return;
    sets[ex.muscle] = (sets[ex.muscle] || 0) + item.sets;
    (INDIRECT[ex.pattern] || []).forEach(m => { if (m !== ex.muscle) sets[m] = (sets[m] || 0) + item.sets / 2; });
  }));
  return sets;
}

/** Rango de series semanales recomendado para un músculo con este perfil. */
export function setRange(muscle, p) {
  const [min, max] = LEVEL_PARAMS[p.level].volume;
  const [low, high] = VOLUME_FACTOR[muscle];
  const wish = p.priorities.includes(muscle) ? 1.25 : p.less.includes(muscle) ? 0.5 : 1;
  // Si le ha dedicado un día entero («un día solo de brazos»), admite más series
  const ownDay = p.sessions.some(s => s.muscles.includes(muscle) && (s.muscles.length === 1 || s.muscles.every(m => m === 'biceps' || m === 'triceps')));
  return [Math.round(min * low * wish), Math.round(max * high * (ownDay ? Math.max(1.25, wish) : wish))];
}

/** Volumen semanal comparado con su rango: { pecho: { sets, min, max, status: 'ok' | 'bajo' | 'alto' | 'fuera' } } */
export function weeklyVolume(routines, exById, p) {
  const sets = countSets(routines, exById);
  return Object.fromEntries(MUSCLE_KEYS.map(m => {
    const n = Math.round((sets[m] || 0) * 2) / 2;
    if (p.skip.includes(m)) return [m, { sets: n, min: 0, max: 0, status: 'fuera' }]; // no quiere entrenarlo
    const [min, max] = setRange(m, p);
    return [m, { sets: n, min, max, status: n < min ? 'bajo' : n > max ? 'alto' : 'ok' }];
  }));
}

/** ¿Se puede usar? Hay material, no carga una zona a cuidar, no está vetado y su técnica encaja con el nivel. */
export function usable(e, p) {
  if (p.exclude.includes(idOf(e)) || p.noEquipment.includes(e.equipment)) return false;
  if (!EQUIPMENT_BY_PLACE[p.place].includes(e.equipment)) return false;
  if (p.skip.includes(e.muscle) && !p.include.includes(idOf(e))) return false;
  if (e.needs && p.place !== 'gimnasio' && !p.have.includes(e.needs)) return false; // en casa no se da por hecho que haya barra de dominadas
  if ((e.stress || []).some(z => p.avoid.includes(z))) return false;
  return p.include.includes(idOf(e)) || (Number(e.difficulty) || 2) <= LEVEL_PARAMS[p.level].maxDifficulty;
}

/** Por qué no puede entrar un ejercicio que se ha pedido, o null si puede. */
export function whyNot(ex, profile) {
  const p = normalizeProfile(profile);
  const gear = ex.equipment.toLowerCase();
  if (!EQUIPMENT_BY_PLACE[p.place].includes(ex.equipment)) return ex.name + ' se hace con ' + gear + (p.place === 'casa' ? ' y entrenas sin material.' : ' y solo tienes mancuernas.');
  if (p.noEquipment.includes(ex.equipment)) return ex.name + ' se hace con ' + gear + ', que no quieres usar.';
  if (ex.needs && p.place !== 'gimnasio' && !p.have.includes(ex.needs)) return 'Para ' + ex.name.toLowerCase() + ' hace falta: ' + ex.needs.toLowerCase() + '.';
  const zone = (ex.stress || []).find(z => p.avoid.includes(z));
  return zone ? ex.name + ' carga ' + STRESS_PHRASES[zone] + ', que hay que cuidar: queda fuera.' : null;
}

/** ¿Encaja este ejercicio en el hueco? */
function fitsSlot(ex, slot) {
  if (slot === 'core') return ex.pattern === 'core';
  if (slot.startsWith('z:')) return ex.zone === slot.slice(2) && ex.kind === 'aislamiento';
  if (slot.startsWith('m:')) return ex.muscle === slot.slice(2) && ex.pattern !== 'core';
  return ex.pattern === slot;
}

/** Hueco más parecido a un ejercicio (para cambiarlo por otro equivalente). */
export function slotOf(ex) {
  if (ex.pattern !== 'aislamiento') return ex.pattern;
  return ex.zone ? 'z:' + ex.zone : 'm:' + ex.muscle;
}

/** Puntos de un candidato: gana el que menos tenga. */
/** «Press banca» y «Press banca con mancuernas» son casi lo mismo: coinciden sus dos primeras palabras largas. */
const family = ex => ex.name.toLowerCase().split(' ').filter(w => w.length > 3).slice(0, 2).join(' ');

/** Lo que ya hay en una sesión, para no repetirse. */
function inSession(exs) {
  return { ids: new Set(exs.map(idOf)), zones: new Set(exs.map(e => e.zone).filter(Boolean)), families: new Set(exs.map(family)) };
}

function score(ex, slot, ctx, today, isMain) {
  const { p } = ctx;
  const id = idOf(ex);
  const isCore = ex.pattern === 'core';
  let s = ctx.rand();                                                       // desempate con semilla
  const own = ctx.keep[ctx.day], kept = !!own && own.has(id), elsewhere = !kept && Object.values(ctx.keep).some(ids => ids.has(id));
  // Lo ha pedido la persona. Si ya lo tenía otro día, ahí se queda; y al cambiar un plan, unos fondos no le quitan el sitio al press banca
  if (p.include.includes(id) && !ctx.usedWeek.has(id) && !elsewhere && !(isMain && own && !CLASSICS.includes(id))) s -= 50;
  if (p.focus.includes(ex.zone)) s -= 3;                                    // «más glúteo»: hip thrust antes que rumano
  if (kept) s -= 4;                                                         // al cambiar un plan, cada sesión conserva lo suyo
  else if (elsewhere) s += 2;                                               // y no le quita lo suyo a otra
  if (ctx.shun.has(id)) s += 3;                                             // «quita la sentadilla»: mejor la prensa que otra sentadilla
  if (PRIMARY[slot] && ex.muscle !== PRIMARY[slot]) s += 5;
  if (slot.startsWith('m:') && ex.kind !== 'aislamiento') s += 6;
  if (p.place !== 'casa' && ex.equipment === 'Peso corporal' && !isCore) s += 4;
  if (p.level === 'principiante' && ex.equipment === 'Barra' && ex.kind === 'compuesto') s += 3; // técnica más sencilla
  if (p.level === 'avanzado' && isMain && p.place === 'gimnasio' && ex.equipment !== 'Barra') s += 2;
  if (isMain && CLASSICS.includes(id)) s -= 1.5;
  if (ex.starter) s += p.level === 'principiante' ? -1 : 4;                 // versiones pensadas para empezar
  if (ex.unit === 'seg' && p.fixed[ex.muscle]) s += 6;                      // «abdominales 3×20» no son planchas
  if (p.prefer && !isCore) {
    const machine = ex.equipment === 'Máquina' || ex.equipment === 'Polea';
    s += { maquinas: machine, libre: !machine, mancuernas: ex.equipment === 'Mancuernas' }[p.prefer] ? -3 : 3;
  }
  if (ex.zone && today.zones.has(ex.zone)) s += 4;                          // no repetir zona en la misma sesión
  if (today.families.has(family(ex))) s += 5;                               // ni dos versiones del mismo movimiento
  s += (ctx.usedWeek.get(id) || 0) * 3 + (ctx.usedZones.get(ex.zone) || 0); // variedad en la semana
  const known = ctx.known.get(id);
  if (known) s += known.stalled ? 2.5 : -1.5;                               // sigue con lo que te funciona
  return s;
}

/** Si con su material no hay nada para un patrón, se usa este otro: sin polea ni barra fija, se rema el doble. */
const FALLBACK = { 'tiron-vertical': 'tiron-horizontal', 'empuje-vertical': 'm:hombro', 'unilateral': 'sentadilla', 'sentadilla': 'unilateral', 'bisagra': 'z:gluteo' };

/** Candidatos válidos para un hueco, ordenados de mejor a peor. ownDay: la sesión es «por músculos». */
function candidatesFor(slot, ctx, today, isMain, ownDay) {
  const { p } = ctx;
  const free = ctx.pool.filter(ex => !today.ids.has(idOf(ex)));
  // Con material y algo de experiencia, las versiones para empezar (sentadilla a una silla…) son el último recurso
  const serious = ex => !ex.starter || p.level === 'principiante' || p.place === 'casa' || p.include.includes(idOf(ex));
  const fitting = name => free.filter(ex => fitsSlot(ex, name));
  let list = fitting(slot).filter(serious);
  if (!list.length && slot in FALLBACK) list = fitting(FALLBACK[slot]).filter(serious);
  if (!list.length && !p.avoid.length) list = fitting(slot);
  // Sin nada para esa zona con este material, vale otra del mismo músculo
  if (!list.length && slot.startsWith('z:')) {
    const same = ex => ex.muscle === ZONES[slot.slice(2)].muscle && ex.pattern !== 'core', isolated = ex => same(ex) && ex.kind === 'aislamiento';
    list = free.filter(isolated);
    if (ownDay && !ctx.pool.some(isolated)) list = free.filter(same); // día de brazo en casa: flexiones diamante y fondos en una silla
  }
  return list.map(ex => ({ ex, s: score(ex, slot, ctx, today, isMain) })).sort((a, b) => a.s - b.s).map(x => x.ex);
}

/** Series o repeticiones que ha pedido a mano: «press banca 5×5», «abdominales 3×20», «4×8 en los básicos». */
const fixedFor = (ex, p) => p.fixed[idOf(ex)] || p.fixed[ex.muscle] || p.fixed[ex.kind];
/** Con media hora y descansos de 3 minutos no caben ni tres ejercicios. */
const longestRest = p => (p.minutes <= 30 ? 90 : p.minutes <= 45 ? 150 : 420);

/** Series, repeticiones y descanso de un ejercicio según el objetivo, el nivel y su papel en la sesión. */
export function prescription(ex, p, isMain) {
  const goal = GOAL_PARAMS[p.goal], level = LEVEL_PARAMS[p.level];
  const isCore = ex.pattern === 'core';
  const compound = ex.kind === 'compuesto';
  let scheme = isCore ? CORE : !compound ? goal.a : goal.c;
  if (isMain) scheme = p.level === 'principiante' ? { reps: goal.c.reps, rest: goal.main.rest } : goal.main;
  if (compound && ex.equipment === 'Peso corporal' && !(Number(ex.difficulty) > 2)) scheme = BODYWEIGHT;
  const reps = ex.unit === 'seg' ? level.hold : scheme.reps;
  const out = { sets: isMain ? level.main : isCore ? level.core : compound ? level.c : level.a, reps: reps[0], repsMax: reps[1], rest: scheme.rest };
  const tight = p.goal !== 'fuerza' && SHORT_RESTS.find(([limit]) => p.minutes <= limit);
  if (tight) out.rest = Math.min(out.rest, tight[isMain ? 1 : compound ? 2 : 3]);
  if (p.place === 'casa') out.rest = Math.min(out.rest, compound ? 75 : 45); // sin peso se recupera antes
  // El que ha pedido la persona, si cabe: en segundos, 'corto' o 'largo'
  if (p.rest > 0) out.rest = Math.min(p.rest, longestRest(p));
  else if (p.rest === 'corto' || (p.rest === 'largo' && p.minutes > 45)) out.rest = Math.max(30, Math.round(out.rest * (p.rest === 'corto' ? 0.7 : 1.3) / 15) * 15);
  const fixed = fixedFor(ex, p);
  if (fixed && fixed.sets) out.sets = fixed.sets;
  if (fixed && fixed.reps && !(ex.unit === 'seg' && fixed.repsMax)) Object.assign(out, { reps: fixed.reps, repsMax: fixed.repsMax || fixed.reps });
  return out;
}

/** Huecos de una sesión «por músculos»: primero lo imprescindible de cada uno y luego los extras por turnos. more: { triceps: 1 } adelanta los suyos. */
function muscleSession(muscles, withCore = false, more = {}) {
  const base = muscles.length === 1 ? 5 : muscles.length === 2 ? 3 : 2;
  const slots = [];
  const longest = Math.max(...muscles.map(m => MUSCLE_SLOTS[m].length));
  for (let i = 0; i < longest; i++) {
    muscles.forEach((m, order) => {
      const slot = MUSCLE_SLOTS[m][i];
      if (slot) slots.push({ slot, must: i < base, order, i: i - (more[m] || 0) });
    });
  }
  slots.sort((a, b) => b.must - a.must || a.i - b.i || a.order - b.order);
  if (withCore) slots.push({ slot: 'core' });
  const label = listText(muscles.map((m, i) => (i ? SHORT_NAMES[m].toLowerCase() : SHORT_NAMES[m])));
  return { label, muscles, slots: slots.map(x => x.slot) };
}

/**
 * Lo que se quiere mejorar abre la sesión, que es cuando más fuerza hay. Si son varios músculos, se turnan.
 * Devuelve el músculo o undefined si ese día ninguno tiene un ejercicio básico.
 */
function leadOf(def, { p, led }) {
  const [lead] = p.priorities.filter(m => def.slots.some(s => isPattern(s) && slotMuscle(s) === m)).sort((a, b) => (led.get(a) || 0) - (led.get(b) || 0));
  if (lead) led.set(lead, (led.get(lead) || 0) + 1);
  return lead;
}

/** Añade huecos para los músculos prioritarios (tras los básicos) y quita aislamiento de los que se quieren aflojar. */
function adaptSlots(def, p, lead) {
  const kept = {};
  const patterns = def.slots.filter(isPattern).map(slotMuscle);
  const slots = def.slots.filter(s => {
    const m = slotMuscle(s);
    if (!p.less.includes(m)) return true;
    kept[m] = (kept[m] || 0) + 1;
    // De lo que se quiere menos queda un básico, o dos si la sesión es toda de ese músculo
    return isPattern(s) && kept[m] <= (patterns.every(x => x === m) ? 2 : 1);
  }).map(slot => ({ slot }));
  const first = slots.findIndex(s => isPattern(s.slot) && slotMuscle(s.slot) === lead);
  if (first > 0) slots.unshift(...slots.splice(first, 1));
  (def.add || []).forEach(slot => slots.splice(2, 0, { slot, extra: true }));
  p.priorities.forEach(m => {
    if (!slots.some(s => slotMuscle(s.slot) === m)) return; // ese día no toca ese músculo
    const used = new Set(slots.map(s => s.slot));
    const focus = p.focus.find(z => ZONES[z].muscle === m);
    const slot = focus ? 'z:' + focus : MUSCLE_SLOTS[m].find(x => !isPattern(x) && !used.has(x)) || MUSCLE_SLOTS[m].find(x => !isPattern(x));
    const firstIso = slots.findIndex(s => !isPattern(s.slot));
    slots.splice(firstIso < 0 ? slots.length : firstIso, 0, { slot, extra: true });
  });
  return slots;
}

// ---------------- Ajustes de una sesión ----------------

/** Orden de la sesión: los básicos primero, luego el aislamiento agrupado por músculo y el abdomen al final. */
function sortItems(items, exById, muscles) {
  const rank = item => {
    const ex = exById.get(String(item.exId));
    if (!ex) return 900;
    if (ex.pattern === 'core') return 800;
    const muscle = muscles ? muscles.indexOf(ex.muscle) * 100 : 0; // «espalda y bíceps»: primero toda la espalda
    return Math.max(0, muscle) + (ex.kind === 'compuesto' ? 0 : 50);
  };
  return items.map((item, i) => ({ item, i })).sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i).map(x => x.item);
}

/** ¿Se pueden hacer seguidos? Dos aislamientos de músculos distintos, o un empuje y un tirón. */
function canPair(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'aislamiento') return a.muscle !== b.muscle;
  return a.pattern in OPPOSITE && b.pattern.startsWith(OPPOSITE[a.pattern]);
}

/** Une los ejercicios de dos en dos en superseries (se hacen seguidos y se descansa después). El primer básico va solo. */
export function pairSupersets(items, exById) {
  const plain = items.map(item => ({ ...item, group: undefined }));
  const out = [];
  const pending = [...plain];
  let letter = 65; // 'A'
  while (pending.length) {
    const item = pending.shift();
    const ex = exById.get(String(item.exId));
    out.push(item);
    if (!ex || item.main) continue;
    const j = pending.findIndex(other => {
      const o = exById.get(String(other.exId));
      return o && !other.main && canPair(ex, o);
    });
    if (j < 0) continue;
    const [mate] = pending.splice(j, 1);
    item.group = mate.group = String.fromCharCode(letter++);
    mate.sets = item.sets = Math.max(item.sets, mate.sets);
    out.push(mate);
  }
  return out;
}

/** Quita series (la que más tenga, sin bajar de 2 y dejando para el final lo que se quiere mejorar) y, si aun así no cabe, el último ejercicio que no hayas pedido. */
function trimToTime(items, { exById, p }, cardio) {
  const wished = item => p.priorities.includes(exById.get(String(item.exId)).muscle);
  while (sessionMinutes(items, exById, cardio) > p.minutes) {
    const longest = items.filter(i => i.sets > 2).sort((a, b) => wished(a) - wished(b) || b.sets - a.sets)[0];
    if (longest) {
      // En una superserie los dos ejercicios llevan las mismas series
      items.filter(i => i === longest || (i.group && i.group === longest.group)).forEach(i => { i.sets--; });
      continue;
    }
    const last = items.filter(i => !i.main && !p.include.includes(String(i.exId))).pop();
    if (items.length <= 3 || !last) break;
    items.splice(items.indexOf(last), 1);
    items.forEach(i => { if (last.group && i.group === last.group) i.group = undefined; });
  }
}

/**
 * Ajusta las series semanales de cada músculo a su rango: si faltan, suma series (hasta 4 o 5 por ejercicio)
 * o añade un ejercicio mientras la sesión quepa en el tiempo; si sobran, las quita del aislamiento.
 */
function balanceVolume(routines, ctx, minutes, cardio) {
  const { p, exById, goals, without } = ctx;
  const maxItems = LEVEL_PARAMS[p.level].maxItems;
  const maxSets = item => (p.level === 'principiante' || exById.get(String(item.exId)).kind !== 'compuesto' ? 4 : 5);
  const fits = r => sessionMinutes(r.items, exById, cardio) <= minutes;
  const muscleOf = item => (exById.get(String(item.exId)) || {}).muscle;
  const locked = item => { const f = fixedFor(exById.get(String(item.exId)), p); return !!f && !!f.sets; }; // sus series no se tocan
  /** Un músculo solo entra en una sesión donde ya está o que trabaja uno que va con él. */
  const canTrain = (r, m) => r.items.some(i => muscleOf(i) === m || (NEAR[m] || []).includes(muscleOf(i)));

  /** Es lo único de ese músculo ese día y ha pedido que salga esos días: «abdominales todos los días». */
  const promised = (r, item) => {
    const m = muscleOf(item), has = x => x.items.filter(i => muscleOf(i) === m).length;
    return !!p.freq[m] && has(r) === 1 && routines.filter(has).length <= p.freq[m];
  };

  // Se suma en la sesión más corta y se quita de la más larga, para que queden parecidas
  const byTime = () => [...routines].sort((a, b) => sessionMinutes(a.items, exById, cardio) - sessionMinutes(b.items, exById, cardio));

  function addSet(m) {
    for (const r of byTime()) {
      const item = r.items.find(i => muscleOf(i) === m && i.sets < maxSets(i) && !locked(i));
      if (!item) continue;
      item.sets++;
      if (fits(r)) return true;
      item.sets--;
    }
    return false;
  }
  /** El siguiente ejercicio de un músculo en una sesión. La espalda, después del pullover, se completa mejor remando que con el trapecio. */
  function nextFor(m, r) {
    ctx.day = r.day;
    const today = inSession(r.items.map(i => exById.get(String(i.exId))).filter(Boolean));
    const row = m === 'espalda' && today.zones.has('dorsal') && candidatesFor('tiron-horizontal', ctx, today, false)[0];
    const ex = row || candidatesFor(m === 'abdominales' ? 'core' : 'm:' + m, ctx, today, false)[0];
    return ex && { exId: ex.id, ...prescription(ex, p, false), slot: slotOf(ex) };
  }
  function addExercise(m) {
    for (const r of byTime()) {
      const item = r.items.length < maxItems && canTrain(r, m) && nextFor(m, r);
      if (!item) continue;
      r.items.push(item);
      if (fits(r)) return true;
      r.items.pop();
    }
    return false;
  }
  function removeSet(m, sets, min) {
    const longestFirst = byTime().reverse();
    for (const r of longestFirst) {
      const isos = r.items.filter(i => muscleOf(i) === m && exById.get(String(i.exId)).kind === 'aislamiento' && !p.include.includes(String(i.exId)));
      const item = isos.find(i => i.sets > 2 && !locked(i));
      if (item) { item.sets--; return true; }
      const last = isos[isos.length - 1];
      if (last && !promised(r, last) && r.items.length > 4 && sets - last.sets >= min) { r.items.splice(r.items.indexOf(last), 1); return true; }
    }
    // Sin aislamiento que recortar, salen de los básicos: primero de los secundarios
    for (const [main, least] of [[false, 2], [true, 3]]) {
      for (const r of longestFirst) {
        const item = r.items.find(i => muscleOf(i) === m && !!i.main === main && i.sets > least && !locked(i));
        if (item) { item.sets--; return true; }
      }
    }
    return false;
  }

  /**
   * Sin tiempo libre, lo prioritario se hace sitio en una sesión donde ya se trabaja: cambia un ejercicio de otro
   * músculo por uno suyo o, si no se puede, quita series sueltas a los demás. Ninguno baja de la mitad de su mínimo,
   * un músculo grande no pierde su único ejercicio del día y para empujar más no se tira menos.
   */
  function makeRoom(m) {
    const spares = (item, sets) => {
      const own = muscleOf(item), v = weeklyVolume(routines, exById, p)[own];
      if ((own === 'espalda' && ['pecho', 'hombro'].includes(m)) || (own === 'gemelos' && m === 'pierna')) return false;
      return !p.priorities.includes(own) && !locked(item) && v.sets - sets >= v.min / 2 || item.sets - sets >= 3;
    };
    for (const r of byTime()) {
      const own = r.items.filter(i => muscleOf(i) === m);
      if (!canTrain(r, m) || own.reduce((n, i) => n + i.sets, 0) >= sessionLimit(m)) continue;
      const next = nextFor(m, r);
      if (!next) continue;
      const item = { ...next, extra: true }, before = r.items;
      // El último aislamiento que se pueda soltar y, si no hay, el último básico secundario
      const isIso = i => exById.get(String(i.exId)).kind === 'aislamiento';
      const alone = i => ['pecho', 'espalda', 'pierna'].includes(muscleOf(i)) && before.filter(j => muscleOf(j) === muscleOf(i)).length === 1;
      const loose = before.filter(i => !i.main && !alone(i) && !promised(r, i) && !p.include.includes(String(i.exId)) && spares(i, i.sets));
      const out = loose.filter(isIso).pop() || loose.pop();
      if (out) {
        r.items = before.map(i => (i === out ? item : i));
        if (fits(r)) return true;
      }
      if (before.length < maxItems) { // una serie menos en los demás, de abajo arriba, y otra menos en el nuevo si aún falta
        const others = before.map(i => ({ ...i }));
        r.items = [...others, item];
        [...others].reverse().forEach(i => { if (!fits(r) && i.sets > (i.main ? 3 : 2) && spares(i, 1)) i.sets--; });
        while (!fits(r) && item.sets > 2) item.sets--;
        if (fits(r)) return true;
      }
      r.items = before;
    }
    return false;
  }

  for (let pass = 0; pass < 40; pass++) {
    const volume = weeklyVolume(routines, exById, p);
    // Primero lo que se quiere mejorar: el tiempo que quede es para eso
    const changed = [...p.priorities, ...MUSCLE_KEYS.filter(m => !p.priorities.includes(m))].map(m => {
      const v = volume[m];
      const gone = without && !v.sets && without[m].sets; // por reforzar uno, ninguno desaparece de la semana
      if (v.sets < (goals[m] || v.min) && !p.skip.includes(m)) return addSet(m) || addExercise(m) || ((m in goals || gone) && makeRoom(m));
      if (v.status === 'alto') return removeSet(m, v.sets, v.min);
      return false;
    });
    if (!changed.includes(true)) break;
  }

  // Con poco material, un día de un solo músculo se queda en nada: se completa con lo que menos series lleve
  routines.filter(r => r.items.length < 3).forEach(r => {
    const volume = weeklyVolume(routines, exById, p);
    const lack = m => volume[m].sets / volume[m].min;
    MUSCLE_KEYS.filter(m => !p.skip.includes(m)).sort((a, b) => lack(a) - lack(b)).forEach(m => {
      const item = r.items.length < 4 && nextFor(m, r);
      if (!item) return;
      r.items.push(item);
      if (!fits(r)) r.items.pop();
    });
  });
}

// ---------------- Generación ----------------

const defsOf = (split, count) => SPLITS[split].plan[count].map(s => (Array.isArray(s) ? muscleSession(s) : SESSIONS[s]));

/**
 * Reparto de la semana. Si pide «pecho 2 veces» o «pierna un día», el que más se acerque a eso; el suyo o el
 * automático ganan si empatan.
 */
function chooseSplit(p, count) {
  // En casa no hay ejercicios para dedicar un día entero a cada músculo
  if (p.split === 'musculos' && p.place === 'casa') return 'completo';
  if (p.split in SPLITS) return p.split;
  const wanted = Object.entries(p.freq);
  const miss = split => wanted.reduce((n, [m, times]) => {
    const days = defsOf(split, count).filter(def => def.slots.some(s => slotMuscle(s) === m)).length;
    return n + Math.abs(days - Math.min(times, count));
  }, 0);
  const options = [autoSplit(count, p.level), ...(p.place === 'casa' ? ['completo', 'torso-pierna'] : Object.keys(SPLITS))];
  return options.reduce((best, split) => (miss(split) < miss(best) ? split : best));
}

/**
 * Sesiones cuando se deja fuera pecho, espalda o pierna. Hasta 3 días, todo lo que queda cada día; desde 4, por
 * turnos: torso y pierna o, sin pierna, los que empujan y los que tiran.
 */
function defsWithout(skip, count) {
  const has = m => !skip.includes(m);
  const upper = TORSO.filter(has), lower = ['pierna', 'gemelos'].filter(has);
  const cycle = list => Array.from({ length: count }, (_, i) => list[i % list.length]);
  if (!lower.length && upper.length === TORSO.length) return cycle(count < 4 ? TEMPLATES.torso : ['push', 'pull']).map(s => SESSIONS[s]);
  let turns = [[...upper, ...lower]];
  if (count >= 4 && lower.length && upper.length) turns = [upper, lower];
  else if (count >= 4 && upper.length >= 4) turns = [0, 1].map(turn => upper.filter((_, i) => i % 2 === turn));
  const label = muscles => (muscles === lower ? 'Pierna' : muscles.length >= 4 && !muscles.includes('pierna') ? 'Torso' : null);
  return cycle(turns).map(muscles => {
    const session = muscleSession(muscles.length ? muscles : ['abdominales'], has('abdominales') && muscles.length > 0);
    return { ...session, label: label(muscles) || session.label };
  });
}

/**
 * Ajusta las sesiones a los días que pide de cada músculo: hace un hueco donde falta, adelanta el que está tan al final
 * que podría no caber y lo quita de las sesiones que sobran.
 */
function withFrequency(defs, freq) {
  const out = defs.map(def => ({ ...def, add: [] }));
  Object.entries(freq).forEach(([m, times]) => {
    const count = def => def.slots.filter(s => slotMuscle(s) === m).length;
    const without = out.filter(def => !count(def)), having = out.filter(count).sort((a, b) => count(b) - count(a));
    without.slice(0, Math.max(0, times - having.length)).forEach(def => def.add.push(MUSCLE_SLOTS[m][0]));
    having.slice(0, times).forEach(def => {
      const at = def.slots.findIndex(s => slotMuscle(s) === m);
      if (at < 4) return;
      def.add.push(def.slots[at]);
      def.slots = def.slots.filter((_, i) => i !== at);
    });
    having.slice(times).forEach(def => {
      const left = def.slots.filter(s => slotMuscle(s) !== m && !(m === 'pierna' && slotMuscle(s) === 'gemelos'));
      if (left.length < 5 && m !== 'pierna') return; // un día entero de ese músculo no se puede vaciar…
      if (left.length < 5) Object.assign(def, SESSIONS.upperA); // …pero uno de pierna puede ser de torso
      else Object.assign(def, { slots: left, label: m === 'pierna' && def.label === 'Cuerpo completo' ? 'Torso' : def.label });
    });
  });
  return out;
}

/** Comprueba el perfil y prepara lo que comparten todas las sesiones. Lanza Error con un texto para el usuario. */
function createContext(profile, exercises, seed, { known = [], keep = {}, shun = [] } = {}) {
  const p = normalizeProfile(profile);
  if (!GOAL_PARAMS[p.goal]) throw new Error('Objetivo no válido');
  if (!LEVEL_PARAMS[p.level]) throw new Error('Nivel no válido');
  if (!EQUIPMENT_BY_PLACE[p.place]) throw new Error('Material no válido');
  if (!(p.minutes >= 20 && p.minutes <= 240)) throw new Error('Tiempo por sesión no válido');
  const pool = exercises.filter(e => usable(e, p));
  if (pool.length < 4) throw new Error('Quedan muy pocos ejercicios: quita alguna restricción');
  // Huecos en los que cuidar una zona ha dejado fuera algún ejercicio (se explica en el motivo)
  const spared = new Set();
  const withoutCare = { ...p, avoid: [] };
  exercises.filter(e => usable(e, withoutCare)).forEach(e => (e.stress || []).forEach(z => { if (p.avoid.includes(z)) spared.add(slotOf(e) + z); }));
  return {
    p, pool, spared, exById: indexById(exercises), rand: rng(seed == null ? 1 : seed),
    usedWeek: new Map(), usedZones: new Map(),
    led: new Map(), // cuántas sesiones ha abierto cada músculo prioritario
    goals: {},      // series a la semana a las que tiene que llegar: { pecho: 15 }
    without: null,  // volumen que tendría el plan sin esas prioridades
    known: new Map(known.map(k => [String(k.id), k])),
    keep: Object.fromEntries(Object.entries(keep).map(([day, ids]) => [day, new Set(ids.map(String))])), day: null,
    shun: new Set(shun)
  };
}

/** Rellena una sesión hueco a hueco mientras quepa en el tiempo. */
function buildSession(def, ctx, cardio, day) {
  const { p, exById } = ctx;
  ctx.day = day;
  const today = inSession([]);
  const count = (map, key) => { if (key) map.set(key, (map.get(key) || 0) + 1); };
  const items = [];
  const lead = leadOf(def, ctx);
  const muscles = def.muscles && lead ? [lead, ...def.muscles.filter(m => m !== lead)] : def.muscles;
  let mainDone = false;
  for (const { slot, extra } of adaptSlots(def, p, lead)) {
    if (items.length >= LEVEL_PARAMS[p.level].maxItems) break;
    const isMain = isPattern(slot) && !mainDone;
    const ex = candidatesFor(slot, ctx, today, isMain, !!def.muscles)[0];
    if (!ex) continue; // con este material no hay nada para ese hueco
    const item = { exId: ex.id, ...prescription(ex, p, isMain && ex.kind === 'compuesto'), slot, extra };
    // ¿Cabe en el tiempo? Siempre se dejan al menos 3 ejercicios
    const next = p.supersets ? pairSupersets(sortItems(items.concat(item), exById, muscles), exById) : items.concat(item);
    if (items.length >= 3 && sessionMinutes(next, exById, cardio) > p.minutes) continue;
    if (isMain && ex.kind === 'compuesto') { mainDone = true; item.main = true; }
    today.ids.add(idOf(ex));
    if (ex.zone) today.zones.add(ex.zone);
    today.families.add(family(ex));
    count(ctx.usedWeek, idOf(ex));
    count(ctx.usedZones, ex.zone);
    items.push(item);
  }
  return { label: def.label, muscles, items: sortItems(items, exById, muscles) };
}

/** Lo que la persona pide expresamente y no ha encontrado hueco: sustituye al último aislamiento de su músculo. */
function placeRequested(routines, ctx) {
  ctx.p.include.forEach(id => {
    const ex = ctx.exById.get(id);
    if (!ex || !usable(ex, ctx.p) || routines.some(r => r.items.some(i => String(i.exId) === id))) return;
    const muscleOf = item => (ctx.exById.get(String(item.exId)) || {}).muscle;
    const target = routines.find(r => r.items.some(i => muscleOf(i) === ex.muscle)) || routines[0];
    const same = target.items.filter(i => muscleOf(i) === ex.muscle && !i.main && !ctx.p.include.includes(String(i.exId)));
    const item = { exId: ex.id, ...prescription(ex, ctx.p, false), slot: slotOf(ex) };
    if (same.length) target.items[target.items.lastIndexOf(same[same.length - 1])] = item;
    else target.items.push(item);
  });
}

/** «Sin pierna ni gemelos» o, si queda poco, «Solo pecho y espalda». */
export function skipText(skip) {
  const names = list => list.map(m => SHORT_NAMES[m].toLowerCase());
  const left = MUSCLE_KEYS.filter(m => !skip.includes(m));
  if (left.length <= 3) return 'Solo ' + listText(names(left));
  return 'Sin ' + names(MUSCLE_KEYS.filter(m => skip.includes(m))).join(', ').replace(/, ([^,]*)$/, ' ni $1');
}

/** Pone A, B… a las sesiones que se llaman igual. */
function nameRoutines(routines) {
  const total = {}, seen = {};
  routines.forEach(r => { total[r.label] = (total[r.label] || 0) + 1; });
  routines.forEach(r => {
    if (total[r.label] === 1) { r.name = r.label; return; }
    seen[r.label] = (seen[r.label] || 0) + 1;
    r.name = r.label + ' ' + String.fromCharCode(64 + seen[r.label]);
  });
}

/** Últimos pasos comunes: superseries, tiempo, motivos y totales. */
function finish(routines, ctx, cardio) {
  const { p, exById } = ctx;
  routines.forEach(r => {
    r.items = sortItems(r.items, exById, r.muscles);
    if (p.supersets) r.items = pairSupersets(r.items, exById);
    trimToTime(r.items, ctx, cardio);
    r.items = r.items.map(item => {
      const { main, extra, ...rest } = item;
      return { ...rest, why: reasonFor(exById.get(String(item.exId)), { ...rest, extra }, ctx, main) };
    });
  });
  return recalc({ routines }, p, exById);
}

/** Vuelve a calcular minutos y volumen de un plan (también después de cambiarlo a mano). */
export function recalc(plan, profile, exById) {
  const p = normalizeProfile(profile);
  const cardio = cardioMinutes(p);
  plan.routines.forEach(r => { r.estMin = sessionMinutes(r.items, exById, cardio); });
  plan.volume = weeklyVolume(plan.routines, exById, p);
  plan.cardio = cardio;
  plan.warmup = WARMUP_MIN;
  return plan;
}

/** Lo que se quiere mejorar sube 3 series sobre lo que tendría sin pedirlo (y otras 3 cada vez que se insiste), hasta su máximo. */
const STEP = 3;
function goalsFor(p, without) {
  return Object.fromEntries(p.priorities.map(m => {
    const [min, max] = setRange(m, p);
    return [m, Math.min(max, Math.max(min, without[m].sets + STEP * (p.boost[m] || 1)))];
  }));
}

/**
 * Crea el plan de la semana. exercises = catálogo de la API.
 * context: { known: ejercicios que ya hace (logica/contexto.js), keep: lo que tenía cada día, para tocar lo mínimo: { Lunes: [ids] },
 *            shun: ids que se dejan para el final, bare: true para saber cómo sería el plan sin prioridades }.
 */
export function generate(profile, exercises, seed, context) {
  const ctx = createContext(profile, exercises, seed, context);
  const { p } = ctx;
  const cardio = cardioMinutes(p);
  const without = p.priorities.length && !(context && context.bare) ? generate({ ...profile, priorities: [], focus: [] }, exercises, seed, { ...context, bare: true }).volume : null;
  if (without) Object.assign(ctx, { without, goals: goalsFor(p, without) });

  let defs, days, split, why;
  if (p.sessions.length) { // «lunes pecho y tríceps, martes pierna…»
    const withAbs = p.sessions.some(s => s.muscles.includes('abdominales')) || p.skip.includes('abdominales');
    const left = MUSCLE_KEYS.filter(m => !p.skip.includes(m));
    const seen = {};
    defs = withFrequency(p.sessions.map(s => {
      const list = TEMPLATES[s.group];
      const muscles = s.muscles.filter(m => left.includes(m));
      if (!list || muscles.length < s.muscles.length) return muscleSession(muscles.length ? muscles : left, !withAbs); // si ese día era de algo que ya no quiere, lo que queda
      seen[s.group] = (seen[s.group] || 0) + 1;
      return SESSIONS[list[(seen[s.group] - 1) % list.length]];
    }), p.freq);
    days = p.sessions.map(s => s.day);
    split = 'Tu reparto';
    why = p.sessions.some(s => s.filled) ? 'Lo que has pedido y, en los demás días, lo que faltaba para trabajar todo el cuerpo.' : 'Los días y los músculos que has pedido.';
  } else {
    const count = p.days.length;
    if (count < 2 || count > 6) throw new Error('Elige entre 2 y 6 días');
    days = p.order.length === count && p.order.every(d => p.days.includes(d)) ? p.order : p.days;
    if (['pecho', 'espalda', 'pierna'].some(m => p.skip.includes(m))) {
      defs = defsWithout(p.skip, count);
      split = skipText(p.skip);
      why = 'Solo los músculos que has pedido, repartidos para que descansen entre una sesión y otra.';
    } else {
      const key = chooseSplit(p, count);
      defs = withFrequency(defsOf(key, count), p.freq);
      split = SPLITS[key].name;
      why = WHY[key];
    }
  }
  const routines = defs.map((def, i) => ({ day: days[i], ...buildSession(def, ctx, cardio, days[i]) }))
    .sort((a, b) => WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day));
  nameRoutines(routines);
  placeRequested(routines, ctx);
  balanceVolume(routines, ctx, p.minutes, cardio);
  const plan = finish(routines, ctx, cardio);
  const notes = notesFor(p, routines, ctx.exById);
  const stuck = without ? p.priorities.filter(m => plan.volume[m].sets <= without[m].sets) : [];
  if (stuck.length) notes.unshift(stuckNote(stuck, plan.volume, p));
  return { ...plan, split, why, notes };
}

/**
 * Una sola sesión para hoy con lo que más falta hace: los músculos ya recuperados que llevan
 * menos series esta semana, o los que pida la persona.
 * context: { known, recovery: { pecho: { ready: 0-1, days } }, weekSets: { pecho: 6 } }
 */
export function generateToday(profile, exercises, seed, context = {}) {
  const ctx = createContext(profile, exercises, seed, context);
  const { p } = ctx;
  const { recovery = {}, weekSets = {} } = context;
  const need = m => {
    const missing = Math.max(0, 1 - (weekSets[m] || 0) / setRange(m, p)[0]);
    return (0.3 + missing) * (recovery[m] ? recovery[m].ready : 1);
  };
  const pick = (list, n) => list.filter(m => !p.skip.includes(m)).sort((a, b) => need(b) - need(a)).slice(0, n);
  const big = pick(['pecho', 'espalda', 'pierna'], p.minutes >= 45 ? 2 : 1);
  const small = pick(['hombro', 'biceps', 'triceps', ...(big.includes('pierna') ? ['gemelos'] : [])], p.minutes >= 90 ? 2 : 1);
  // Los que pide o los del ejercicio que pide; los grandes van antes que los pequeños, que se cansan con ellos
  const asked = [...new Set(p.include.map(id => ctx.exById.get(id)).filter(Boolean).map(ex => ex.muscle))];
  const isBig = m => ['pecho', 'espalda', 'pierna'].includes(m);
  const muscles = (p.priorities.length ? [...p.priorities] : [...new Set([...asked, ...big, ...small])].slice(0, Math.max(asked.length, 3))).sort((a, b) => isBig(b) - isBig(a));
  if (!muscles.length) throw new Error('Has dejado fuera todos los músculos');
  const cardio = cardioMinutes(p);
  const session = muscleSession(muscles, !p.skip.includes('abdominales'), p.boost);
  // Las prioridades ya mandan en qué músculos se eligen: aquí no suman huecos de más
  const today = { ...ctx, p: { ...p, priorities: [] } };
  const routine = { day: '', ...buildSession(session, today, cardio, ''), name: 'Sesión de ' + session.label.toLowerCase() };
  placeRequested([routine], today);
  const plan = finish([routine], today, cardio);
  const [first] = muscles;
  const days = recovery[first] && recovery[first].days;
  const why = p.priorities.length ? 'Los músculos que has pedido.'
    : SHORT_NAMES[first] + (days == null ? ' lleva más de una semana sin entrenar' : days < 1 ? ' es lo que más falta hace' : ' lleva ' + (days === 1 ? 'un día' : days + ' días') + ' de descanso') +
      ' y esta semana ' + (weekSets[first] ? 'solo suma ' + weekSets[first] + ' series.' : 'aún no suma series.');
  return { ...plan, split: routine.name, why, notes: [], single: true, muscles };
}

/** Cuando no se puede dar más de lo que pide, se dice por qué. */
export function stuckNote(muscles, volume, profile) {
  const p = normalizeProfile(profile);
  const names = listText(muscles.map(m => SHORT_NAMES[m].toLowerCase()));
  if (muscles.every(m => volume[m].sets >= setRange(m, p)[1] - 1)) return 'Ya tienes las series de ' + names + ' que se recomiendan para tu nivel: con más, solo recuperarías peor.';
  return 'En ' + p.days.length + ' días de ' + timeText(p.minutes) + ' no caben más series de ' + names + ' sin descuidar lo demás. Prueba con un día más, sesiones más largas o superseries.';
}

function notesFor(p, routines, exById) {
  const notes = [];
  const muscles = new Map([...exById].map(([id, ex]) => [id, ex.muscle]));
  const index = bmiInfo(p.weight, p.height).label;
  if (index === 'bajo') notes.push(p.goal === 'grasa' ? 'Tu IMC sale bajo: te encaja más el objetivo «Ganar músculo».' : 'Tu IMC sale bajo: para progresar necesitas comer suficiente.');
  if (index === 'alto' || index === 'muy alto') notes.push('Suma caminatas o cardio suave en los días de descanso.');
  if (index === 'muy alto') notes.push('Empieza con pesos cómodos y, si tienes dudas, consúltalo con un profesional.');
  if (p.level === 'principiante' && routines.length >= 5) notes.push('Para empezar, con 3 o 4 días suele bastar.');
  Object.entries(p.freq).forEach(([m, asked]) => {
    const times = asked > 6 ? routines.length : asked;
    const days = routines.filter(r => r.items.some(i => muscles.get(String(i.exId)) === m)).length;
    if (days !== times) notes.push(SHORT_NAMES[m] + ': sale ' + days + (days === 1 ? ' día' : ' días') + ' y pediste ' + times + '. Con ' + routines.length + ' sesiones no cuadra mejor.');
  });
  if (p.avoid.length) notes.push('Los ejercicios elegidos no cargan ' + listText(p.avoid.map(z => STRESS_PHRASES[z])) + '. Si algo te molesta, para.');
  if (p.cardio === 'si' && !cardioMinutes(p)) notes.push('En ' + p.minutes + ' min de fuerza no cabe el cardio: déjalo para otro día.');
  if (p.rest === 'largo' && p.minutes <= 45) notes.push('En ' + p.minutes + ' min no caben descansos más largos: los he dejado como estaban.');
  if (p.rest > longestRest(p)) notes.push('En ' + p.minutes + ' min no caben descansos de ' + p.rest + ' s: los he dejado en ' + longestRest(p) + '.');
  if (p.rest === 'corto' || (p.rest > 0 && p.rest < 90)) notes.push('Descansando poco moverás menos peso en los ejercicios grandes: es normal.');
  if (p.minutes >= 120) notes.push('Son sesiones largas: si el rendimiento cae mucho, recorta los últimos ejercicios.');
  if (p.place === 'casa') notes.push('Cuando llegues al máximo de repeticiones, hazlas más lentas o con pausa.');
  if (p.place === 'casa' && p.split === 'musculos') notes.push('Sin material no hay ejercicios para dedicar un día a cada músculo: he repartido todo el cuerpo.');
  if (p.place !== 'gimnasio' && !p.have.includes('Barra de dominadas')) notes.push('Sin polea ni barra de dominadas no hay tirones desde arriba: la espalda se trabaja remando.');
  return notes;
}

// ---------------- Cambiar un ejercicio ----------------

/** Alternativas para un ejercicio de una sesión: mismo papel, material y zonas permitidas, de mejor a peor. */
export function alternatives(items, itemIndex, exercises, profile, known = []) {
  const item = items[itemIndex];
  const ex = item && exercises.find(e => idOf(e) === String(item.exId));
  if (!ex) return [];
  const p = normalizeProfile(profile);
  // El que se va no cuenta como repetido: lo más parecido a un press inclinado es otro press inclinado
  const today = { ...inSession(items.filter(i => i !== item).map(i => exercises.find(e => idOf(e) === String(i.exId))).filter(Boolean)), zones: new Set() };
  today.ids.add(idOf(ex));
  const ctx = { p, pool: exercises.filter(e => usable(e, p)), usedWeek: new Map(), usedZones: new Map(), known: new Map(known.map(k => [String(k.id), k])), keep: {}, shun: new Set(), rand: () => 0 };
  const list = candidatesFor(slotOf(ex), ctx, today, false);
  // Primero los que trabajan justo la misma zona
  return list.filter(e => e.zone === ex.zone).concat(list.filter(e => e.zone !== ex.zone));
}

/** Pone un ejercicio en el sitio de otro, con las series y repeticiones que le tocan. */
export function replaceItem(item, ex, profile, isMain) {
  const next = { ...item, exId: ex.id, ...prescription(ex, normalizeProfile(profile), isMain && ex.kind === 'compuesto'), slot: slotOf(ex), why: 'Lo has cambiado tú.' };
  return item.group ? { ...next, sets: item.sets } : next; // en una superserie los dos llevan las mismas series
}

/** Quita los campos internos antes de guardar en la API. */
export function toApiRoutine(r) {
  return {
    name: r.name, day: r.day || '', notes: r.notes || '', generated: true,
    items: r.items.map(i => ({ exId: i.exId, sets: i.sets, reps: i.reps, repsMax: i.repsMax, rest: i.rest, ...(i.group ? { group: i.group } : {}), ...(i.why ? { why: i.why } : {}) }))
  };
}
