/**
 * Pruebas del generador por reglas y de la revisión del plan (sin dependencias): npm test
 *  - logica/generador.js, logica/revision.js y logica/contexto.js
 */
import assert from 'node:assert';
import fs from 'node:fs';
import { WEEK_DAYS } from '../js/dominio/catalogo.js';
import * as gen from '../js/logica/generador.js';
import { recovery, trainingContext } from '../js/logica/contexto.js';
import { review } from '../js/logica/revision.js';

const db = JSON.parse(fs.readFileSync(new URL('../db.seed.json', import.meta.url)));
const E = db.exercises;
const byId = Object.fromEntries(E.map(e => [e.id, e]));
const WEEK = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const base = { weight: 75, height: 178, days: ['Lunes', 'Miércoles', 'Viernes'], goal: 'musculo', level: 'intermedio', place: 'gimnasio', minutes: 60 };
const make = (over, seed = 1, context) => gen.generate({ ...base, ...over }, E, seed, context);
const four = { days: ['Lunes', 'Martes', 'Jueves', 'Viernes'] };
const items = plan => plan.routines.flatMap(r => r.items.map(i => ({ ...i, ex: byId[i.exId] })));
const names = plan => plan.routines.map(r => r.name);

let ok = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('Generador');
test('reparto automático: 2 días cuerpo completo, 4 torso y pierna, 6 empuje, tirón y pierna', () => {
  assert.strictEqual(make({ days: WEEK.slice(0, 2) }).split, 'Cuerpo completo');
  assert.strictEqual(make({ days: WEEK.slice(0, 4) }).split, 'Torso y pierna');
  assert.strictEqual(make({ days: WEEK }).split, 'Empuje, tirón y pierna');
  assert.strictEqual(make({ level: 'principiante' }).split, 'Cuerpo completo');
});
test('reparto a elegir: por músculos, con sesiones de nombre distinto', () => {
  assert.deepStrictEqual(names(make({ ...four, split: 'musculos' })), ['Pecho y abdominales', 'Pierna y gemelos', 'Espalda y bíceps', 'Hombro y tríceps'].map(n => n.replace('abdominales', 'abdomen')));
  assert.deepStrictEqual(names(make({ days: WEEK, split: 'ppl' })), ['Empuje A', 'Tirón A', 'Pierna A', 'Empuje B', 'Tirón B', 'Pierna B']);
});
test('reparto a mano: los días y los músculos que se piden', () => {
  const plan = make({ sessions: [{ day: 'Martes', muscles: ['pecho', 'triceps'] }, { day: 'Sábado', muscles: ['pierna'] }], days: ['Martes', 'Sábado'] });
  assert.deepStrictEqual(plan.routines.map(r => [r.day, r.name]), [['Martes', 'Pecho y tríceps'], ['Sábado', 'Pierna']]);
  plan.routines[1].items.forEach(i => assert.ok(['pierna', 'gemelos', 'abdominales'].includes(byId[i.exId].muscle), byId[i.exId].name));
});
test('6480 combinaciones: caben en el tiempo, sin repetir, con al menos 3 ejercicios y todos con su motivo', () => {
  let n = 0;
  for (const goal of ['musculo', 'fuerza', 'grasa', 'mantener']) for (const level of ['principiante', 'intermedio', 'avanzado'])
    for (const place of ['gimnasio', 'mancuernas', 'casa']) for (const split of ['auto', 'ppl', 'musculos']) for (const d of [2, 3, 4, 5, 6]) for (const minutes of [30, 45, 60, 90, 120, 180])
      for (const supersets of [false, true]) {
        const where = [goal, level, place, split, d + 'd', minutes + 'min', supersets].join('/');
        make({ goal, level, place, split, supersets, minutes, days: WEEK.slice(0, d) }, d * minutes).routines.forEach(r => {
          assert.ok(r.estMin <= minutes + 1, where + ' → ' + r.estMin + ' min');
          assert.ok(r.items.length >= 3, where + ' → ' + r.items.length + ' ejercicios');
          assert.strictEqual(new Set(r.items.map(i => i.exId)).size, r.items.length, where + ' repite');
          assert.ok(r.items.every(i => i.why && i.sets > 0 && i.repsMax >= i.reps), where);
        });
        n++;
      }
  assert.strictEqual(n, 6480);
});
test('la sesión empieza por un básico y deja el abdomen para el final', () => {
  make({ ...four, minutes: 90 }, 9).routines.forEach(r => {
    assert.strictEqual(byId[r.items[0].exId].kind, 'compuesto');
    const firstCore = r.items.findIndex(i => byId[i.exId].pattern === 'core');
    if (firstCore >= 0) assert.ok(r.items.slice(firstCore).every(i => byId[i.exId].pattern === 'core'));
  });
});
test('torso y pierna cubre los seis patrones básicos', () => {
  const patterns = new Set(items(make({ ...four, minutes: 90 })).map(i => i.ex.pattern));
  ['sentadilla', 'bisagra', 'empuje-horizontal', 'empuje-vertical', 'tiron-horizontal', 'tiron-vertical'].forEach(p => assert.ok(patterns.has(p), 'falta ' + p));
});
test('material: en casa solo peso corporal y nada que necesite barra de dominadas', () => {
  items(make({ place: 'casa', minutes: 90, level: 'avanzado' })).forEach(i => assert.ok(i.ex.equipment === 'Peso corporal' && !i.ex.needs, i.ex.name));
  items(make({ place: 'mancuernas' })).forEach(i => assert.ok(['Mancuernas', 'Peso corporal'].includes(i.ex.equipment), i.ex.name));
});
test('zonas a cuidar, ejercicios vetados y material que no se quiere', () => {
  const plan = make({ ...four, minutes: 90, avoid: ['rodilla', 'lumbar'], exclude: ['press-banca', 'jalon'], noEquipment: ['Barra'] });
  items(plan).forEach(i => {
    assert.ok(!i.ex.stress.includes('rodilla') && !i.ex.stress.includes('lumbar'), i.ex.name);
    assert.ok(!['press-banca', 'jalon'].includes(i.exId) && i.ex.equipment !== 'Barra', i.ex.name);
  });
});
test('lo que se pide expresamente aparece en el plan', () => {
  const plan = make({ ...four, include: ['peso-muerto', 'face-pull', 'aductores'] });
  ['peso-muerto', 'face-pull', 'aductores'].forEach(id => assert.ok(items(plan).some(i => i.exId === id && i.why === 'Lo has pedido tú.'), id));
});
test('preferencia por máquinas: más de la mitad son máquinas o poleas', () => {
  const list = items(make({ ...four, minutes: 90, prefer: 'maquinas' })).filter(i => i.ex.pattern !== 'core');
  assert.ok(list.filter(i => ['Máquina', 'Polea'].includes(i.ex.equipment)).length > list.length * 0.8);
});
test('principiante: sin ejercicios de dificultad 3', () => {
  items(make({ level: 'principiante', minutes: 90 })).forEach(i => assert.ok(i.ex.difficulty <= 2, i.ex.name));
});
test('varias prioridades suben sus series y «menos» las baja', () => {
  const normal = make({ ...four, minutes: 90 }, 5).volume;
  const plan = make({ ...four, minutes: 90, priorities: ['pecho', 'hombro'], less: ['pierna'] }, 5).volume;
  assert.ok(plan.pecho.sets > normal.pecho.sets && plan.hombro.sets >= normal.hombro.sets, 'suben');
  assert.ok(plan.pierna.sets < normal.pierna.sets * 0.7, 'baja');
});
test('lo que se quiere mejorar abre alguna sesión y suma más series, sin que desaparezca ningún otro músculo', () => {
  ['pecho', 'espalda', 'pierna', 'hombro', 'biceps', 'triceps', 'gemelos', 'abdominales'].forEach(m => [base.days, four.days].forEach(days => [60, 75].forEach(minutes => {
    const plain = make({ days, minutes }), plan = make({ days, minutes, priorities: [m] });
    const name = m + ', ' + days.length + ' días de ' + minutes + ' min';
    assert.ok(plan.volume[m].sets > plain.volume[m].sets, name);
    Object.keys(plain.volume).forEach(k => assert.ok(plan.volume[k].sets > 0 || !plain.volume[k].sets, name + ': ' + k));
    if (['pecho', 'espalda', 'pierna', 'hombro'].includes(m)) assert.ok(plan.routines.some(r => byId[r.items[0].exId].muscle === m), name + ': no abre');
    plan.routines.forEach(r => assert.ok(r.estMin <= minutes + 1, name));
  })));
});
test('con dos prioridades se turnan para abrir', () => {
  const first = make({ ...four, priorities: ['pecho', 'espalda'] }).routines.map(r => byId[r.items[0].exId].muscle);
  assert.ok(first.includes('pecho') && first.includes('espalda'), first.join());
});
test('al cuidar la rodilla, el día de pierna se hace con la cadera y sin versiones para empezar', () => {
  const plan = make({ ...four, avoid: ['rodilla'] });
  const legs = plan.routines.filter(r => /Pierna/.test(r.name));
  assert.ok(legs.length === 2 && legs.every(r => byId[r.items[0].exId].pattern === 'bisagra'));
  assert.ok(!items(plan).some(i => i.ex.starter || i.ex.stress.includes('rodilla')));
});
test('fuerza: 3 a 5 repeticiones y 3 minutos en el primer básico', () => {
  const it = make({ goal: 'fuerza' }).routines[0].items[0];
  assert.deepStrictEqual([it.reps, it.repsMax, it.rest], [3, 5, 180]);
});
test('las planchas van en segundos', () => {
  const hold = gen.prescription(byId.plancha, gen.normalizeProfile(base), false);
  assert.deepStrictEqual([byId.plancha.unit, hold.reps, hold.repsMax], ['seg', 30, 45]);
});
test('series fijas: «abdominales 3×20»', () => {
  const abs = items(make({ ...four, minutes: 90, fixed: { abdominales: { sets: 3, reps: 20 } } })).filter(i => i.ex.muscle === 'abdominales');
  assert.ok(abs.length && abs.every(i => i.sets === 3 && i.reps === 20 && i.repsMax === 20 && i.ex.unit === 'reps'));
});
test('superseries: de dos en dos, seguidas, con las mismas series y en menos tiempo', () => {
  const plain = make({ ...four, minutes: 60 }, 3), pairs = make({ ...four, minutes: 60, supersets: true }, 3);
  let groups = 0;
  pairs.routines.forEach(r => r.items.forEach((item, i) => {
    if (!item.group) return;
    const mates = r.items.filter(x => x.group === item.group);
    assert.strictEqual(mates.length, 2);
    assert.strictEqual(mates[0].sets, mates[1].sets);
    assert.ok(r.items[i - 1] === mates[0] || r.items[i + 1] === mates[1]);
    groups++;
  }));
  assert.ok(groups > 4);
  assert.ok(items(pairs).length > items(plain).length, 'caben más ejercicios');
});
test('cardio: al perder grasa se añade, sin pasar de la quinta parte de la sesión, y se puede quitar', () => {
  assert.strictEqual(make({ goal: 'grasa', minutes: 90 }).cardio, 15);
  assert.strictEqual(make({ goal: 'grasa', minutes: 45 }).cardio, 9);
  assert.strictEqual(make({ goal: 'grasa', cardio: 'no' }).cardio, 0);
});
test('cambiar un ejercicio: alternativas de la misma zona y sin repetir', () => {
  const r = make(four).routines[0];
  const list = gen.alternatives(r.items, 0, E, { ...base, ...four });
  assert.ok(list.length > 2);
  assert.strictEqual(list[0].pattern, byId[r.items[0].exId].pattern);
  assert.ok(list.every(e => !r.items.some(i => i.exId === e.id)));
});
test('al cambiar un ejercicio, primero sale lo más parecido', () => {
  const first = id => gen.alternatives([{ exId: id, sets: 3, reps: 8, repsMax: 12, rest: 90 }], 0, E, base)[0].name;
  assert.match(first('press-inclinado-manc'), /^Press inclinado/);
  assert.match(first('elev-laterales'), /^Elevaciones laterales/);
  assert.match(first('remo-polea'), /^Remo/);
  assert.match(first('curl-femoral'), /^Curl femoral/);
});
test('los días que se piden de un músculo se cumplen', () => {
  const daysOf = (plan, m) => plan.routines.filter(r => r.items.some(i => byId[i.exId].muscle === m)).length;
  for (const days of [3, 4, 5]) for (const minutes of [45, 60, 75]) for (const place of ['gimnasio', 'casa']) for (const [m, times] of [['abdominales', 7], ['pecho', 2], ['pierna', 1], ['biceps', 2]]) {
    const plan = gen.generate({ ...base, days: WEEK_DAYS.slice(0, days), minutes, place, freq: { [m]: times } }, E, 3);
    assert.strictEqual(daysOf(plan, m), Math.min(times, days), [days, minutes, place, m, times].join(' '));
  }
});
test('el descanso que se pide vale para todo el plan', () => {
  const plan = gen.generate({ ...base, ...four, rest: 60 }, E, 3);
  assert.ok(plan.routines.every(r => r.items.every(i => i.rest === 60)));
  assert.ok(gen.generate({ ...base, ...four, rest: 'corto' }, E, 3).routines[0].items[0].rest < gen.generate({ ...base, ...four }, E, 3).routines[0].items[0].rest);
});
test('toApiRoutine solo envía los campos del contrato', () => {
  const r = gen.toApiRoutine(make({ supersets: true }).routines[0]);
  assert.deepStrictEqual(Object.keys(r).sort(), ['day', 'generated', 'items', 'name', 'notes']);
  r.items.forEach(i => assert.ok(Object.keys(i).every(k => ['exId', 'sets', 'reps', 'repsMax', 'rest', 'group', 'why'].includes(k)), Object.keys(i).join()));
});
test('misma semilla, mismo plan; otra semilla, otra versión', () => {
  assert.strictEqual(JSON.stringify(make({}, 42)), JSON.stringify(make({}, 42)));
  assert.ok(new Set([1, 2, 3, 4, 5].map(s => JSON.stringify(make({}, s).routines.map(r => r.items.map(i => i.exId))))).size > 1);
});
test('perfiles no válidos: avisa con un texto claro', () => {
  assert.throws(() => make({ days: ['Lunes'] }), /entre 2 y 6/);
  assert.throws(() => make({ goal: 'x' }), /Objetivo/);
  assert.throws(() => make({ place: 'casa', noEquipment: ['Peso corporal'] }), /muy pocos ejercicios/);
});

