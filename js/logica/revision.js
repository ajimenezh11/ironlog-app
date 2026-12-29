/**
 * logica/revision.js
 * Revisa un plan como lo haría un preparador: volumen, frecuencia, equilibrio, tiempo y límites que
 * has puesto. Sirve igual para los planes hechos con las reglas, con IA o cambiados a mano.
 *
 * review(plan, perfil, ejercicios) → [{ id, ok, title, detail, fix }], primero lo que hay que mirar.
 *   fix (opcional): frase que se le puede pedir al generador para arreglarlo.
 */
import { MUSCLES, STRESS_PHRASES, WEEK_DAYS } from '../dominio/catalogo.js';
import { listText, MUSCLE_KEYS, normalizeProfile, skipText, usable } from './generador.js';

const BIG = ['pecho', 'espalda', 'pierna'];
const name = m => MUSCLES[m].toLowerCase();
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

export function review(plan, profile, exercises) {
  const p = normalizeProfile(profile);
  const byId = new Map(exercises.map(e => [String(e.id), e]));
  const rows = plan.routines.map(r => ({ r, list: r.items.map(item => ({ item, ex: byId.get(String(item.exId)) })).filter(x => x.ex) }));
  const all = rows.flatMap(x => x.list);
  const setsWhere = test => all.filter(x => test(x.ex)).reduce((n, x) => n + x.item.sets, 0);
  const out = [];
  const add = (id, ok, title, detail, fix) => out.push({ id, ok, title, detail, fix });

  // --- Límites que has puesto ---
  const forbidden = all.filter(x => !usable(x.ex, { ...p, include: [], level: 'avanzado' })).map(x => x.ex.name);
  const limits = [
    ...(p.avoid.length ? ['sin cargar ' + listText(p.avoid.map(z => STRESS_PHRASES[z]))] : []),
    ...p.noEquipment.filter(e => e !== 'Barra Z' || !p.noEquipment.includes('Barra')).map(e => 'sin ' + e.toLowerCase()),
    ...(p.exclude.length ? ['sin ' + (p.exclude.length === 1 ? 'el ejercicio que has quitado' : 'los ' + p.exclude.length + ' ejercicios que has quitado')] : [])
  ];
  if (forbidden.length) add('limites', false, 'Hay ejercicios que no encajan con lo que has pedido', listText([...new Set(forbidden)]) + '.', 'Cambia ' + forbidden[0]);
  else if (limits.length) add('limites', true, 'Respeta lo que quieres evitar', listText(limits).replace(/^s/, 'S') + '.');

  // --- Tiempo ---
  const longest = rows.reduce((a, b) => (b.r.estMin > a.r.estMin ? b : a)).r;
  if (longest.estMin > p.minutes * 1.05) add('tiempo', false, longest.name + ' se pasa de tiempo', 'Unos ' + longest.estMin + ' min y tienes ' + p.minutes + '.', 'Más corta');
  else add('tiempo', true, 'Cabe en tu tiempo', 'La sesión más larga son unos ' + longest.estMin + ' de tus ' + p.minutes + ' min.');

  if (plan.single) return out; // en una sesión suelta no hay semana que revisar

  // --- Series por semana ---
  const big = BIG.filter(m => !p.skip.includes(m));
  if (big.length < BIG.length) add('fuera', true, skipText(p.skip), 'Es lo que has pedido. Con un día a la semana para lo que falta bastaría para no descompensarte.');
  const low = MUSCLE_KEYS.filter(m => plan.volume[m].status === 'bajo' && !p.less.includes(m));
  const high = MUSCLE_KEYS.filter(m => plan.volume[m].status === 'alto');
  // Lo que quieres mejorar: cuántas series suma y qué días abre la sesión
  const wished = big.length === BIG.length ? p.priorities.filter(m => !low.includes(m)) : [];
  const sets = m => MUSCLES[m] + ', ' + String(plan.volume[m].sets).replace('.', ',') + ' series a la semana';
  if (wished.length) add('prioridad', true, 'Más ' + listText(wished.map(name)), wished.map(m => {
    const opens = rows.filter(x => x.list[0] && x.list[0].ex.muscle === m).map(x => x.r.day.toLowerCase());
    return sets(m) + (opens.length ? ', y va primero el ' + listText(opens) : '');
  }).join('. ') + '.');
  const given = wished.length && low.length ? ' El tiempo se va a ' + listText(wished.map(name)) + ', que es lo que quieres mejorar.' : '';
  if (low.length > 2) add('volumen', false, 'Falta tiempo para todo', 'En ' + p.minutes + ' min no caben las series recomendadas de ' + listText(low.map(name)) + '.' + given, p.supersets ? 'Más larga' : 'Con superseries');
  else if (low.length) add('volumen', false, 'Pocas series de ' + listText(low.map(name)), low.map(m => MUSCLES[m] + ': ' + String(plan.volume[m].sets).replace('.', ',') + ' de ' + plan.volume[m].min + ' a ' + plan.volume[m].max).join('. ') + '.' + given, given ? (p.supersets ? 'Más larga' : 'Con superseries') : 'Más ' + name(low[0]));
  if (high.length) add('exceso', false, 'Muchas series de ' + listText(high.map(name)), 'Por encima de lo recomendado para tu nivel, recuperarte cuesta más.', 'Menos ' + name(high[0]));
  if (!low.length && !high.length) add('volumen', true, 'Series por semana en su punto', 'Todos los músculos están en el rango recomendado para tu nivel.');

  // --- Frecuencia ---
  const daysOf = m => rows.filter(x => x.list.some(y => y.ex.muscle === m)).length;
  const once = big.filter(m => daysOf(m) === 1 && p.freq[m] !== 1);
  const never = big.filter(m => daysOf(m) === 0);
  const chosen = p.split === 'musculos' || p.sessions.length > 0; // ha pedido ese reparto: se informa, no se corrige
  if (never.length) add('frecuencia', false, 'Falta ' + listText(never.map(name)), 'No aparece en toda la semana.', 'Más ' + name(never[0]));
  else if (once.length && chosen) add('frecuencia', true, 'Un día fuerte para cada músculo', 'Es el reparto que has pedido. Con dos días por músculo se suele progresar algo más.');
  else if (once.length && plan.routines.length >= 3) add('frecuencia', false, listText(once.map((m, i) => (i ? name(m) : MUSCLES[m]))) + (once.length === 1 ? ': solo un día' : ': solo un día cada uno'), 'Para crecer suele ir mejor repartir las series en dos días.', 'Torso y pierna');
  else if (big.length) add('frecuencia', true, 'Los músculos grandes, bien repartidos', big.map(m => MUSCLES[m] + ' ' + plural(daysOf(m), 'día', 'días')).join(', ') + '.');

  // --- Equilibrio entre empujar y tirar ---
  const push = setsWhere(e => (e.pattern || '').startsWith('empuje')), pull = setsWhere(e => (e.pattern || '').startsWith('tiron'));
  const unequal = ['espalda', 'pecho', 'hombro'].some(m => p.skip.includes(m) || p.less.includes(m)); // lo ha pedido así
  if (!unequal && push > pull * 1.5 && push - pull > 3 && p.place === 'casa') add('equilibrio', false, 'Faltan tirones', 'Sin material solo se puede remar bajo una mesa. Con una barra de puerta o una goma quedaría equilibrado.');
  else if (!unequal && push > pull * 1.5 && push - pull > 3) add('equilibrio', false, 'Empujas mucho más de lo que tiras', push + ' series de presses y ' + pull + ' de remos y jalones: el hombro lo acaba notando.', 'Más espalda');
  else if (!unequal && push && pull) add('equilibrio', true, 'Empujes y tirones equilibrados', push + ' series de presses y ' + pull + ' de remos y jalones.');

  // --- Descanso entre sesiones que repiten músculo ---
  const back = rows.filter((x, i) => i > 0 && WEEK_DAYS.indexOf(x.r.day) - WEEK_DAYS.indexOf(rows[i - 1].r.day) === 1)
    .map(x => ({ x, prev: rows[rows.indexOf(x) - 1] }))
    .find(({ x, prev }) => BIG.some(m => [x, prev].every(d => d.list.filter(y => y.ex.muscle === m).reduce((n, y) => n + y.item.sets, 0) >= 4)));
  if (back) add('descanso', false, back.prev.r.day + ' y ' + back.x.r.day.toLowerCase() + ' repiten músculo', 'Si puedes, deja un día entre los dos.');
  else add('descanso', true, 'Hay descanso entre sesiones', 'Ningún músculo grande se trabaja fuerte dos días seguidos.');

  return out.sort((a, b) => a.ok - b.ok);
}
