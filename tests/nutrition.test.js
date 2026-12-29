/**
 * Pruebas unitarias de la parte de nutrición (sin dependencias): npm test
 *  - logica/nutricion.js: objetivo diario, macros, sumas, código de barras y peso.
 *  - utilidades/fechas.js: días en hora local.
 *  - servicios/openfoodfacts.js: traducción de una respuesta real de la API.
 *  - servicios/http.js: texto de búsqueda convertido en expresión regular.
 *  - db.seed.json: coherencia del catálogo de alimentos.
 */
import assert from 'node:assert';
import fs from 'node:fs';
import * as nut from '../js/logica/nutricion.js';
import { addDays, dayTitle, isDay, isoDay, weekOf } from '../js/utilidades/fechas.js';

// environment.js lee la dirección de la página: en Node se le da una de mentira antes de importarlo
globalThis.location = new URL('http://localhost:3000/');
const { normalizeProduct } = await import('../js/servicios/openfoodfacts.js');
const { http } = await import('../js/servicios/http.js');

const db = JSON.parse(fs.readFileSync(new URL('../db.seed.json', import.meta.url)));
const base = { sex: 'hombre', age: 24, weight: 76, height: 178, activity: 'moderado', goal: 'mantener' };
const goal = over => nut.calculateGoal(Object.assign({}, base, over));

let ok = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('\nObjetivo diario');
test('gasto en reposo con Mifflin-St Jeor (hombre y mujer)', () => {
  assert.strictEqual(nut.restingEnergy(base), 10 * 76 + 6.25 * 178 - 5 * 24 + 5);          // 1757,5
  assert.strictEqual(nut.restingEnergy(Object.assign({}, base, { sex: 'mujer' })), 1757.5 - 166);
});
test('mantener = gasto total; ganar músculo suma y perder grasa resta', () => {
  const keep = goal({});
  assert.strictEqual(keep.kcal, 2720);
  assert.strictEqual(keep.maintenance, 2720);
  assert.ok(goal({ goal: 'musculo' }).kcal > keep.kcal);
  assert.ok(goal({ goal: 'grasa' }).kcal < keep.kcal);
});
test('la diferencia nunca pasa del tope de cada objetivo', () => {
  ['musculo', 'fuerza', 'grasa', 'mantener'].forEach(g => {
    for (let weight = 45; weight <= 160; weight += 5) {
      const r = goal({ goal: g, weight, activity: 'alto' });
      assert.ok(Math.abs(r.kcal - r.maintenance) <= nut.GOAL_RULES[g].maxDiff + 10, g + ' ' + weight + ' kg: ' + (r.kcal - r.maintenance));
    }
  });
});
test('los gramos de macros suman las calorías del objetivo (±3 kcal)', () => {
  ['musculo', 'fuerza', 'grasa', 'mantener'].forEach(g => ['hombre', 'mujer'].forEach(sex => {
    for (let weight = 45; weight <= 140; weight += 5) {
      const r = goal({ goal: g, sex, weight });
      assert.ok(Math.abs(nut.kcalFromMacros(r) - r.kcal) <= 3, g + ' ' + sex + ' ' + weight + ': ' + nut.kcalFromMacros(r) + ' vs ' + r.kcal);
    }
  }));
});
test('proteína entre 1,6 y 2 g por kg y grasa entre el 20 y el 35 % de la energía', () => {
  ['musculo', 'fuerza', 'grasa', 'mantener'].forEach(g => {
    const r = goal({ goal: g });
    assert.ok(r.protein / 76 >= 1.55 && r.protein / 76 <= 2.05, g + ' proteína ' + r.protein / 76);
    assert.ok(r.fat * 9 / r.kcal >= 0.2 && r.fat * 9 / r.kcal <= 0.35, g + ' grasa ' + r.fat * 9 / r.kcal);
  });
});
test('seguridad: con IMC por debajo de 18,5 no se propone comer de menos', () => {
  const r = goal({ goal: 'grasa', weight: 55 });               // IMC 17,4
  assert.strictEqual(r.kcal, r.maintenance);
  assert.ok(r.notes.some(n => /profesional/.test(n)));
});
test('seguridad: nunca por debajo del gasto en reposo ni del mínimo', () => {
  ['hombre', 'mujer'].forEach(sex => {
    for (let weight = 40; weight <= 160; weight += 5) for (let age = 18; age <= 80; age += 10) {
      const r = goal({ sex, weight, age, height: 160, activity: 'sedentario', goal: 'grasa' });
      assert.ok(r.kcal >= Math.floor(r.resting / 10) * 10 && r.kcal >= nut.MIN_KCAL[sex], sex + ' ' + weight + ' kg ' + age + ' años: ' + r.kcal);
    }
  });
});
test('con IMC mayor de 30 la proteína se calcula sobre un peso de referencia', () => {
  const r = goal({ goal: 'grasa', weight: 130 });
  assert.strictEqual(r.protein, Math.round(30 * 1.78 * 1.78 * 2 / 5) * 5);
  assert.ok(r.notes.some(n => /referencia/.test(n)));
});
test('ritmo semanal: 500 kcal menos al día son unos −0,45 kg', () => {
  const r = goal({ goal: 'grasa', weight: 90, activity: 'alto' });
  assert.ok(r.weeklyKg <= -0.4 && r.weeklyKg >= -0.5, String(r.weeklyKg));
  assert.strictEqual(goal({}).weeklyKg, 0);
});