test('músculos fuera del plan: ninguno de sus ejercicios, ni de rebote', () => {
  [['pierna', 'gemelos'], ['espalda'], ['pecho'], ['pierna', 'hombro', 'biceps', 'triceps', 'gemelos', 'abdominales']].forEach(skip => [2, 3, 4, 5, 6].forEach(n => {
    const plan = make({ days: WEEK.slice(0, n), skip }, n);
    assert.strictEqual(plan.routines.length, n);
    assert.ok(plan.routines.every(r => r.items.length >= 3), skip + ' ' + n);
    assert.ok(items(plan).every(i => !skip.includes(i.ex.muscle)), skip + ' ' + n);
    assert.strictEqual(plan.volume[skip[0]].status, 'fuera');
  }));
});
test('días por músculo: «pierna un día» y «pecho tres»', () => {
  const daysOf = (plan, m) => plan.routines.filter(r => r.items.some(i => byId[i.exId].muscle === m)).length;
  assert.strictEqual(daysOf(make({ ...four, freq: { pierna: 1 } }), 'pierna'), 1);
  assert.strictEqual(daysOf(make({ ...four, freq: { pecho: 3 } }), 'pecho'), 3);
});
test('«torso, pierna, torso, pierna» usa las sesiones de torso y pierna', () => {
  const sessions = four.days.map((day, i) => (i % 2 ? { day, group: 'pierna', muscles: ['pierna'] } : { day, group: 'torso', muscles: ['pecho', 'espalda', 'hombro', 'biceps', 'triceps'] }));
  assert.deepStrictEqual(names(make({ ...four, sessions })), ['Torso A', 'Pierna A', 'Torso B', 'Pierna B']);
});
test('en casa, las dominadas solo si hay barra', () => {
  const uses = plan => items(plan).some(i => i.ex.needs === 'Barra de dominadas');
  assert.ok(!uses(make({ place: 'casa' })));
  assert.ok(uses(make({ place: 'casa', have: ['Barra de dominadas'] })));
});

