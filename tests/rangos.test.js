/**
 * Pruebas de los rangos (sin dependencias): npm test
 *  - dominio/marcas.js (que cada ejercicio tenga su marca) y logica/rangos.js (puntos, rangos y marca siguiente)
 */
import assert from 'node:assert';
import fs from 'node:fs';
import { ASSISTED, CUTS, STANDARDS, TIERS, WOMEN } from '../js/dominio/marcas.js';
import { exerciseRank, MAX_POINTS, musclePoints, nextMark, pointsFor, promotions, RANKED, ranking, rankOf } from '../js/logica/rangos.js';

let ok = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}
const { exercises } = JSON.parse(fs.readFileSync(new URL('../db.seed.json', import.meta.url)));
const byId = Object.fromEntries(exercises.map(e => [e.id, e]));
const HOMBRE = { sex: 'hombre', weight: 75 }, MUJER = { sex: 'mujer', weight: 62 };
/** Una sesión con los ejercicios { id: [[kg, reps]…] }. */
const session = (entries, day = 1) => ({ id: 's' + day, date: '2026-12-' + String(day).padStart(2, '0') + 'T10:00:00.000Z', entries: Object.entries(entries).map(([exId, sets]) => ({ exId, sets: sets.map(([kg, reps]) => ({ kg, reps, done: true })) })) });
const rankFor = (id, sets, body = HOMBRE) => exerciseRank(byId[id], [session({ [id]: sets })], body);

console.log('Marcas de referencia');
test('todas son de un ejercicio del catálogo, de un músculo con rango y con una sola medida', () => {
  Object.entries(STANDARDS).forEach(([id, standard]) => {
    assert.ok(byId[id], 'no existe ' + id);
    assert.ok(RANKED.includes(byId[id].muscle), id);
    assert.strictEqual(['load', 'body', 'reps', 'secs'].filter(k => standard[k] > 0).length, 1, id);
    assert.strictEqual(byId[id].unit === 'seg', !!standard.secs, id + ' se mide en segundos');
  });
  ASSISTED.forEach(id => assert.ok(STANDARDS[id].body, id));
});
test('los que no dan rango son los que se ha decidido', () => {
  assert.deepStrictEqual(exercises.map(e => e.id).filter(id => !STANDARDS[id]).sort(),
    ['curl-toalla', 'dead-bug', 'elev-y-suelo', 'escaladores', 'pallof', 'sentadilla-cajon', 'superman']);
});
test('los ocho músculos tienen al menos cinco ejercicios con marca', () => {
  RANKED.forEach(m => assert.ok(Object.keys(STANDARDS).filter(id => byId[id].muscle === m).length >= 5, m));
  assert.strictEqual(RANKED.length, 8);
  assert.ok(Object.values(WOMEN).every(k => k > 0.5 && k < 1));
});

console.log('De la marca a los puntos');
test('cada corte es un rango: 100 puntos', () => {
  assert.strictEqual(CUTS.length, TIERS.length + 1);
  CUTS.forEach((cut, i) => assert.strictEqual(pointsFor(cut), i * 100));
  assert.strictEqual(pointsFor(50), MAX_POINTS);
  [0, -1, NaN, undefined].forEach(x => assert.strictEqual(pointsFor(x), 0));
});
test('más marca nunca da menos puntos', () => {
  for (let r = 0, last = 0; r < 2.6; r += 0.003) { const p = pointsFor(r); assert.ok(p >= last && Number.isInteger(p)); last = p; }
});
test('los puntos se convierten en rango y división', () => {
  const look = p => { const { label, next, left } = rankOf(p); return [label, next, left]; };
  assert.deepStrictEqual(look(0), ['Hierro I', 'Hierro II', 34]);
  assert.deepStrictEqual(look(33), ['Hierro I', 'Hierro II', 1]);
  assert.deepStrictEqual(look(34), ['Hierro II', 'Hierro III', 33]);
  assert.deepStrictEqual(look(299), ['Plata III', 'Oro I', 1]);
  assert.deepStrictEqual(look(300), ['Oro I', 'Oro II', 34]);
  assert.deepStrictEqual(look(599), ['Diamante III', 'Iridio', 1]);
  assert.deepStrictEqual(look(600).slice(0, 2), ['Iridio', '']);
  for (let p = 0; p <= MAX_POINTS; p++) { const { progress, left } = rankOf(p); assert.ok(progress >= 0 && progress <= 1 && left >= 0, 'con ' + p); }
});

