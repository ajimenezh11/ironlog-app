/**
 * build-seed.js
 * Genera db.seed.json con los datos de ejemplo, siempre con fechas recientes:
 *  - catálogo de ejercicios (scripts/datos/ejercicios.js), cuatro rutinas, el bloque de 4 semanas
 *    en el que están y seis semanas de entrenamientos;
 *  - catálogo de alimentos (scripts/datos/alimentos.json), diez días de comidas,
 *    dos meses de peso y un objetivo de nutrición.
 * La persona de los datos de ejemplo es inventada.
 * Uso: npm run reset-db (genera la semilla y la copia sobre db.json).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISES as exercises } from './datos/ejercicios.js';
import { calculateGoal, macrosFor } from '../js/logica/nutricion.js';
import { addDays, isoDay } from '../js/utilidades/fechas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Cada ejercicio de una rutina: [exId, series, reps mínimas, descanso (s), reps máximas]
const R = (id, name, day, items) => ({ id, name, day, notes: '', generated: false,
  items: items.map(([exId, sets, reps, rest, repsMax]) => ({ exId, sets, reps, repsMax: repsMax || reps, rest })) });

const routines = [
  R('pecho', 'Pecho y abdomen', 'Lunes', [['press-banca', 3, 8, 150, 10], ['press-inclinado-manc', 3, 8, 120, 12], ['press-pecho-maquina', 3, 10, 90, 12], ['contractor', 3, 12, 60, 15], ['crunch', 3, 15, 45, 20]]),
  R('pierna', 'Pierna completa', 'Martes', [['prensa', 4, 8, 150, 12], ['extension-cuad', 3, 10, 90, 15], ['curl-femoral', 3, 10, 90, 15], ['aductores', 3, 12, 60, 15], ['gemelos-maquina', 3, 12, 60, 15], ['crunch', 3, 15, 45, 20]]),
  R('espalda', 'Espalda y bíceps', 'Jueves', [['jalon', 3, 8, 120, 12], ['remo-maquina', 3, 8, 120, 12], ['remo-polea', 3, 10, 90, 12], ['curl-barra', 3, 8, 75, 12], ['curl-martillo', 3, 10, 60, 15]]),
  R('hombro', 'Hombro y tríceps', 'Viernes', [['press-hombro-maquina', 3, 8, 120, 12], ['elev-laterales', 3, 12, 60, 20], ['pajaros-maquina', 3, 12, 60, 20], ['ext-polea-cuerda', 3, 10, 60, 15], ['press-frances', 3, 8, 75, 12]])
];

// Bloque en marcha: hoy es la segunda semana
const programs = [{ id: 'bloque-1', name: 'Por músculos', goal: 'musculo', start: addDays(isoDay(), -8), routines: routines.map(r => r.id),
  why: 'Un grupo grande por día, con mucho trabajo en cada sesión y toda la semana para recuperar.', engine: 'propio' }];

// ---- Seis semanas de sesiones con progresión ----
const START = { 'press-banca': 70, 'press-inclinado-manc': 22, 'press-pecho-maquina': 50, contractor: 40, crunch: 0,
  prensa: 140, 'extension-cuad': 45, 'curl-femoral': 35, aductores: 50, 'gemelos-maquina': 60, jalon: 55,
  'remo-maquina': 50, 'remo-polea': 45, 'curl-barra': 25, 'curl-martillo': 12, 'press-hombro-maquina': 40,
  'elev-laterales': 8, 'pajaros-maquina': 25, 'ext-polea-cuerda': 22.5, 'press-frances': 20 };
let seed = 7;
const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const DAY = 86400000;
const today = new Date(); today.setHours(18, 30, 0, 0);
const kg = Object.assign({}, START);
const offsets = [0, 1, 3, 4];
const sessions = [];
let n = 1;
for (let w = 5; w >= 0; w--) {
  routines.forEach((r, i) => {
    const date = new Date(today.getTime() - (w * 7 + (6 - offsets[i])) * DAY);
    const entries = r.items.map(item => {
      const base = kg[item.exId] != null ? kg[item.exId] : 20;
      let all = true;
      const sets = [];
      for (let s = 0; s < item.sets; s++) {
        const miss = s === item.sets - 1 && rand() < 0.45 ? 1 + Math.floor(rand() * 2) : 0;
        if (miss) all = false;
        sets.push({ kg: base, reps: Math.max(1, item.reps - miss), done: true });
      }
      if (all && base > 0) kg[item.exId] = base + (base >= 40 ? 2.5 : 1);
      return { exId: item.exId, sets };
    });
    sessions.push({ id: String(n++), routineId: r.id, routineName: r.name, date: date.toISOString(),
      durationMin: 55 + Math.floor(rand() * 30), entries });
  });
}
sessions.sort((a, b) => a.date.localeCompare(b.date));

// ---- Nutrición ----
const foods = JSON.parse(fs.readFileSync(path.join(__dirname, 'datos', 'alimentos.json'), 'utf8'));
['copos-avena', 'pechuga-pollo', 'huevo-cocido', 'yogur-griego', 'platano', 'arroz-blanco-cocido'].forEach(id => {
  foods.find(f => f.id === id).favorite = true;
});

const person = { sex: 'hombre', age: 24, weight: 76, height: 178, activity: 'moderado', goal: 'musculo' };
const target = calculateGoal(person);
const nutritionGoal = Object.assign({}, person, {
  kcal: target.kcal, protein: target.protein, carbs: target.carbs, fat: target.fat, manual: false
});

// Menús que se van repitiendo: [comida, alimento, gramos]
const MENUS = [
  [['desayuno', 'avena-leche-platano', 400], ['desayuno', 'nueces', 20],
    ['comida', 'lentejas-estofadas', 400], ['comida', 'pechuga-pollo', 150], ['comida', 'pan-integral', 70], ['comida', 'naranja', 160],
    ['merienda', 'yogur-griego', 125], ['merienda', 'granola', 45], ['merienda', 'platano', 120],
    ['cena', 'tortilla-patatas', 220], ['cena', 'ensalada-mixta', 250], ['cena', 'pan-barra', 60], ['picoteo', 'almendras', 25]],
  [['desayuno', 'tostada-tomate', 216], ['desayuno', 'leche-semidesnatada', 250], ['desayuno', 'jamon-curado', 40],
    ['comida', 'pasta-cocida', 260], ['comida', 'picada-ternera', 120], ['comida', 'salsa-tomate', 80], ['comida', 'queso-parmesano', 15], ['comida', 'manzana', 180],
    ['merienda', 'batido-proteinas', 330], ['merienda', 'platano', 120], ['merienda', 'crema-cacahuete', 20],
    ['cena', 'salmon', 150], ['cena', 'patata-asada', 250], ['cena', 'brocoli', 150], ['cena', 'aceite-oliva', 10], ['picoteo', 'chocolate-negro', 20]],
  [['desayuno', 'huevo-frito', 92], ['desayuno', 'pan-integral', 70], ['desayuno', 'aguacate', 70], ['desayuno', 'zumo-naranja', 200],
    ['comida', 'arroz-pollo', 450], ['comida', 'ensalada-mixta', 200], ['comida', 'pan-barra', 50], ['comida', 'pera', 170],
    ['merienda', 'bocadillo-jamon', 185], ['merienda', 'leche-semidesnatada', 250],
    ['cena', 'merluza', 180], ['cena', 'pure-patata', 250], ['cena', 'pisto', 200], ['picoteo', 'pistachos', 30], ['picoteo', 'yogur-natural', 125]],
  [['desayuno', 'copos-avena', 60], ['desayuno', 'leche-semidesnatada', 250], ['desayuno', 'arandanos', 80], ['desayuno', 'miel', 15],
    ['comida', 'garbanzos-espinacas', 400], ['comida', 'filete-ternera', 150], ['comida', 'pan-barra', 60], ['comida', 'mandarina', 160],
    ['merienda', 'yogur-granola', 280], ['merienda', 'platano', 120],
    ['cena', 'tortilla-francesa', 165], ['cena', 'arroz-blanco-cocido', 220], ['cena', 'judias-verdes', 150], ['cena', 'aceite-oliva', 10], ['picoteo', 'cacahuetes', 30]]
];
const byFood = Object.fromEntries(foods.map(f => [f.id, f]));
const HOURS = { desayuno: 8, comida: 14, merienda: 18, cena: 21, picoteo: 22 };
const todayIso = isoDay();
const meals = [];
for (let back = 10; back >= 0; back--) {
  const date = addDays(todayIso, -back);
  MENUS[back % MENUS.length].forEach(([meal, foodId, grams], i) => {
    // Hoy solo están apuntados el desayuno y la comida, para que se vea un día a medias
    if (back === 0 && !['desayuno', 'comida'].includes(meal)) return;
    // Un día se quedó a medias de apuntar, como pasa en la vida real
    if (back === 6 && ['cena', 'picoteo'].includes(meal)) return;
    const amount = back === 0 ? grams : Math.round(grams * (0.92 + rand() * 0.16) / 5) * 5;
    const food = byFood[foodId];
    const [y, m, d] = date.split('-').map(Number);
    meals.push(Object.assign({ id: 'c' + (meals.length + 1), date, meal, foodId, name: food.name, grams: amount },
      macrosFor(food, amount), { createdAt: new Date(y, m - 1, d, HOURS[meal], i).toISOString() }));
  });
}

const weights = [];
for (let back = 56; back >= 0; back -= back % 7 === 0 ? 3 : 4) {
  const trend = 74.7 + (56 - back) / 56 * 1.4;
  weights.push({ id: 'p' + (weights.length + 1), date: addDays(todayIso, -back), kg: Math.round((trend + (rand() - 0.5) * 0.9) * 10) / 10 });
}

const seedData = { exercises, routines, programs, sessions, foods, meals, weights, nutritionGoal };
fs.writeFileSync(path.join(__dirname, '..', 'db.seed.json'), JSON.stringify(seedData, null, 2));
console.log('db.seed.json generado: ' + Object.entries(seedData).filter(([, v]) => Array.isArray(v)).map(([k, v]) => v.length + ' ' + k).join(', '));