console.log('Historial y sesión de hoy');
const now = Math.max(...db.sessions.map(s => Date.parse(s.date))) + 12 * 3600000;
const context = trainingContext(db.sessions, E, now);
test('resume lo entrenado: ejercicios, última marca y tendencia', () => {
  assert.strictEqual(context.sessions, 24);
  const bench = context.known.find(k => k.id === 'press-banca');
  assert.deepStrictEqual([bench.times, bench.trend], [6, 'sube']);
  assert.ok(bench.lastKg >= 70 && bench.oneRM > bench.lastKg);
});
test('un ejercicio que lleva sesiones sin mejorar sale como estancado', () => {
  const flat = Array.from({ length: 6 }, (_, i) => ({ id: i, date: new Date(now - (20 - i * 3) * 86400000).toISOString(), entries: [{ exId: 'press-banca', sets: [{ kg: 80, reps: 8, done: true }] }] }));
  assert.strictEqual(trainingContext(flat, E, now).known[0].trend, 'estancado');
});
test('el plan aprovecha lo que ya haces y cuenta tu última marca', () => {
  const mine = plan => items(plan).filter(i => context.known.some(k => k.id === i.exId)).length;
  const with_ = make({ ...four, minutes: 90 }, 3, context), without = make({ ...four, minutes: 90 }, 3);
  assert.ok(mine(with_) > mine(without), mine(without) + ' → ' + mine(with_));
  assert.ok(items(with_).some(i => /última marca es/.test(i.why)));
});
test('recuperación: tras una sesión dura descansa y a los días está listo', () => {
  const legs = [{ id: 1, date: new Date(now - 6 * 3600000).toISOString(), entries: [{ exId: 'prensa', sets: Array(10).fill({ kg: 100, reps: 10, done: true }) }] }];
  assert.strictEqual(recovery(legs, E, now).pierna.state, 'descanso');
  assert.strictEqual(recovery(legs, E, now + 5 * 86400000).pierna.state, 'listo');
  assert.strictEqual(recovery(legs, E, now).pecho.state, 'listo');
});
test('sesión de hoy: elige músculos descansados y con pocas series, y cabe en el tiempo', () => {
  const rest = recovery([{ id: 1, date: new Date(now - 8 * 3600000).toISOString(), entries: [{ exId: 'press-banca', sets: Array(12).fill({ kg: 60, reps: 8, done: true }) }] }], E, now);
  const plan = gen.generateToday({ ...base, minutes: 60 }, E, 4, { recovery: rest, weekSets: { pecho: 12 } });
  assert.strictEqual(plan.routines.length, 1);
  assert.ok(!plan.muscles.includes('pecho'), plan.muscles.join());
  assert.ok(plan.routines[0].estMin <= 61);
  assert.deepStrictEqual(gen.generateToday({ ...base, priorities: ['espalda', 'biceps'] }, E, 4).muscles, ['espalda', 'biceps']);
});

