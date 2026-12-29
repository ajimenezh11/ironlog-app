/**
 * logica/nutricion.js
 * Cálculos de nutrición. Son funciones puras: reciben datos y devuelven resultados,
 * sin tocar la página ni la API, así que se prueban con Node (tests/nutrition.test.js).
 *
 * Fuentes de las reglas (detalle en doc/decisiones-tecnicas.md, ADR-017):
 *  - Gasto en reposo: ecuación de Mifflin-St Jeor (1990), obtenida con adultos de 19 a 78 años.
 *  - Proteína: 1,6–2,0 g por kg, dentro del rango 1,4–2,0 de la ISSN (2017).
 *  - Grasa: en torno al 28 % de la energía (rango de la EFSA para adultos: 20–35 %).
 * Es orientativo: no sustituye a un profesional.
 */

/** Kilocalorías por gramo de cada macronutriente. */
export const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 };

/** Por cuánto se multiplica el gasto en reposo según lo que te mueves. */
export const ACTIVITY_FACTOR = { sedentario: 1.2, ligero: 1.375, moderado: 1.55, alto: 1.725 };

/**
 * Qué cambia con cada objetivo:
 *  factor  → calorías respecto al gasto total (1 = las mismas)
 *  maxDiff → tope de esa diferencia, en kcal
 *  protein → gramos por kg de peso
 *  fat     → parte de las calorías que viene de la grasa
 */
export const GOAL_RULES = {
  musculo: { factor: 1.10, maxDiff: 400, protein: 1.8, fat: 0.27 },
  fuerza: { factor: 1.05, maxDiff: 250, protein: 1.8, fat: 0.28 },
  grasa: { factor: 0.82, maxDiff: 500, protein: 2.0, fat: 0.28 },
  mantener: { factor: 1, maxDiff: 0, protein: 1.6, fat: 0.30 }
};

/** Mínimos de seguridad: nunca se proponen menos calorías que estas ni que el gasto en reposo. */
export const MIN_KCAL = { hombre: 1500, mujer: 1200 };

/** Un kilo de peso equivale, aproximadamente, a 7700 kcal. */
const KCAL_PER_KG = 7700;

const roundTo = (n, step) => Math.round(n / step) * step;
const round1 = n => Math.round(n * 10) / 10;

/** Índice de masa corporal. */
export function bmi(weight, height) {
  return round1(weight / Math.pow(height / 100, 2));
}

/** Gasto en reposo (kcal/día) con la ecuación de Mifflin-St Jeor. */
export function restingEnergy({ sex, weight, height, age }) {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'hombre' ? 5 : -161);
}

/** Calorías que salen de unos gramos de macronutrientes. */
export function kcalFromMacros({ protein, carbs, fat }) {
  return Math.round(protein * KCAL_PER_GRAM.protein + carbs * KCAL_PER_GRAM.carbs + fat * KCAL_PER_GRAM.fat);
}

/**
 * Objetivo diario a partir de los datos del usuario.
 * profile: { sex, age, weight (kg), height (cm), activity, goal }
 * Devuelve { kcal, protein, carbs, fat, resting, maintenance, weeklyKg, bmi, notes }.
 */
export function calculateGoal(profile) {
  const notes = [];
  const rules = GOAL_RULES[profile.goal];
  const index = bmi(profile.weight, profile.height);
  const resting = restingEnergy(profile);
  const maintenance = resting * ACTIVITY_FACTOR[profile.activity];

  // Diferencia respecto al gasto total, con un tope
  let diff = maintenance * (rules.factor - 1);
  diff = Math.max(-rules.maxDiff, Math.min(rules.maxDiff, diff));

  if (diff < 0 && index < 18.5) {
    diff = 0;
    notes.push('Con tu peso y tu altura no conviene comer de menos, así que se mantiene tu gasto. Si quieres cambiar de peso, consulta antes con un profesional.');
  }

  let kcal = maintenance + diff;
  const floor = Math.max(resting, MIN_KCAL[profile.sex]);
  if (kcal < floor) {
    kcal = floor;
    notes.push('Se ha subido hasta tu mínimo para no quedar por debajo de lo que gastas en reposo.');
  }
  kcal = roundTo(kcal, 10);

  // Con obesidad, la proteína se calcula sobre el peso que tendría con un IMC de 30
  let refWeight = profile.weight;
  if (index > 30) {
    refWeight = 30 * Math.pow(profile.height / 100, 2);
    notes.push('La proteína se calcula sobre un peso de referencia de ' + Math.round(refWeight) + ' kg, no sobre tu peso total.');
  }

  const protein = roundTo(refWeight * rules.protein, 5);
  const fat = roundTo(kcal * rules.fat / KCAL_PER_GRAM.fat, 5);
  // Los hidratos ocupan las calorías que quedan
  const carbs = Math.max(0, Math.round((kcal - protein * KCAL_PER_GRAM.protein - fat * KCAL_PER_GRAM.fat) / KCAL_PER_GRAM.carbs));

  return {
    kcal, protein, carbs, fat,
    resting: Math.round(resting),
    maintenance: roundTo(maintenance, 10),
    weeklyKg: Math.round((kcal - maintenance) * 7 / KCAL_PER_KG * 20) / 20 || 0, // en saltos de 0,05 kg (|| 0 evita el «−0»)
    bmi: index,
    notes
  };
}

