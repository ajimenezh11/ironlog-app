/**
 * Pruebas del intérprete de peticiones y de los cambios sobre un plan (sin dependencias): npm test
 *  - logica/interprete.js y logica/cambios.js
 */
import assert from 'node:assert';
import { EXERCISES as E } from '../scripts/datos/ejercicios.js';
import { applyChange, diffPlans, mergeProfile, ordersToProfile } from '../js/logica/cambios.js';
import { generate, generateToday } from '../js/logica/generador.js';
import { interpret } from '../js/logica/interprete.js';
import { fold } from '../js/logica/vocabulario.js';

const read = (text, profile = { place: 'gimnasio' }, today = false) => interpret(text, { exercises: E, profile, today });
const patch = text => read(text).patch;
/** Comprueba muchas frases de una vez: { frase: lo que tiene que salir en ese campo }. */
const table = (field, cases) => Object.entries(cases).forEach(([text, expected]) => assert.deepStrictEqual(patch(text)[field], expected, text));
const short = days => days && days.map(d => d.slice(0, 2)).join(' ');

let ok = 0;
function test(name, fn) {
  try { fn(); ok++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

console.log('Intérprete');
test('quitar tildes no mueve las posiciones', () => {
  const text = 'Miércoles, bíceps y «Ñ» 💪 rápido';
  assert.strictEqual(fold(text).length, text.length);
});
test('frase completa: días, tiempo, prioridades, molestia y veto', () => {
  const p = patch('Quiero ganar pecho y hombro, entreno 4 días a la semana, una hora, me duele la rodilla y no quiero peso muerto');
  assert.deepStrictEqual(p.days, ['Lunes', 'Martes', 'Jueves', 'Viernes']);
  assert.deepStrictEqual([p.minutes, p.priorities, p.avoid], [60, ['pecho', 'hombro'], ['rodilla']]);
  assert.ok(p.exclude.includes('peso-muerto') && p.exclude.includes('peso-muerto-rumano'));
});
test('los trozos marcados coinciden con el texto original', () => {
  const text = 'Entreno 3 días y no quiero hip thrust';
  assert.deepStrictEqual(read(text).hits.map(h => text.slice(h.start, h.end)), ['3 días', 'no quiero hip thrust']);
});
test('tiempo dicho de muchas formas', () => {
  const cases = { 'una hora y media': 90, '1h30': 90, '1 h 15 min': 75, '45 minutos': 45, 'media hora': 30, 'hora y media': 90, '2 horas': 120, '1,5 horas': 90, 'tres cuartos de hora': 45, 'poco tiempo': 45 };
  Object.entries(cases).forEach(([text, minutes]) => assert.strictEqual(patch(text).minutes, minutes, text));
  assert.strictEqual(patch('hace 2 horas que comí').minutes, undefined);
});
test('días: por nombre, por número, de lunes a viernes y fin de semana', () => {
  assert.deepStrictEqual(patch('lunes, miércoles y viernes').days, ['Lunes', 'Miércoles', 'Viernes']);
  assert.deepStrictEqual(patch('tres veces por semana').days, ['Lunes', 'Miércoles', 'Viernes']);
  assert.strictEqual(patch('de lunes a viernes').days.length, 5);
  assert.deepStrictEqual(patch('solo el fin de semana').days, ['Sábado', 'Domingo']);
  assert.strictEqual(patch('llevo 3 días resfriado').days, undefined);
});
test('peso y altura, sin confundir «peso muerto»', () => {
  const p = patch('peso 78 kg y mido 1,72');
  assert.deepStrictEqual([p.weight, p.height], [78, 172]);
  assert.strictEqual(patch('quiero peso muerto').weight, undefined);
});
test('nivel según el tiempo que se lleva', () => {
  const cases = { 'llevo 2 meses': 'principiante', 'llevo un año entrenando': 'intermedio', 'llevo 5 años': 'avanzado', 'nunca he entrenado': 'principiante', 'llevo 3 años sin entrenar': 'principiante' };
  Object.entries(cases).forEach(([text, level]) => assert.strictEqual(patch(text).level, level, text));
});
test('objetivo, también cuando se piden dos', () => {
  assert.strictEqual(patch('quiero perder grasa').goal, 'grasa');
  assert.strictEqual(patch('quiero estar más fuerte').goal, 'fuerza');
  assert.deepStrictEqual([patch('ganar músculo y perder grasa').goal, patch('ganar músculo y perder grasa').cardio], ['musculo', 'si']);
});
test('material: casa, mancuernas, sin barra y mejor máquinas', () => {
  assert.strictEqual(patch('en casa sin material').place, 'casa');
  assert.strictEqual(patch('solo tengo mancuernas').place, 'mancuernas');
  assert.deepStrictEqual(patch('sin barra').noEquipment, ['Barra', 'Barra Z']);
  assert.strictEqual(patch('en máquinas siempre que se pueda').prefer, 'maquinas');
});
test('enumeraciones negadas: «sin A, B ni C» veta las tres y no toca lo siguiente', () => {
  const p = patch('sin hip thrust, peso muerto rumano ni dominadas asistidas. Con aductores');
  ['hip-thrust', 'peso-muerto-rumano', 'dominadas-asistidas'].forEach(id => assert.ok(p.exclude.includes(id), id));
  assert.ok(!p.exclude.includes('peso-muerto') && !p.exclude.includes('aductores'));
  assert.deepStrictEqual(p.include, ['aductores']);
});
test('reparto día a día y por parejas con guion', () => {
  assert.deepStrictEqual(patch('lunes pecho y tríceps, martes pierna, jueves espalda y bíceps').sessions,
    [{ day: 'Lunes', muscles: ['pecho', 'triceps'] }, { day: 'Martes', muscles: ['pierna'] }, { day: 'Jueves', muscles: ['espalda', 'biceps'] }]);
  assert.deepStrictEqual(patch('pecho, pierna completa, espalda-bíceps y hombro-tríceps').sessions.map(s => s.muscles),
    [['pecho'], ['pierna'], ['espalda', 'biceps'], ['hombro', 'triceps']]);
});
test('series fijas: «abdominales 3x20» y «press banca 5x5»', () => {
  assert.deepStrictEqual(patch('abdominales 3x20').fixed, { abdominales: { sets: 3, reps: 20 } });
  const p = patch('press banca 5x5');
  assert.deepStrictEqual([p.fixed, p.include], [{ 'press-banca': { sets: 5, reps: 5 } }, ['press-banca']]);
});
test('más y menos: «menos pierna y más glúteo» no se contradice', () => {
  assert.deepStrictEqual([patch('menos pecho y hombro').less, patch('más bíceps').priorities, patch('más glúteo').focus], [['pecho', 'hombro'], ['biceps'], ['gluteo']]);
});
test('lo que no sabe tener en cuenta, lo dice', () => {
  assert.match(read('me duele la muñeca').warnings[0], /la muñeca/);
  assert.deepStrictEqual(read('hola, ¿qué tal?').patch, {});
});
test('el ejercicio que se propone encaja con el material', () => {
  assert.deepStrictEqual(read('quiero sentadilla', { place: 'casa' }).patch.include, ['sentadilla-libre']);
  assert.deepStrictEqual(read('quiero sentadilla').patch.include, ['sentadilla-barra']);
});

console.log('Frases que antes se leían al revés');
test('el dolor nunca acaba en «más»: cuida la zona y quita el ejercicio que lo provoca', () => {
  table('avoid', { 'me duele la espalda': ['lumbar'], 'tengo la rodilla mal': ['rodilla'], 'me operaron del hombro': ['hombro'], 'la rodilla me molesta y el hombro también': ['rodilla', 'hombro'], 'tengo una hernia discal': ['lumbar'] });
  table('priorities', { 'me duele la espalda': undefined, 'me duele el pecho': undefined, 'tengo problemas de espalda': undefined, 'más espalda': ['espalda'] });
  assert.deepStrictEqual(patch('me lesioné el hombro, pero ya estoy bien'), {});
  assert.deepStrictEqual([patch('me duele la espalda y sin pierna').skip, patch('me duele la rodilla y más pecho').priorities], [['pierna', 'gemelos'], ['pecho']]);
  assert.match(read('me duele el pecho').warnings[0], /médico/);
  assert.match(read('estoy embarazada').warnings[0], /médico/);
  assert.ok(patch('me molesta el hombro con el press militar').exclude.includes('press-militar'));
  assert.ok(patch('me duele la rodilla, sobre todo en sentadilla').exclude.includes('sentadilla-barra'));
});
test('lo que se pide no se confunde con lo que duele', () => {
  const both = { 'más espalda y me molesta la rodilla': ['espalda', 'rodilla'], 'quiero ganar pecho y me molesta el hombro cuando hago press': ['pecho', 'hombro'], 'más pecho y la rodilla me molesta': ['pecho', 'rodilla'],
    'tengo 4 días, el hombro me da problemas y quiero más pierna': ['pierna', 'hombro'], 'la espalda baja me molesta, pero quiero más espalda': ['espalda', 'lumbar'], 'quiero trabajar más los brazos y la rodilla la tengo tocada': ['biceps', 'rodilla'] };
  Object.entries(both).forEach(([text, [more, sore]]) => assert.deepStrictEqual([patch(text).priorities[0], patch(text).avoid], [more, [sore]], text));
  assert.deepStrictEqual(patch('me duele la rodilla y pecho 2 veces por semana'), { avoid: ['rodilla'], freq: { pecho: 2 } });
  assert.deepStrictEqual(patch('tengo mal la espalda, la rodilla me molesta').avoid.sort(), ['lumbar', 'rodilla']);
  assert.deepStrictEqual([patch('no puedo hacer nada con el hombro').avoid, patch('no puedo hacer nada con el hombro').priorities], [['hombro'], undefined]);
  ['quiero press banca y me molesta la rodilla', 'añade press banca y el codo me molesta'].forEach(text => assert.deepStrictEqual(patch(text).include, ['press-banca'], text));
});
test('lo que no gusta no se pone', () => {
  table('noEquipment', { 'no me gustan las máquinas': ['Máquina'], 'odio las máquinas': ['Máquina'], 'las poleas no': ['Polea'], 'me aburren las máquinas': ['Máquina'] });
  table('cardio', { 'el cardio me aburre': 'no', 'no me gusta el cardio': 'no', 'algo de cardio': 'si' });
  table('supersets', { 'las superseries no me van': false, 'con superseries': true });
  table('less', { 'no tanto bíceps': ['biceps'], 'poca pierna': ['pierna'], 'menos pierna que torso': ['pierna'] });
  assert.deepStrictEqual(patch('más pecho que espalda').priorities, ['pecho']);
  assert.strictEqual(patch('no quiero cuerpo completo').split, undefined);
});
test('ejercicios negados detrás, con «pero no» o porque dan miedo', () => {
  ['las zancadas no', 'la sentadilla no me gusta', 'me gusta la prensa, pero no el peso muerto', 'me da miedo el peso muerto', 'el press banca me hace daño', 'prefiero no hacer peso muerto']
    .forEach(text => assert.ok(patch(text).exclude, text));
  const p = patch('zancadas y prensa no, press banca sí');
  assert.ok(p.exclude.includes('zancadas') && p.exclude.includes('prensa'));
  assert.deepStrictEqual(p.include, ['press-banca']);
  assert.deepStrictEqual(patch('no me quites el press banca').include, ['press-banca']);
  const both = patch('sin press banca, pero con press banca con mancuernas');
  assert.ok(both.include.includes('press-banca-manc') && !both.exclude.includes('press-banca-manc') && both.exclude.includes('press-banca'));
  assert.deepStrictEqual(patch('nunca he hecho peso muerto'), {});
});
test('días que no puede, otros deportes y días sueltos', () => {
  const cases = {
    '4 días pero los viernes no puedo': 'Lu Ma Ju Sá', 'todos los días menos el miércoles': 'Lu Ma Ju Vi Sá Do', 'de lunes a viernes menos el miércoles': 'Lu Ma Ju Vi',
    '3 días y fútbol lunes y miércoles': 'Ma Ju Vi', 'lunes a viernes': 'Lu Ma Mi Ju Vi', 'martes, jueves y sábado o domingo': 'Ma Ju Sá', '4 días entre semana': 'Lu Ma Ju Vi', 'entre 3 y 4 días': 'Lu Mi Vi', 'un día sí y otro no': 'Lu Mi Vi', 'quiero cardio los lunes': undefined
  };
  Object.entries(cases).forEach(([text, days]) => assert.strictEqual(short(patch(text).days), days, text));
  assert.deepStrictEqual(read('juego al fútbol los martes y jueves').actions.map(a => a.type + ' ' + a.day), ['removeDay Martes', 'removeDay Jueves']);
  assert.strictEqual(short(interpret('4 días', { exercises: E, profile: { days: ['Martes', 'Jueves', 'Sábado', 'Domingo'] } }).patch.days), 'Ma Ju Sá Do'); // si ya tiene 4, son los suyos
});
test('«pecho 2 veces por semana» no son 2 días de gimnasio', () => {
  assert.deepStrictEqual(patch('pecho 2 veces por semana'), { freq: { pecho: 2 } });
  assert.deepStrictEqual(patch('pecho dos días, espalda dos días y pierna uno').freq, { pecho: 2, espalda: 2, pierna: 1 });
  assert.deepStrictEqual([patch('cuerpo completo tres veces por semana').split, short(patch('cuerpo completo tres veces por semana').days)], ['completo', 'Lu Mi Vi']);
});
test('los minutos de cardio o de descanso no son la duración', () => {
  table('minutes', { '20 minutos de cardio al final': undefined, 'descansos de 90 min': undefined, '60 min con 10 minutos de calentamiento': 60, 'de 45 a 60 minutos': 60, 'hora y cuarto': 75, '1:30 h': 90, '45 minutos más o menos': 45, '1 hora 4 días': 60 });
  assert.deepStrictEqual(read('15 minutos más').actions, [{ type: 'longer', by: 15 }]);
});
test('músculos que se dejan fuera, los que van sobrados y los que se mantienen', () => {
  table('skip', { 'sin pierna': ['pierna', 'gemelos'], 'no quiero entrenar pierna': ['pierna', 'gemelos'], 'solo tren superior': ['pierna', 'gemelos'], 'todo el cuerpo menos pierna': ['pierna', 'gemelos'], 'pecho no': ['pecho'] });
  table('less', { 'tengo las piernas muy desarrolladas': ['pierna'], 'no quiero que crezca mucho la espalda': ['espalda'], 'menos pierna': ['pierna'] });
  table('priorities', { 'tengo poco pecho': ['pecho'], 'mantener la pierna y subir el pecho': ['pecho'] });
  assert.strictEqual(patch('mantener la pierna y subir el pecho').goal, undefined);
});
test('repartos dichos de otras formas', () => {
  const said = text => patch(text).sessions.map(s => s.day.slice(0, 2) + ' ' + (s.group || s.muscles.join('+'))).join(', ');
  assert.strictEqual(said('lunes torso, martes pierna, jueves torso, viernes pierna'), 'Lu torso, Ma pierna, Ju torso, Vi pierna');
  assert.strictEqual(said('lunes y jueves pecho, martes y viernes pierna'), 'Lu pecho, Ma pierna, Ju pecho, Vi pierna');
  assert.strictEqual(said('pecho los lunes, espalda los miércoles y pierna los viernes'), 'Lu pecho, Mi espalda, Vi pierna');
  assert.strictEqual(said('día 1 pecho y tríceps, día 2 espalda y bíceps, día 3 pierna'), 'Lu pecho+triceps, Mi espalda+biceps, Vi pierna');
  assert.strictEqual(said('pecho y tríceps, espalda y bíceps, pierna y hombro'), 'Lu pecho+triceps, Mi espalda+biceps, Vi pierna+hombro');
  assert.strictEqual(said('2 días de torso y 2 de pierna'), 'Lu torso, Ma pierna, Ju torso, Vi pierna');
  assert.strictEqual(said('5 días: pecho, espalda, pierna, hombro y brazo'), 'Lu pecho, Ma espalda, Mi pierna, Ju hombro, Vi biceps+triceps');
});
test('sesiones contadas y días que se suman', () => {
  const said = text => patch(text).sessions.map(s => s.day.slice(0, 2) + ' ' + (s.group || s.muscles.join('+'))).join(', ');
  assert.strictEqual(said('un día de pecho, otro de espalda, otro de pierna y otro de hombro'), 'Lu pecho, Ma espalda, Ju pierna, Vi hombro');
  assert.strictEqual(said('torso 2 días y pierna 1'), 'Lu torso, Mi pierna, Vi torso');
  assert.deepStrictEqual([patch('empuje tirón pierna 6 días').split, patch('empuje tirón pierna 6 días').days.length], ['ppl', 6]);
  assert.strictEqual(short(patch('3 días y añade el sábado').days), 'Lu Mi Sá');
  assert.deepStrictEqual(read('añade el sábado y el jueves no puedo').actions.map(a => a.type + ' ' + a.day), ['removeDay Jueves', 'addDay Sábado']);
  assert.match(read('quiero que los viernes sea la sesión más corta').warnings[0], /viernes/);
});
test('nombres de gimnasio y material detrás del ejercicio', () => {
  const cases = { 'press de banca': 'press-banca', 'banca': 'press-banca', 'press militar con mancuernas': 'press-hombro-manc', 'aperturas en polea': 'cruce-poleas', 'remo gironda': 'remo-polea', 'peso muerto con mancuernas': 'peso-muerto-rumano-manc',
    'curl de bíceps': 'curl-barra', 'elevación de gemelos': 'gemelos-maquina', 'plancha': 'plancha', 'zancadas': 'zancadas-manc', 'hack': 'hack', 'pull ups': 'dominadas' };
  Object.entries(cases).forEach(([text, id]) => assert.deepStrictEqual(patch(text), { include: [id] }, text));
});
test('«la máquina de pecho» es un ejercicio, no que prefiera máquinas', () => {
  const cases = { 'quiero la máquina de pecho': 'press-pecho-maquina', 'mete la máquina de aductores': 'aductores', 'añade la máquina de cuádriceps': 'extension-cuad' };
  Object.entries(cases).forEach(([text, id]) => assert.deepStrictEqual(patch(text), { include: [id] }, text));
  assert.ok(patch('quita la máquina de femoral').exclude.includes('curl-femoral'));
});
test('«que no me cargue el hombro» es cuidarlo, no entrenarlo', () => {
  const cases = { 'algo que no me cargue la rodilla': 'rodilla', 'sin castigar los hombros': 'hombro', 'que no cargue mucho la zona lumbar': 'lumbar' };
  Object.entries(cases).forEach(([text, zone]) => assert.deepStrictEqual(patch(text), { avoid: [zone] }, text));
});
test('lo que no tiene o no puede no se lee al revés', () => {
  const off = text => read(text).actions.map(a => a.type + ' ' + a.day).join();
  ['los findes no puedo', 'quiero descansar los fines de semana'].forEach(text => assert.strictEqual(off(text), 'removeDay Sábado,removeDay Domingo', text));
  assert.strictEqual(off('tengo clase los martes y jueves, así que esos días no'), 'removeDay Martes,removeDay Jueves');
  assert.deepStrictEqual(patch('solo puedo los findes').days, ['Sábado', 'Domingo']);
  table('noEquipment', { 'mi gym no tiene poleas': ['Polea'], 'quita todas las máquinas': ['Máquina'], 'sin ejercicios de barra libre': ['Barra', 'Barra Z'] });
  table('place', { 'estoy en un hotel sin gimnasio': 'casa', 'no puedo ir al gimnasio': 'casa', 'voy al gimnasio': 'gimnasio' });
  ['la prensa siempre está ocupada', 'en mi gimnasio no hay prensa', 'no tengo prensa'].forEach(text => assert.deepStrictEqual([patch(text).exclude, patch(text).include], [['prensa', 'prensa-una-pierna'], undefined], text));
  assert.deepStrictEqual([patch('no tengo barra de dominadas').have, patch('no tengo pecho').priorities], [undefined, ['pecho']]);
});
test('más o menos ejercicios de un músculo no es más o menos tiempo', () => {
  const cases = { 'menos ejercicios de pierna': ['less', ['pierna']], 'demasiadas series de pierna': ['less', ['pierna']], 'pon más ejercicios de pecho': ['priorities', ['pecho']], 'quiero muchos ejercicios de espalda': ['priorities', ['espalda']] };
  Object.entries(cases).forEach(([text, [field, value]]) => { const r = read(text); assert.deepStrictEqual([r.patch, r.actions], [{ [field]: value }, []], text); });
  assert.deepStrictEqual(['menos ejercicios', 'con pocos ejercicios', 'son demasiadas series', 'hay muy pocos ejercicios'].map(text => read(text).actions[0].type), ['shorter', 'shorter', 'shorter', 'longer']);
  assert.ok(patch('menos cuádriceps').exclude.includes('extension-cuad') && !patch('menos cuádriceps').less);
});
test('descansos entre series, sin confundirlos con los días de descanso', () => {
  table('rest', { 'descansos de 90 segundos': 90, 'descansar 2 minutos entre series': 120, 'un minuto de descanso': 60, 'quiero descansar menos': 'corto', 'descansos más largos': 'largo', 'un día de descanso': undefined, 'dos días de descanso': undefined });
  assert.strictEqual(patch('una hora con descansos de 2 minutos').minutes, 60);
});
test('series y repeticiones para todo', () => {
  const all = text => { const list = Object.values(patch(text).fixed || {}); return list.length === 8 && list[0]; };
  const cases = { '4x10 en todo': { sets: 4, reps: 10 }, '4 series en todos los ejercicios': { sets: 4 }, 'series de 8 a 12': { reps: 8, repsMax: 12 }, '12 repeticiones en todo': { reps: 12 } };
  Object.entries(cases).forEach(([text, scheme]) => assert.deepStrictEqual(all(text), scheme, text));
  assert.deepStrictEqual(patch('4x8 en los básicos y 3x12 en el resto').fixed, { compuesto: { sets: 4, reps: 8 }, aislamiento: { sets: 3, reps: 12 } });
});
test('horarios y tiempos dichos de otra forma', () => {
  table('minutes', { 'tengo de 18:00 a 19:30': 90, 'voy de 7 a 8 de la tarde': 60, 'entreno a las 7 de la mañana': undefined, 'rutina rápida de 40 min': 40, 'no tengo tiempo': 45, 'series de 8 a 12': undefined });
  assert.deepStrictEqual([patch('4 veces por semana, una hora cada día').days.length, patch('descansos de minuto y medio').rest], [4, 90]);
});
test('músculos con sus días: «todos los días», «dos veces» o en un día concreto', () => {
  table('freq', { 'abdominales todos los días': { abdominales: 7 }, 'algo de abdominales al final de cada sesión': { abdominales: 7 }, 'no quiero pierna dos veces': { pierna: 1 }, 'pecho los lunes y jueves': { pecho: 2 } });
  assert.deepStrictEqual(patch('un día solo de brazos, abdominales todos los días').sessions[0], { day: 'Lunes', muscles: ['biceps', 'triceps'] });
  assert.deepStrictEqual(read('que el viernes sea pierna').actions, [{ type: 'place', muscles: ['pierna'], to: 'Viernes', not: false }]);
  assert.deepStrictEqual(patch('lunes y jueves, pecho y espalda'), { days: ['Lunes', 'Jueves'], priorities: ['pecho', 'espalda'] });
});
test('si solo dice parte de la semana, se completa con lo que falta', () => {
  const week = (text, days = []) => (interpret(text, { exercises: E, profile: { place: 'gimnasio', days } }).patch.sessions || []).map(s => s.day.slice(0, 2) + ' ' + s.muscles.join('+')).join(', ');
  const four = ['Lunes', 'Martes', 'Jueves', 'Viernes'];
  assert.strictEqual(week('quiero un día solo de brazos', four), 'Lu biceps+triceps, Ma pierna, Ju pecho+hombro, Vi espalda');
  assert.strictEqual(week('un día de pecho y otro de espalda', four), 'Lu pecho, Ma pierna, Ju espalda, Vi hombro+triceps+biceps');
  assert.strictEqual(week('4 días, el lunes pecho y el viernes pierna'), 'Lu pecho, Ma espalda+biceps, Ju hombro+triceps, Vi pierna');
  assert.strictEqual(week('un día de pecho, otro de espalda y otro de pierna', four), 'Lu pecho, Mi espalda, Vi pierna'); // eso ya es la semana entera
});
test('material de casa y lo que no puede ser, con su motivo', () => {
  assert.deepStrictEqual([patch('tengo barra y discos en casa').place, patch('tengo barra y discos en casa').noEquipment], ['gimnasio', ['Máquina', 'Polea']]);
  assert.deepStrictEqual(patch('en casa con barra de dominadas').have, ['Barra de dominadas']);
  assert.deepStrictEqual(patch('no hay poleas ni máquinas').noEquipment, ['Polea', 'Máquina']);
  assert.deepStrictEqual(patch('solo mancuernas, con press banca').include, ['press-banca-manc']);
  const r = read('en casa y quiero prensa');
  assert.ok(!r.patch.include && /máquina/.test(r.warnings[0]) && !r.hits.some(h => /prensa/.test(h.label)));
  assert.match(read('tengo gomas elásticas').warnings[0], /gomas elásticas/);
});
test('las series sueltas valen para lo que se ha pedido', () => {
  const five = { sets: 5, reps: 5 };
  assert.deepStrictEqual(patch('press banca, sentadilla y peso muerto, 5x5').fixed, { 'press-banca': five, 'sentadilla-barra': five, 'peso-muerto': five });
  assert.deepStrictEqual(patch('los tres básicos 5x5').fixed, { 'press-banca': five, 'sentadilla-barra': five, 'peso-muerto': five });
  assert.ok(!patch('los tres básicos, me duele la rodilla').include.includes('sentadilla-barra'));
});
test('una frase larga de verdad', () => {
  const p = patch('Hola, tengo 21 años, peso 75 kg y mido 1,80. Llevo un año y medio en el gym y quiero ganar masa muscular, sobre todo en pecho y espalda. Puedo ir 5 días a la semana, hora y media.');
  assert.deepStrictEqual([p.weight, p.height, p.level, p.goal, p.priorities, p.days.length, p.minutes], [75, 180, 'intermedio', 'musculo', ['pecho', 'espalda'], 5, 90]);
});
test('al crear, las órdenes pasan a la ficha', () => {
  const base = { days: ['Lunes', 'Miércoles', 'Viernes'], minutes: 60 };
  const card = text => { const r = read(text); return ordersToProfile(base, r.patch, r.actions); };
  assert.strictEqual(short(card('los viernes no puedo').days), 'Lu Mi');
  assert.strictEqual(short(card('quita el viernes y pon el sábado').days), 'Lu Mi Sá');
  assert.strictEqual(card('media hora más').minutes, 90);
  const swap = card('prensa en vez de sentadilla');
  assert.ok(swap.include.includes('prensa') && swap.exclude.includes('sentadilla-barra'));
});
test('en la sesión de hoy, lo de ayer y las agujetas cuentan', () => {
  assert.deepStrictEqual(read('ayer hice pecho', undefined, true).patch.skip, ['pecho']);
  assert.deepStrictEqual(read('ayer hice pecho').patch, {});
  assert.deepStrictEqual(read('solo pecho y espalda', undefined, true).patch.priorities, ['pecho', 'espalda']);
});

/**
 * Dos peticiones en la misma frase tienen que dar lo mismo que cada una por su lado. Se cruzan todas con todas,
 * unidas de varias formas: así salen los fallos que no se le ocurren a nadie escribiendo frases sueltas.
 */
test('dos peticiones juntas se entienden igual que por separado', () => {
  const requests = ['4 días a la semana', 'una hora', 'más espalda', 'quiero más pecho y hombro', 'me falta bíceps', 'me duele la rodilla', 'la rodilla me molesta', 'tengo mal la espalda', 'no quiero peso muerto',
    'odio las zancadas', 'el remo con barra no', 'quiero dominadas', 'me gusta el hip thrust', 'sin gemelos', 'no tanto tríceps', 'sin poleas', 'prefiero peso libre', 'quiero ganar músculo', 'llevo 2 años entrenando', 'con superseries',
    'sin cardio', 'cuerpo completo', 'peso 78 kg', 'mido 1,75', 'pierna dos veces por semana', 'abdominales 3x20', 'descansos de 90 segundos', 'la prensa siempre está ocupada'];
  const join = (a, b) => { // en las listas se suma; en lo demás no se pisan, porque cada una toca un dato distinto
    const out = { ...a };
    Object.entries(b).forEach(([k, v]) => { out[k] = Array.isArray(v) && out[k] ? [...out[k], ...v] : v; });
    return out;
  };
  const tidy = p => Object.fromEntries(Object.keys(p).sort().map(k => [k, Array.isArray(p[k]) ? [...new Set(p[k])].sort() : p[k]]));
  const apart = new Map(requests.map(text => [text, patch(text)]));
  let count = 0;
  requests.forEach(a => requests.filter(b => b !== a).forEach(b => [', ', ' y ', '. ', ' pero '].forEach(link => {
    if (link === ' y ' && /^(más|quiero más|me falta|no tanto|sin gemelos)/.test(a) && b.startsWith('pierna')) return; // «más espalda y pierna dos veces» son las dos cosas para los dos
    assert.deepStrictEqual(tidy(patch(a + link + b)), tidy(join(apart.get(a), apart.get(b))), a + link + b);
    count++;
  })));
  assert.ok(count > 2500);
});

console.log('Cambios sobre un plan');
const profile = { weight: 78, height: 172, days: ['Lunes', 'Martes', 'Jueves', 'Viernes'], goal: 'musculo', level: 'avanzado', place: 'gimnasio', minutes: 75 };
const start = () => ({ plan: generate(profile, E, 3), profile, seed: 3 });
const ids = plan => plan.routines.flatMap(r => r.items.map(i => i.exId));
const ask = (text, state = start()) => ({ state, ...applyChange(state, text, E) });
test('«más espalda» sube sus series y conserva la mayoría del plan', () => {
  const r = ask('más espalda');
  assert.ok(r.plan.volume.espalda.sets > r.state.plan.volume.espalda.sets);
  assert.ok(diffPlans(r.state.plan, r.plan).changed.size < ids(r.state.plan).length / 2);
  assert.match(r.reply, /Espalda: de \d+ a \d+/);
});
test('pedir «más espalda» otra vez la sube otra vez, hasta su máximo, y entonces lo dice', () => {
  const three = { ...profile, level: 'intermedio', days: ['Lunes', 'Miércoles', 'Viernes'], minutes: 60 };
  let state = { plan: generate(three, E, 7), profile: three, seed: 7 };
  const series = [state.plan.volume.espalda.sets];
  let r = ask('más espalda', state);
  for (; r.plan; r = ask('más espalda', state)) { state = r; series.push(r.plan.volume.espalda.sets); }
  assert.ok(series.length > 2 && series.every((n, i) => !i || n > series[i - 1]), series.join(' → '));
  assert.match(r.reply, /Ya tienes las series de espalda|no caben más series de espalda/);
});
test('en una frase, cada ejercicio obedece a la última orden que lleva delante', () => {
  const r = read('cambia la prensa por sentadilla búlgara y añade dominadas');
  assert.deepStrictEqual([r.actions.map(a => a.type + ' ' + a.to), r.patch.include], [['swap bulgara-manc'], ['dominadas']]);
  const mixed = read('cambia la prensa por sentadilla búlgara, peso muerto no');
  assert.ok(mixed.actions[0].to === 'bulgara-manc' && mixed.patch.exclude.includes('peso-muerto') && !mixed.patch.exclude.includes('bulgara-manc'));
});
test('«más corta» baja el tiempo y «más larga» lo sube', () => {
  assert.strictEqual(ask('más corta').profile.minutes, 60);
  assert.strictEqual(ask('más larga').profile.minutes, 90);
  assert.ok(ask('más corta').plan.routines.every(r => r.estMin <= 61));
});
test('las sesiones guardadas conservan su identificador al pedir cambios', () => {
  const state = start();
  state.plan.routines.forEach((r, i) => { r.id = 'r' + i; });
  assert.deepStrictEqual(ask('más bíceps', state).plan.routines.map(r => r.id), ['r0', 'r1', 'r2', 'r3']);
  assert.deepStrictEqual(ask('quita el viernes', state).plan.routines.filter(r => r.id).length <= 3, true);
});
test('cambiar uno por otro solo toca ese', () => {
  const r = ask('cambia el press banca por mancuernas');
  assert.ok(ids(r.plan).includes('press-banca-manc') && !ids(r.plan).includes('press-banca'));
  assert.strictEqual(diffPlans(r.state.plan, r.plan).changed.size, 1);
  assert.strictEqual(r.reply, 'Press banca pasa a ser Press banca con mancuernas.');
});
test('«el press» o «el remo», a secas, son uno del plan: cambia ese y dice cuáles quedan', () => {
  const r = ask('cambia el press');
  assert.strictEqual(diffPlans(r.state.plan, r.plan).changed.size, 1);
  assert.match(r.reply, /^Press .* pasa a ser .*También tienes press /);
  const row = ask('cambia el remo');
  assert.match(row.reply, /^Remo .* pasa a ser Remo /);
  assert.match(ask('cambia el press por mancuernas').reply, /mancuernas/);
  assert.match(ask('cambia el press de pecho', { ...start(), plan: ask('cambia el press de pecho').plan || start().plan }).reply, /pasa a ser|Lo más parecido que tienes/);
});
test('«por una máquina» o «por uno en polea» es solo para el que se cambia', () => {
  const put = (text, equipment) => {
    const r = ask(text), { changed, added } = diffPlans(r.state.plan, r.plan);
    assert.ok(changed.size === 1 && r.profile.prefer !== 'maquinas', text + ' → ' + r.reply);
    assert.strictEqual(E.find(e => e.id === added[0]).equipment, equipment, text);
  };
  put('cambia el press banca por una máquina', 'Máquina');
  put('cambia el remo por uno en polea', 'Polea');
  assert.strictEqual(ask('cambia el press por mancuernas').profile.include.length, 1);
});
test('«cambia el press por algo que no me cargue el hombro»: ni el que entra ni los demás lo cargan', () => {
  const r = ask('cambia el press por algo que no me cargue el hombro');
  assert.ok(ids(r.plan).every(id => !(E.find(e => e.id === id).stress || []).includes('hombro')), r.reply);
  assert.match(r.reply, /^Press .* pasa a ser /);
});
test('una sesión en un día concreto: «pierna el lunes», «el lunes no quiero pierna», «empieza por pierna»', () => {
  const legs = r => r.plan.routines.filter(x => x.name.startsWith('Pierna')).map(x => x.day.slice(0, 2)).join(' ');
  assert.strictEqual(legs({ plan: start().plan }), 'Ma Vi');
  ['pon pierna el lunes', 'empieza por pierna'].forEach(text => assert.match(legs(ask(text)), /^Lu/, text));
  assert.strictEqual(legs(ask('el viernes no quiero pierna')).includes('Vi'), false);
  assert.match(ask('pierna el viernes').reply, /ya toca pierna/);
  const r = ask('pon pierna el lunes');
  assert.deepStrictEqual([...ids(r.plan)].sort(), [...ids(r.state.plan)].sort()); // los ejercicios son los mismos
});
test('«un día solo de brazos» rehace el reparto y cuenta qué toca cada día', () => {
  const r = ask('quiero un día solo de brazos');
  assert.match(r.plan.why, /en los demás días, lo que faltaba/);
  assert.match(r.reply, /^Lunes, bíceps y tríceps\. Martes, pierna\. Jueves, pecho y hombro\. Viernes, espalda\./);
});
test('«otros ejercicios de pecho» cambia los de pecho y nada más', () => {
  const r = ask('quiero otros ejercicios de pecho'), chest = plan => ids(plan).filter(id => E.find(e => e.id === id).muscle === 'pecho');
  assert.ok(chest(r.plan).every(id => !chest(r.state.plan).includes(id)) && chest(r.plan).length === chest(r.state.plan).length);
  assert.strictEqual(diffPlans(r.state.plan, r.plan).changed.size, chest(r.state.plan).length);
});
test('lo que ya cumple el plan no lo cambia, y lo dice', () => {
  const name = E.find(e => e.id === ids(start().plan)[0]).name;
  const r = ask('quiero ' + name.toLowerCase());
  assert.deepStrictEqual([diffPlans(r.state.plan, r.plan).changed.size, r.reply.startsWith(name + ' ya está en tu plan')], [0, true], r.reply);
});
test('se confirma lo que no se ve en la lista de ejercicios', () => {
  const cases = { 'quiero definir': 'Perder grasa.', 'añade cardio': 'Con cardio.', 'mi gym no tiene poleas': 'Sin poleas.', 'es muy duro para mí': 'Nivel intermedio.', 'descansos de 1 minuto': 'Descansos de 1 min.' };
  Object.entries(cases).forEach(([text, first]) => { const r = ask(text); assert.ok(r.plan && r.reply.startsWith(first), text + ' → ' + r.reply); });
});
test('preguntas y comentarios se contestan sin tocar el plan', () => {
  const cases = { 'cuántas series de pecho hago': /^Pecho: .* series por semana/, 'cuánto dura': /min, calentamiento incluido/, 'cuánto descanso': /^Descansas entre/, 'gracias': /^Perfecto/, 'más peso': /tus marcas/, 'esta semana no puedo el jueves': /deja el plan como está/ };
  Object.entries(cases).forEach(([text, reply]) => { const r = ask(text); assert.ok(!r.plan, text); assert.match(r.reply, reply, text); });
  assert.match(ask('no me gusta').reply, /^Otra versión/);
});
test('«ya no me duele la rodilla» deja de cuidarla', () => {
  const sore = ask('me duele la rodilla'), r = applyChange({ plan: sore.plan, profile: sore.profile, seed: 3 }, 'ya no me duele la rodilla', E);
  assert.deepStrictEqual([sore.profile.avoid, r.profile.avoid], [['rodilla'], []]);
});
test('«quita el curl» es uno; «sin press», ninguno', () => {
  const r = ask('quita el curl');
  assert.ok(diffPlans(r.state.plan, r.plan).removed.length === 1 && ids(r.plan).some(id => id.startsWith('curl-')), r.reply);
  const names = plan => ids(plan).map(id => E.find(e => e.id === id)).filter(e => e.name.startsWith('Press') && e.kind === 'compuesto');
  assert.deepStrictEqual(names(ask('sin press').plan), []);
});
test('un cambio no mueve lo que no tiene que ver: cada sesión conserva sus demás ejercicios', () => {
  const equipment = id => E.find(e => e.id === id).equipment;
  const { state, plan } = ask('sin barra');
  state.plan.routines.forEach((r, i) => {
    const others = r.items.map(x => x.exId).filter(id => !['Barra', 'Barra Z'].includes(equipment(id)));
    const kept = others.filter(id => plan.routines[i].items.some(x => x.exId === id));
    assert.ok(kept.length >= others.length - 1, r.name + ': ' + kept.length + ' de ' + others.length);
  });
});
test('lo quitado no vuelve en los cambios siguientes', () => {
  const a = ask('quita la sentadilla con barra');
  assert.ok(!ids(a.plan).includes('sentadilla-barra'));
  assert.ok(!ids(ask('más pierna', a).plan).includes('sentadilla-barra'));
});
test('días: quitar, añadir y mover una sesión sin deshacer el resto', () => {
  assert.deepStrictEqual(ask('quita el viernes').plan.routines.map(r => r.day), ['Lunes', 'Martes', 'Jueves']);
  assert.strictEqual(ask('un día más').plan.routines.length, 5);
  const moved = ask('mueve el lunes al sábado');
  assert.deepStrictEqual(moved.plan.routines.map(r => r.name), ['Pierna A', 'Torso B', 'Pierna B', 'Torso A']);
  assert.deepStrictEqual(ask('añade face pull', moved).plan.routines.map(r => r.day), ['Martes', 'Jueves', 'Viernes', 'Sábado']);
});
test('«¿por qué…?» lo explica sin cambiar nada', () => {
  const r = ask('¿por qué las elevaciones laterales?');
  assert.ok(!r.plan && /Técnica: /.test(r.reply));
  assert.match(ask('¿por qué el peso muerto a una pierna?').reply, /no está en tu plan/);
});
test('lo que no se entiende no cambia el plan y propone ejemplos', () => {
  const r = ask('patata');
  assert.ok(!r.plan && /no lo he entendido/.test(r.reply));
});
test('en una sesión suelta, «más tríceps» lo suma a los músculos que ya tiene', () => {
  const p = { ...profile, priorities: ['pecho'] };
  const r = applyChange({ plan: generateToday(p, E, 2), profile: p, seed: 2 }, 'más tríceps', E);
  assert.deepStrictEqual([...r.plan.muscles].sort(), ['pecho', 'triceps']);
});
test('en una sesión suelta, insistir en un músculo que ya está le da más series', () => {
  const p = { ...profile, minutes: 30, priorities: ['biceps', 'triceps'] };
  const state = { plan: generateToday(p, E, 7), profile: p, seed: 7 };
  const r = applyChange(state, 'más tríceps', E);
  assert.ok(r.plan.volume.triceps.sets > state.plan.volume.triceps.sets);
  assert.match(r.reply, /^Tríceps: de \d+ a \d+ series\./);
});
test('en una sesión suelta: «hazla de pierna», «empieza por tríceps» y «más corta»', () => {
  const single = { ...profile, priorities: ['pecho', 'triceps'], minutes: 60 }, state = { plan: generateToday(single, E, 3, {}), profile: single, seed: 3 };
  const muscles = r => r.plan.routines[0].items.map(i => E.find(e => e.id === i.exId).muscle);
  assert.ok(muscles(ask('hazla de pierna', state)).every(m => ['pierna', 'gemelos', 'abdominales'].includes(m)));
  assert.strictEqual(muscles(ask('empieza por tríceps', state))[0], 'triceps');
  assert.match(ask('más corta', state).reply, /^Sesión de 50 min\. Salen? /);
});
test('un número manda sobre «más corta» y «un día menos»', () => {
  assert.strictEqual(ask('más corta, 45 minutos').profile.minutes, 45);
  assert.match(ask('más corta, 45 minutos').reply, /45 min/);
  assert.strictEqual(ask('un día menos, 3 días').plan.routines.length, 3);
});
test('varias órdenes en la misma frase', () => {
  const r = ask('cambia el press banca por mancuernas, quita el viernes y más espalda');
  assert.ok(ids(r.plan).includes('press-banca-manc') && !ids(r.plan).includes('press-banca'));
  assert.strictEqual(r.plan.routines.length, 3);
  assert.deepStrictEqual(r.profile.priorities, ['espalda']);
});
test('dejar fuera un músculo y volver a meterlo', () => {
  const muscles = plan => new Set(ids(plan).map(id => E.find(e => e.id === id).muscle));
  const without = ask('sin pierna');
  assert.ok(!muscles(without.plan).has('pierna') && !muscles(without.plan).has('gemelos'));
  assert.ok(muscles(ask('añade pierna', without).plan).has('pierna'));
});
test('un solo día suelto no rehace la semana', () => {
  assert.ok(!ask('el sábado').plan && /añade el sábado/.test(ask('el sábado').reply));
  assert.match(ask('el lunes no me gusta').reply, /abre ese día .* «quita el lunes»/);
});
test('lo nuevo manda si se contradice con lo anterior', () => {
  const p = mergeProfile({ ...profile, less: ['pecho'], exclude: ['dominadas'] }, { priorities: ['pecho'], include: ['dominadas'] });
  assert.deepStrictEqual([p.less, p.priorities, p.exclude, p.include], [[], ['pecho'], [], ['dominadas']]);
});

console.log('\n' + ok + ' pruebas correctas');