console.log('Revisión del plan');
const failing = (plan, p) => review(plan, p, E).filter(x => !x.ok).map(x => x.id);
test('un plan normal de gimnasio la pasa entera', () => {
  assert.deepStrictEqual(failing(make({ ...four, minutes: 90 }, 3), { ...base, ...four, minutes: 90 }), []);
});
test('avisa si sobra tiempo, falta volumen o hay algo que no se quería', () => {
  const plan = make({ ...four, minutes: 90 }, 3);
  assert.ok(failing(plan, { ...base, ...four, minutes: 40 }).includes('tiempo'));
  assert.ok(failing(plan, { ...base, ...four, minutes: 90, avoid: ['rodilla'] }).includes('limites'));
  const poor = make({ ...four, minutes: 90 }, 3);
  poor.routines.forEach(r => { r.items = r.items.slice(0, 2); });
  gen.recalc(poor, { ...base, ...four, minutes: 90 }, new Map(E.map(e => [e.id, e])));
  assert.ok(failing(poor, { ...base, ...four, minutes: 90 }).includes('volumen'));
});
test('cuenta lo que se ha reforzado y a costa de qué', () => {
  const p = { ...base, minutes: 45, priorities: ['espalda'] };
  const list = review(gen.generate(p, E, 1), p, E);
  assert.match(list.find(x => x.id === 'prioridad').detail, /Espalda, \d+ series a la semana, y va primero el/);
  const low = list.find(x => x.id === 'volumen' && !x.ok);
  assert.ok(/El tiempo se va a espalda/.test(low.detail) && low.fix === 'Con superseries');
});
test('avisa si se empuja mucho más de lo que se tira', () => {
  const plan = make(four);
  plan.routines[0].items.push(...Array(4).fill({ exId: 'press-pecho-maquina', sets: 4, reps: 8, repsMax: 12, rest: 90 }));
  assert.ok(failing(plan, { ...base, ...four, minutes: 240 }).includes('equilibrio'));
});

console.log('\n' + ok + ' pruebas correctas');
