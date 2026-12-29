/**
 * tests/api-local.test.js
 * js/servicios/api-local.js contesta dentro del navegador a las peticiones de la app. Aquí se le hacen
 * 39 peticiones y se compara el estado, los datos y la cabecera X-Total-Count con lo que contestó a las
 * mismas un json-server 0.17.4 de verdad (tests/datos/api.json).
 * Uso: npm test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.location = { port: '3000', origin: 'http://localhost:3000' }; // environment.js mira el puerto
const { createApi } = await import('../js/servicios/api-local.js');
const { moveDates } = await import('../js/servicios/datos-partida.js');

const read = file => JSON.parse(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
const { seed, calls } = read('tests/datos/api.json');

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (err) { failed++; console.error('  ✗ ' + name + '\n    ' + err.message.slice(0, 600)); }
}

console.log('Peticiones de datos');
const api = createApi(structuredClone(seed));
for (const { method, path, body, ...expected } of calls) {
  await test(method + ' ' + decodeURIComponent(path).slice(0, 90), async () => {
    const res = await api('https://x' + path, { method, body: body && JSON.stringify(body) });
    const text = await res.text();
    assert.deepEqual({ status: res.status, total: res.headers.get('X-Total-Count'), data: res.status < 400 ? JSON.parse(text) : null }, expected);
  });
}

await test('Un registro sin id recibe uno al azar', async () => {
  const lists = createApi({ foods: [] });
  const ids = new Set();
  for (let i = 0; i < 500; i++) ids.add((await (await lists('https://x/foods', { method: 'POST', body: '{}' })).json()).id);
  assert.equal(ids.size, 500);
  ids.forEach(id => assert.match(id, /^[a-z0-9]{12}$/)); // el mismo formato que admiten las direcciones de app.js
});

await test('Avisa de cada cambio para poder guardarlo', async () => {
  const changes = [];
  const lists = createApi({ meals: [], nutritionGoal: {} }, (...c) => { changes.push(c.slice(0, 3)); });
  await lists('https://x/meals', { method: 'POST', body: '{"id":"a","name":"Pan"}' });
  await lists('https://x/meals/a', { method: 'DELETE' });
  await lists('https://x/nutritionGoal', { method: 'PUT', body: '{"kcal":2000}' });
  await lists('https://x/meals');
  assert.deepEqual(changes, [['meals', 'a', { id: 'a', name: 'Pan' }], ['meals', 'a', null], ['nutritionGoal', null, { kcal: 2000 }]]);
});

await test('Si no se puede guardar, responde 503 y no cambia nada', async () => {
  const db = { meals: [{ id: 'a', grams: 1 }] };
  const lists = createApi(db, () => { throw new Error('sin conexión'); });
  const log = console.error;
  console.error = () => {};
  for (const [method, path] of [['POST', '/meals'], ['PATCH', '/meals/a'], ['DELETE', '/meals/a']]) {
    assert.equal((await lists('https://x' + path, { method, body: '{"grams":2}' })).status, 503);
  }
  console.error = log;
  assert.deepEqual(db.meals, [{ id: 'a', grams: 1 }]);
});

await test('Los datos de ejemplo se mueven para terminar hoy', () => {
  const full = read('db.seed.json');
  const db = moveDates(structuredClone(full), '2027-03-01');
  const last = list => list.map(x => x.date).sort().pop();
  assert.equal(last(db.meals), '2027-03-01');
  assert.equal(new Set(db.meals.map(m => m.date)).size, new Set(full.meals.map(m => m.date)).size);
  assert.equal(db.sessions[0].date.slice(10), full.sessions[0].date.slice(10), 'la hora no cambia');
  assert.ok(db.meals.every(m => m.createdAt.length === 24 && !Number.isNaN(Date.parse(m.createdAt))));
});

console.log('\n' + passed + ' pruebas correctas' + (failed ? ', ' + failed + ' con fallos' : ''));
process.exit(failed ? 1 : 0);
