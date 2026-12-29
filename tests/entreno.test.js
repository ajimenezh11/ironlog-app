/**
 * Pruebas de lo que se usa al entrenar (sin dependencias): npm test
 *  - logica/progreso.js (peso de hoy), programa.js (bloque), agenda.js (qué toca), discos.js, sesion.js,
 *    contexto.js (cómo vas de fuerza)
 */
import assert from 'node:assert';
import { agenda } from '../js/logica/agenda.js';
import { strengthSummary, trainingContext } from '../js/logica/contexto.js';
import { loadBar, warmupSets } from '../js/logica/discos.js';
import { logic } from '../js/logica/progreso.js';
import { applyWeek, programOf, programWeek } from '../js/logica/programa.js';
import { buildDraft, nextSet, pairWithNext, progress, restAfter, tidyGroups, toSession, unpair } from '../js/logica/sesion.js';

let ok = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('Peso de hoy (doble progresión)');
const item = { exId: 'press-banca', sets: 3, reps: 8, repsMax: 12, rest: 120 };
const done = (reps, extra = {}) => [{ date: '2026-12-01T10:00:00Z', entries: [{ exId: 'press-banca', sets: reps.map(r => ({ kg: 60, reps: r, done: true, ...extra })) }] }];
const today = (sessions, it = item, unit) => { const s = logic.suggestion(sessions, it, 2.5, unit); return [s.kg, s.reps, s.up]; };
test('sin historial, eliges tú el peso', () => assert.deepStrictEqual(today([]), [null, 8, false]));
test('dentro del rango: mismo peso y una repetición más', () => assert.deepStrictEqual(today(done([9, 9, 8])), [60, 9, false]));
test('todas las series en el máximo: sube peso y vuelve al mínimo', () => assert.deepStrictEqual(today(done([12, 12, 12])), [62.5, 8, true]));
test('si además te sobraban 3 o más, sube el doble', () => assert.deepStrictEqual(today(done([12, 12, 12], { rir: 3 })), [65, 8, true]));
test('si cambia el rango, el peso sale del 1RM estimado', () => {
  const [kg, reps] = today(done([8, 8, 8]), { ...item, reps: 15, repsMax: 20 });
  assert.ok(kg < 60 && kg >= 45, String(kg));
  assert.strictEqual(reps, 15);
});
test('en segundos se progresa de 5 en 5', () => {
  const hold = { ...item, reps: 30, repsMax: 45 };
  assert.deepStrictEqual(today(done([30, 30, 30].map(Number)).map(s => ({ ...s, entries: [{ exId: 'press-banca', sets: s.entries[0].sets.map(x => ({ ...x, kg: 0 })) }] })), hold, 'seg'), [0, 35, false]);
});
test('con ayuda se progresa quitando kilos, y no hay récord por poner más', () => {
  const help = (kg, reps) => [{ date: '2026-12-01T10:00:00Z', entries: [{ exId: 'dominadas-asistidas', sets: reps.map(r => ({ kg, reps: r, done: true })) }] }];
  const machine = { ...item, exId: 'dominadas-asistidas' };
  assert.deepStrictEqual(today(help(30, [12, 12, 12]), machine), [27.5, 8, true]);
  assert.deepStrictEqual(today(help(1, [12, 12, 12]), machine), [0, 8, true], 'nunca baja de cero');
  assert.deepStrictEqual(logic.newRecords(help(30, [8]), help(50, [8])[0], id => id), []);
  assert.strictEqual(logic.personalRecords(help(30, [8]), 'dominadas-asistidas').best1RM, 0);
});
test('los récords se escriben con coma', () => {
  assert.deepStrictEqual(logic.newRecords(done([8]), { entries: [{ exId: 'press-banca', sets: [{ kg: 62.5, reps: 8, done: true }] }] }, () => 'Press banca'), ['Press banca: 62,5 kg (récord de peso)']);
});
test('una serie en segundos admite más de 100', () => {
  assert.strictEqual(logic.validateSet(0, 120, 'seg'), null);
  assert.match(logic.validateSet(0, 120), /entre 1 y 100/);
});

