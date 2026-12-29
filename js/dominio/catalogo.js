/**
 * dominio/catalogo.js
 * Constantes del dominio compartidas por toda la aplicación: grupos musculares,
 * material, patrones de movimiento, zonas a cuidar, días, opciones del generador,
 * comidas del día, grupos de alimentos y opciones del objetivo de nutrición.
 * Los datos (ejercicios, rutinas, alimentos…) no viven aquí: los sirve la API (db.json).
 */

/** Grupos musculares (clave → texto visible). */
export const MUSCLES = {
  pecho: 'Pecho',
  espalda: 'Espalda',
  hombro: 'Hombro',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  pierna: 'Pierna',
  gemelos: 'Gemelos',
  abdominales: 'Abdominales',
  otros: 'Otros'
};

/**
 * Parte concreta que trabaja un ejercicio dentro de su músculo. El generador la usa para que una
 * sesión no repita lo mismo (dos curls femorales y ninguna extensión, por ejemplo).
 */
export const ZONES = {
  'pecho-medio': { muscle: 'pecho', label: 'parte media' },
  'pecho-alto': { muscle: 'pecho', label: 'parte alta' },
  'dorsal': { muscle: 'espalda', label: 'dorsal' },
  'espalda-media': { muscle: 'espalda', label: 'espalda media' },
  'trapecio': { muscle: 'espalda', label: 'trapecio' },
  'lumbar': { muscle: 'espalda', label: 'zona lumbar' },
  'hombro-delantero': { muscle: 'hombro', label: 'parte delantera' },
  'hombro-lateral': { muscle: 'hombro', label: 'parte lateral' },
  'hombro-posterior': { muscle: 'hombro', label: 'parte posterior' },
  'biceps': { muscle: 'biceps', label: 'bíceps' },
  'braquial': { muscle: 'biceps', label: 'braquial y antebrazo' },
  'triceps-largo': { muscle: 'triceps', label: 'cabeza larga' },
  'triceps-lateral': { muscle: 'triceps', label: 'cabeza lateral' },
  'cuadriceps': { muscle: 'pierna', label: 'cuádriceps' },
  'femoral': { muscle: 'pierna', label: 'femoral' },
  'gluteo': { muscle: 'pierna', label: 'glúteo' },
  'aductor': { muscle: 'pierna', label: 'aductores' },
  'gemelo': { muscle: 'gemelos', label: 'gemelo' },
  'soleo': { muscle: 'gemelos', label: 'sóleo' },
  'recto': { muscle: 'abdominales', label: 'recto abdominal' },
  'oblicuo': { muscle: 'abdominales', label: 'oblicuos' },
  'estabilidad': { muscle: 'abdominales', label: 'estabilidad' }
};

/** Material con el que se hace cada ejercicio. */
export const EQUIPMENT = ['Máquina', 'Barra', 'Barra Z', 'Polea', 'Mancuernas', 'Peso corporal'];

/** Patrón de movimiento: el generador lo usa para equilibrar cada sesión. */
export const PATTERNS = {
  'sentadilla': 'Sentadilla (empuje de pierna)',
  'bisagra': 'Bisagra de cadera (peso muerto, hip thrust)',
  'unilateral': 'Pierna a una pierna (zancadas, búlgara)',
  'empuje-horizontal': 'Empuje horizontal (press de pecho)',
  'empuje-vertical': 'Empuje vertical (press de hombro)',
  'tiron-horizontal': 'Tirón horizontal (remos)',
  'tiron-vertical': 'Tirón vertical (jalón, dominadas)',
  'aislamiento': 'Aislamiento (un solo músculo)',
  'core': 'Core / abdomen'
};

/** Zonas del cuerpo que un ejercicio carga (para «Zonas a cuidar»). */
export const STRESS_ZONES = { rodilla: 'Rodilla', hombro: 'Hombro', lumbar: 'Zona lumbar' };
/** Las mismas zonas dentro de una frase: «sin cargar la rodilla». */
export const STRESS_PHRASES = { rodilla: 'la rodilla', hombro: 'el hombro', lumbar: 'la zona lumbar' };

/** Dificultad técnica: el generador no propone ejercicios difíciles a principiantes. */
export const DIFFICULTY = { 1: 'Fácil', 2: 'Media', 3: 'Difícil' };

export const WEEK_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

/** En qué se mide una serie. */
export const UNITS = { reps: 'Repeticiones', seg: 'Segundos' };

/** Opciones del formulario del generador (valor → texto visible). */
export const GENERATOR_OPTIONS = {
  goal: { musculo: 'Ganar músculo', fuerza: 'Ganar fuerza', grasa: 'Perder grasa', mantener: 'Mantenerme en forma' },
  level: { principiante: 'Principiante', intermedio: 'Intermedio', avanzado: 'Avanzado' },
  place: { gimnasio: 'Gimnasio completo', mancuernas: 'Solo mancuernas', casa: 'En casa, sin material' },
  minutes: { 30: '30 min', 45: '45 min', 60: '1 h', 90: '1 h 30', 120: '2 h', 150: '2 h 30', 180: '3 h' },
  split: { auto: 'El que mejor encaje', completo: 'Cuerpo completo', 'torso-pierna': 'Torso y pierna', ppl: 'Empuje, tirón y pierna', musculos: 'Por músculos' },
  prefer: { '': 'De todo', maquinas: 'Máquinas y poleas', libre: 'Peso libre', mancuernas: 'Mancuernas' }
};

// ---------- Nutrición ----------

/** Comidas del diario, en el orden en que se muestran. */
export const MEALS = { desayuno: 'Desayuno', comida: 'Comida', merienda: 'Merienda', cena: 'Cena', picoteo: 'Picoteo' };
/** Las mismas comidas dentro de una frase: «Añadir a la cena». */
export const MEAL_PHRASES = { desayuno: 'al desayuno', comida: 'a la comida', merienda: 'a la merienda', cena: 'a la cena', picoteo: 'al picoteo' };

/** Grupos del catálogo de alimentos. */
export const FOOD_GROUPS = {
  cereales: 'Cereales, pan y pasta',
  legumbres: 'Legumbres',
  carnes: 'Carne y embutido',
  pescados: 'Pescado y marisco',
  lacteos: 'Huevos y lácteos',
  verduras: 'Verdura y patata',
  frutas: 'Fruta',
  'frutos-secos': 'Frutos secos y semillas',
  grasas: 'Aceites y salsas',
  dulces: 'Dulces y aperitivos',
  bebidas: 'Bebidas',
  platos: 'Platos preparados',
  envasados: 'Productos envasados',
  suplementos: 'Suplementos'
};

/** De dónde salen los datos de un alimento. */
export const FOOD_SOURCES = { catalogo: 'Catálogo', propio: 'Propio', openfoodfacts: 'Open Food Facts' };

/** Macronutrientes: texto y clase CSS de su color (siempre va acompañado del nombre). */
export const MACROS = {
  protein: { label: 'Proteína', short: 'P', cls: 'm-protein' },
  carbs: { label: 'Hidratos', short: 'H', cls: 'm-carbs' },
  fat: { label: 'Grasa', short: 'G', cls: 'm-fat' }
};

/** Opciones del formulario del objetivo de nutrición (el objetivo es el mismo que el del generador). */
export const NUTRITION_OPTIONS = {
  sex: { hombre: 'Hombre', mujer: 'Mujer' },
  activity: { sedentario: 'Sedentario', ligero: 'Algo activo', moderado: 'Activo', alto: 'Muy activo' },
  goal: GENERATOR_OPTIONS.goal
};