console.log('\nDiario');
const rice = { kcal: 130, protein: 2.7, carbs: 27.8, fat: 0.3 };
test('calorías y macros de una cantidad', () => {
  assert.deepStrictEqual(nut.macrosFor(rice, 180), { kcal: 234, protein: 4.9, carbs: 50, fat: 0.5 });
  assert.deepStrictEqual(nut.macrosFor(rice, 0), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
});
test('suma de apuntes y lista vacía', () => {
  assert.deepStrictEqual(nut.totals([]), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  assert.deepStrictEqual(nut.totals([nut.macrosFor(rice, 100), nut.macrosFor(rice, 200)]), { kcal: 390, protein: 8.1, carbs: 83.4, fat: 0.9 });
});
test('totales por día y media solo de los días apuntados', () => {
  const entries = [{ date: '2026-12-01', kcal: 2000, protein: 100, carbs: 200, fat: 80 }, { date: '2026-12-03', kcal: 1000, protein: 50, carbs: 100, fat: 40 }];
  const days = nut.totalsByDay(entries, ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepStrictEqual(days.map(d => d.kcal), [2000, 0, 1000]);
  assert.deepStrictEqual(nut.averageDay(days), { days: 2, kcal: 1500, protein: 75, carbs: 150, fat: 60 });
  assert.strictEqual(nut.averageDay([{ count: 0, kcal: 0, protein: 0, carbs: 0, fat: 0 }]), null);
});
test('progreso respecto al objetivo', () => {
  assert.deepStrictEqual(nut.progressOf(1500, 2000), { value: 1500, goal: 2000, left: 500, ratio: 0.75 });
  assert.strictEqual(nut.progressOf(100, 0).ratio, 0);
});
test('comida propuesta según la hora', () => {
  assert.deepStrictEqual([8, 14, 18, 22].map(nut.mealForHour), ['desayuno', 'comida', 'merienda', 'cena']);
});

console.log('\nCódigo de barras');
test('acepta códigos reales y rechaza los que no cuadran', () => {
  ['8480000205599', '8431876010947', '3017620422003', '7790080065145', '96385074'].forEach(c => assert.ok(nut.validBarcode(c), c));
  ['8480000205590', '123', '84800002055990000', 'abc', '', '8480000 05599'].forEach(c => assert.ok(!nut.validBarcode(c), c));
});

console.log('\nPeso');
test('media de la semana y cambio respecto a la anterior', () => {
  const ago = { a: 12, b: 9, c: 5, d: 1 };
  const r = nut.weightTrend([{ date: 'a', kg: 77 }, { date: 'b', kg: 76.6 }, { date: 'c', kg: 76.4 }, { date: 'd', kg: 76 }], d => ago[d]);
  assert.deepStrictEqual(r, { last: 76, total: -1, week: 76.2, weekChange: -0.6 });
  assert.strictEqual(nut.weightTrend([], () => 0), null);
});

console.log('\nFechas');
test('el día es el local, no el de UTC', () => {
  assert.strictEqual(isoDay(new Date(2026, 11, 28, 0, 30)), '2026-12-28');
  assert.strictEqual(isoDay(new Date(2026, 11, 28, 23, 59)), '2026-12-28');
});
test('sumar días cruza meses, años y el cambio de hora', () => {
  assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(addDays('2026-03-28', 2), '2026-03-30');   // cambio de hora el 29 de marzo
  assert.strictEqual(addDays('2026-10-24', 2), '2026-10-26');   // cambio de hora el 25 de octubre
});
test('semana de lunes a domingo, títulos y validación', () => {
  assert.deepStrictEqual(weekOf('2026-12-30'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepStrictEqual(['2026-12-28', '2026-12-27', '2026-12-29'].map(d => dayTitle(d, '2026-12-28')), ['Hoy', 'Ayer', 'Mañana']);
  assert.ok(isDay('2026-12-28') && !isDay('2026-02-30') && !isDay('28/12/2026') && !isDay('hoy'));
});

console.log('\nOpen Food Facts');
const sample = JSON.parse(fs.readFileSync(new URL('./datos/openfoodfacts-yogur.json', import.meta.url)));
test('traduce una respuesta real de la API al formato de la app', () => {
  const list = sample.hits.map(normalizeProduct);
  assert.deepStrictEqual(list[2], { name: 'Yogur natural al estilo griego', brand: 'MERCADONA', kcal: 103, protein: 3.9, carbs: 3.9, fat: 10.8, barcode: '8480000205599', source: 'openfoodfacts' });
  assert.strictEqual(list[0].brand, 'sancor, yogs');
});
test('descarta productos sin nombre o sin calorías', () => {
  assert.strictEqual(normalizeProduct({ code: '1', product_name: '', nutriments: { 'energy-kcal_100g': 10 } }), null);
  assert.strictEqual(normalizeProduct({ code: '1', product_name: 'Agua' }), null);
  assert.strictEqual(normalizeProduct(null), null);
});
test('si solo hay kilojulios, los pasa a kilocalorías', () => {
  assert.strictEqual(normalizeProduct({ code: '1', product_name: 'X', nutriments: { 'energy-kj_100g': 418.4 } }).kcal, 100);
});

console.log('\nBúsqueda por texto');
test('sin tildes, con signos especiales y con palabras en medio', () => {
  const finds = (typed, name) => new RegExp(http.likeValue(typed), 'i').test(name);
  assert.ok(finds('platano', 'Plátano') && finds('PLÁTANO', 'platano') && finds('pina', 'Piña'));
  assert.ok(finds('arroz pollo', 'Arroz con pollo') && !finds('pollo arroz', 'Arroz con pollo'));
  assert.ok(finds('(en crudo', 'Pasta (en crudo)') && finds('70-85 %', 'Chocolate negro 70-85 %'));
  assert.ok(!finds('.', 'Tomate') && !finds('a*', 'Kiwi'));
});

console.log('\nCatálogo de alimentos');
test('más de 200 alimentos sin ids ni nombres repetidos', () => {
  assert.ok(db.foods.length >= 200);
  assert.strictEqual(new Set(db.foods.map(f => f.id)).size, db.foods.length);
  assert.strictEqual(new Set(db.foods.map(f => f.name.toLowerCase())).size, db.foods.length);
});
test('valores posibles: macros ≤ 100 g por cada 100 g y ración mayor que cero', () => {
  db.foods.forEach(f => {
    assert.ok(f.protein + f.carbs + f.fat <= 100.5, f.name);
    assert.ok(f.kcal >= 0 && f.kcal <= 900 && f.serving > 0, f.name);
    assert.ok(f.ref, f.name + ' sin fuente');
  });
});
test('el diario de ejemplo apunta a alimentos que existen y sus calorías cuadran', () => {
  const byId = Object.fromEntries(db.foods.map(f => [f.id, f]));
  db.meals.forEach(m => {
    assert.ok(byId[m.foodId], m.foodId);
    assert.strictEqual(m.kcal, nut.macrosFor(byId[m.foodId], m.grams).kcal, m.name);
  });
});

console.log('\n' + ok + ' pruebas correctas');