console.log('Bloque de 4 semanas');
const program = { id: 'b', start: '2026-12-14', routines: ['a', 7] };
test('sabe en qué semana está y cuándo ha terminado', () => {
  const at = day => { const w = programWeek(program, day); return [w.week, w.finished]; };
  assert.deepStrictEqual([at('2026-12-14'), at('2026-12-20'), at('2026-12-21'), at('2027-01-10'), at('2027-01-11')], [[1, false], [1, false], [2, false], [4, false], [4, true]]);
});
test('encuentra el bloque de una rutina mientras dura', () => {
  assert.strictEqual(programOf([program], '7', '2026-12-28'), program);
  assert.strictEqual(programOf([program], '7', '2027-02-01'), null);
  assert.strictEqual(programOf([program], 'otra', '2026-12-28'), null);
});
test('semana 3: una serie más en el primero; semana 4: la mitad', () => {
  const list = [{ sets: 4 }, { sets: 3 }];
  assert.deepStrictEqual([applyWeek(list, 1), applyWeek(list, 3), applyWeek(list, 4)].map(l => l.map(i => i.sets)), [[4, 3], [5, 3], [2, 2]]);
});

console.log('Qué toca');
const dayRoutine = (id, day) => ({ id, name: 'Rutina ' + id, day, items: [{ exId: 'x', sets: 3 }] });
const week3 = [dayRoutine('a', 'Lunes'), dayRoutine('b', 'Miércoles'), dayRoutine('c', 'Viernes')];
const trained = (date, routineId) => ({ date: date + 'T18:00:00', routineId, entries: [] });
const plan = (sessions, day, routines = week3, programs = []) => agenda({ routines, programs, sessions }, day);
test('hoy toca la del día y, si ya está hecha, la siguiente', () => {
  const monday = plan([], '2026-12-28'), after = plan([trained('2026-12-28', 'a')], '2026-12-28');
  assert.deepStrictEqual([monday.next.routine.id, monday.next.days, monday.done, monday.total], ['a', 0, 0, 3]);
  assert.deepStrictEqual([after.next.routine.id, after.next.days, after.done, after.today.routineId], ['b', 2, 1, 'a']);
});
test('en un día de descanso dice cuántos faltan, también de una semana a otra', () => {
  assert.deepStrictEqual([plan([], '2026-12-29').next.days, plan([], '2027-01-02').next.routine.id, plan([], '2027-01-02').next.days], [1, 'a', 2]);
});
test('sin días fijos va la que sigue a la última', () => {
  const free = week3.map(r => ({ ...r, day: '' }));
  assert.strictEqual(plan([trained('2026-12-27', 'c')], '2026-12-28', free).next.routine.id, 'a');
  assert.strictEqual(plan([trained('2026-12-27', 'a')], '2026-12-28', free).next.routine.id, 'b');
  assert.strictEqual(plan([trained('2026-12-28', 'a')], '2026-12-28', free).next.days, 1, 'si ya se ha entrenado hoy, lo siguiente no es hoy');
});
test('con un bloque en marcha solo cuentan sus rutinas', () => {
  const p = { id: 'p', start: '2026-12-21', routines: ['b'] };
  const a = plan([], '2026-12-28', week3, [p]);
  assert.deepStrictEqual([a.next.routine.id, a.week.week, a.total], ['b', 2, 1]);
});
test('sin rutinas no hay nada que hacer', () => assert.strictEqual(plan([], '2026-12-28', []).next, null));

console.log('Fuerza');
test('dice qué sube, qué no y de cuánto a cuánto', () => {
  const at = n => new Date(Date.UTC(2026, 11, 28) - n * 86400000).toISOString();
  const day = (n, a, b) => ({ date: at(n), entries: [['sube', a], ['parado', b], ['nuevo', 20]].filter(([id]) => id !== 'nuevo' || n < 4).map(([exId, kg]) => ({ exId, sets: [{ kg, reps: 10, done: true }] })) });
  const sessions = [30, 25, 20, 15, 10, 5, 1].map((n, i) => day(n, 60 + i * 2.5, 40));
  const exercises = ['sube', 'parado', 'nuevo'].map(id => ({ id, name: id, muscle: 'pecho', kind: 'compuesto' }));
  const { measured, up, stalled, best } = strengthSummary(trainingContext(sessions, exercises, Date.UTC(2026, 11, 28, 12)).known);
  assert.deepStrictEqual([measured.length, up.map(k => k.id), stalled.map(k => k.id), best.id], [2, ['sube'], ['parado'], 'sube']);
  assert.ok(best.from === 90 && best.to === 100, best.from + ' → ' + best.to);
});