/** Calorías y macros de una cantidad de un alimento (los valores del alimento son por 100 g). */
export function macrosFor(food, grams) {
  const k = grams / 100;
  return {
    kcal: Math.round(food.kcal * k),
    protein: round1(food.protein * k),
    carbs: round1(food.carbs * k),
    fat: round1(food.fat * k)
  };
}

/** Suma de calorías y macros de una lista de apuntes del diario. */
export function totals(entries) {
  const sum = entries.reduce((acc, e) => ({
    kcal: acc.kcal + e.kcal,
    protein: acc.protein + e.protein,
    carbs: acc.carbs + e.carbs,
    fat: acc.fat + e.fat
  }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  return { kcal: Math.round(sum.kcal), protein: round1(sum.protein), carbs: round1(sum.carbs), fat: round1(sum.fat) };
}

/** Comparación con el objetivo: { value, goal, left, ratio } (ratio 1 = objetivo cumplido). */
export function progressOf(value, goal) {
  return { value, goal, left: Math.round(goal - value), ratio: goal > 0 ? value / goal : 0 };
}

/** Totales de cada día de una lista de días: [{ date, kcal, protein, carbs, fat, count }]. */
export function totalsByDay(entries, days) {
  return days.map(date => {
    const own = entries.filter(e => e.date === date);
    return Object.assign({ date, count: own.length }, totals(own));
  });
}

/** Media de los días con algo apuntado (los días vacíos no cuentan). */
export function averageDay(byDay) {
  const logged = byDay.filter(d => d.count > 0);
  if (!logged.length) return null;
  const mean = key => logged.reduce((acc, d) => acc + d[key], 0) / logged.length;
  return { days: logged.length, kcal: Math.round(mean('kcal')), protein: Math.round(mean('protein')), carbs: Math.round(mean('carbs')), fat: Math.round(mean('fat')) };
}

/** Comida que toca según la hora, para proponerla al añadir un alimento. */
export function mealForHour(hour) {
  if (hour < 12) return 'desayuno';
  if (hour < 17) return 'comida';
  if (hour < 20) return 'merienda';
  return 'cena';
}

/**
 * Código de barras válido: 8, 12, 13 o 14 cifras y que cuadre la última, que es de control.
 * Se multiplican las demás por 3 y 1 alternando desde la derecha; la de control
 * completa la suma hasta la siguiente decena.
 */
export function validBarcode(code) {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const control = digits.pop();
  const sum = digits.reverse().reduce((acc, digit, i) => acc + digit * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === control;
}

/**
 * Evolución del peso. weights: [{ date: 'AAAA-MM-DD', kg }] ordenados por fecha.
 * El peso cambia cada día por el agua y la comida: lo que cuenta es la media de la semana.
 */
export function weightTrend(weights, daysAgo) {
  if (!weights.length) return null;
  const mean = list => list.length ? round1(list.reduce((acc, w) => acc + w.kg, 0) / list.length) : null;
  const between = (from, to) => weights.filter(w => { const d = daysAgo(w.date); return d >= from && d < to; });
  const week = mean(between(0, 7));
  const before = mean(between(7, 14));
  const first = weights[0], last = weights[weights.length - 1];
  return {
    last: last.kg,
    total: round1(last.kg - first.kg),
    week,
    weekChange: week !== null && before !== null ? round1(week - before) : null
  };
}