console.log('Rango de un ejercicio');
test('la referencia es Oro I para los dos sexos', () => {
  assert.strictEqual(rankFor('press-banca', [[75, 1]]).label, 'Oro I');
  assert.strictEqual(rankFor('press-banca', [[40.3, 1]], MUJER).label, 'Oro I');
  assert.strictEqual(rankFor('plancha', [[0, 110]]).label, 'Oro I');
});
test('cuenta la mejor serie de todas, no la última', () => {
  const best = exerciseRank(byId['press-banca'], [session({ 'press-banca': [[80, 5], [60, 8]] }), session({ 'press-banca': [[40, 10]] }, 9)], HOMBRE).best;
  assert.deepStrictEqual([best.kg, best.reps, best.date.slice(0, 10)], [80, 5, '2026-12-01']);
});
test('una serie sin marcar como hecha no cuenta', () => {
  const s = session({ 'press-banca': [[60, 8], [200, 8]] });
  s.entries[0].sets[1].done = false;
  assert.strictEqual(exerciseRank(byId['press-banca'], [s], HOMBRE).best.kg, 60);
});
test('con la misma marca, pesar más baja el rango; pero no en proporción al peso', () => {
  const light = rankFor('sentadilla-barra', [[100, 5]], { sex: 'hombre', weight: 65 }), heavy = rankFor('sentadilla-barra', [[100, 5]], { sex: 'hombre', weight: 95 });
  assert.ok(light.points > heavy.points);
  const same = rankFor('sentadilla-barra', [[100 * 95 / 65, 5]], { sex: 'hombre', weight: 95 }); // los mismos kilos por kilo de peso
  assert.ok(same.points > light.points);
});
test('más de 15 repeticiones con peso cuentan como 15', () => {
  assert.strictEqual(rankFor('curl-barra', [[20, 40]]).points, rankFor('curl-barra', [[20, 15]]).points);
});
test('en dominadas y fondos cuenta también tu cuerpo, y los kilos de ayuda restan', () => {
  assert.ok(rankFor('dominadas', [[10, 5]]).points > rankFor('dominadas', [[0, 5]]).points);
  const help = kg => rankFor('dominadas-asistidas', [[kg, 8]]).points;
  assert.ok(help(10) > help(30) && help(30) > help(50));
  assert.strictEqual(rankFor('dominadas-asistidas', [[90, 8]]), null, 'con más ayuda que peso no hay marca');
});
test('un ejercicio sin referencia o creado por ti no da rango', () => {
  assert.strictEqual(rankFor('superman', [[0, 20]]), null);
  assert.strictEqual(exerciseRank({ id: 'mio', name: 'Mío', muscle: 'pecho' }, [session({ mio: [[60, 8]] })], HOMBRE), null);
});
test('la marca siguiente sube de división y es la más baja con la que se sube, en todos los ejercicios', () => {
  let checked = 0;
  for (const id of Object.keys(STANDARDS)) for (const body of [HOMBRE, MUJER, { sex: 'hombre', weight: 101 }, { sex: 'mujer', weight: 50.5 }]) {
    for (const [kg, reps] of STANDARDS[id].reps || STANDARDS[id].secs ? [[0, 5], [0, 30], [10, 12]] : [[5, 12], [22.5, 8], [60, 5], [0, 6]]) {
      const now = rankFor(id, [[kg, reps]], body), next = now && nextMark(now, byId[id], body, 2.5);
      if (!next) continue;
      const after = rankFor(id, [[next.kg, next.reps]], body);
      assert.ok(after.level > now.level, `${id} (${kg} × ${reps}) → ${next.kg} × ${next.reps}: sigue en ${after.label}`);
      assert.ok(next.kg >= 0 && Number.isInteger(next.reps) && next.reps > 0, id);
      const help = ASSISTED.includes(id) ? -1 : 1, less = next.kg !== kg ? [next.kg - 2.5 * help, next.reps] : [next.kg, next.reps - 1];
      if (less[0] >= 0 && less[1] > 0) { const almost = rankFor(id, [less], body); assert.ok(!almost || almost.level <= now.level, `${id}: con ${less.join(' × ')} ya subía`); }
      checked++;
    }
  }
  assert.ok(checked > 800, 'solo se han comprobado ' + checked);
  assert.strictEqual(nextMark(rankFor('press-banca', [[220, 5]]), byId['press-banca'], HOMBRE), null);
});

console.log('Músculos y global');
test('un músculo es la media de los dos mejores; con uno solo, el 85 %', () => {
  assert.strictEqual(musclePoints([300]), 255);
  assert.strictEqual(musclePoints([200, 400, 300]), 350);
  assert.strictEqual(musclePoints([400, 10]), 340, 'uno flojo no resta');
  assert.strictEqual(musclePoints([]), 0);
});
const strong = session({ 'press-banca': [[80, 5]], 'jalon': [[70, 8]], 'sentadilla-barra': [[110, 5]] });
test('el global es la media de los ocho: los que faltan cuentan cero', () => {
  const all = ranking([strong], exercises, HOMBRE);
  assert.strictEqual(all.measured.length, 3);
  assert.deepStrictEqual([...all.measured, ...all.missing].sort(), [...RANKED].sort());
  assert.strictEqual(all.global.points, Math.floor(all.measured.reduce((s, m) => s + all.muscles[m].points, 0) / 8));
  assert.strictEqual(all.muscles.gemelos, null);
  assert.strictEqual(ranking([], exercises, HOMBRE).global.points, 0);
});
test('descansar, tener un mal día o probar algo nuevo no baja ningún rango', () => {
  const before = ranking([strong], exercises, HOMBRE);
  const after = ranking([strong, session({ 'press-banca': [[40, 5]], 'cruce-poleas': [[5, 10]], 'curl-barra': [[20, 10]] }, 20)], exercises, HOMBRE);
  assert.ok(after.global.points >= before.global.points);
  before.measured.forEach(m => assert.ok(after.muscles[m].points >= before.muscles[m].points, m));
});
test('dice qué ha subido con una sesión, y nada si no ha subido nada', () => {
  const before = ranking([strong], exercises, HOMBRE);
  const up = promotions(before, ranking([strong, session({ 'press-banca': [[95, 5]], 'curl-barra': [[30, 10]] }, 20)], exercises, HOMBRE));
  assert.deepStrictEqual(up.map(u => u.key).sort(), ['biceps', 'global', 'pecho']);
  assert.strictEqual(up.find(u => u.key === 'biceps').from, null);
  assert.ok(up.every(u => !u.from || u.to.level > u.from.level));
  assert.deepStrictEqual(promotions(before, ranking([strong, session({ 'press-banca': [[60, 5]] }, 20)], exercises, HOMBRE)), []);
});

console.log('\n' + ok + ' pruebas correctas');