console.log('Discos y calentamiento');
test('discos de cada lado', () => {
  assert.deepStrictEqual(loadBar(82.5), { side: [25, 5, 1.25], bar: 20, missing: 0 });
  assert.deepStrictEqual(loadBar(20), { side: [], bar: 20, missing: 0 });
  assert.strictEqual(loadBar(61).missing, 1);
  assert.strictEqual(loadBar(15), null);
});
test('calentamiento: empieza con la barra y nunca llega al peso de trabajo', () => {
  assert.deepStrictEqual(warmupSets(100, 20), [{ kg: 20, reps: 10 }, { kg: 50, reps: 6 }, { kg: 70, reps: 4 }, { kg: 85, reps: 2 }]);
  assert.deepStrictEqual(warmupSets(145), [{ kg: 75, reps: 8 }, { kg: 110, reps: 4 }]);
  assert.deepStrictEqual(warmupSets(10), []);
});

console.log('Sesión en curso');
const routine = { id: 'r', name: 'Torso', items: [{ exId: 1, sets: 2, reps: 6, repsMax: 8, rest: 150 }, { exId: 2, sets: 2, reps: 12, rest: 75, group: 'A' }, { exId: 3, sets: 2, reps: 12, rest: 60, group: 'A' }] };
const draft = () => buildDraft(routine, { sessions: [], increment: 2.5, unitOf: () => 'reps' });
test('las superseries se alternan y solo se descansa al acabar la ronda', () => {
  const { entries } = draft();
  const order = [];
  let from = 0;
  for (let next = nextSet(entries, from); next; next = nextSet(entries, from)) {
    entries[next.e].sets[next.s].done = true;
    order.push(entries[next.e].exId + ':' + restAfter(entries, next.e, next.s));
    from = next.e;
  }
  assert.deepStrictEqual(order, ['1:150', '1:150', '2:0', '3:75', '2:0', '3:0']);
  assert.deepStrictEqual(progress(entries), { done: 6, total: 6 });
});
test('si saltas a otro ejercicio, sigue por ahí y vuelve a lo pendiente', () => {
  const { entries } = draft();
  entries[1].sets.concat(entries[2].sets).forEach(s => { s.done = true; });
  assert.deepStrictEqual(nextSet(entries, 1), { e: 0, s: 0 });
});
test('la primera vez, sin peso si es con el cuerpo, con la barra si lleva barra y por elegir en lo demás', () => {
  const first = { 1: 0, 2: 20, 3: '' };
  const { entries } = buildDraft(routine, { sessions: [], increment: 2.5, unitOf: () => 'reps', startKg: id => first[id] });
  assert.deepStrictEqual(entries.map(e => e.sets[0].kg), [0, 20, '']);
  assert.match(entries[0].suggestion.reason, /te queden 2 o 3/);
  assert.match(entries[1].suggestion.reason, /elige un peso/);
});
test('el bloque cambia las series de la sesión', () => {
  const d = buildDraft(routine, { sessions: [], increment: 2.5, unitOf: () => 'reps', program: { id: 'b', week: 4, rir: 4 } });
  assert.deepStrictEqual(d.entries.map(e => e.sets.length), [1, 1, 1]);
});
test('solo se guardan las series hechas, con su RIR y la nota', () => {
  const d = draft();
  Object.assign(d.entries[0].sets[0], { kg: '80', reps: 8, done: true, rir: 2 });
  d.entries[0].note = 'Banco en el 3';
  assert.deepStrictEqual(toSession(d, 40).entries, [{ exId: 1, note: 'Banco en el 3', sets: [{ kg: 80, reps: 8, done: true, rir: 2 }] }]);
});

console.log('Editar superseries');
const list4 = () => ['a', 'b', 'c', 'd'].map((exId, i) => ({ exId, sets: i + 2 }));
const letters = items => items.map(i => i.group || '-').join('');
test('unir dos ejercicios les pone la misma letra y las mismas series', () => {
  const items = list4();
  pairWithNext(items, 0); pairWithNext(items, 2);
  assert.deepStrictEqual([letters(items), items.map(i => i.sets)], ['AABB', [3, 3, 5, 5]]);
  unpair(items, 1);
  assert.strictEqual(letters(items), '--AA');
});
test('si se separan al cambiar el orden, dejan de ser superserie', () => {
  const items = list4();
  pairWithNext(items, 0);
  items.splice(2, 0, items.shift());
  tidyGroups(items);
  assert.strictEqual(letters(items), '----');
});

console.log('\n' + ok + ' pruebas correctas');
