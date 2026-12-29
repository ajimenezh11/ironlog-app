/**
 * logica/cambios.js
 * Cambios sobre un plan ya hecho pedidos con palabras («más espalda», «quita el viernes», «cambia el
 * press banca por mancuernas»). Usa el intérprete para entenderlos y el generador para rehacer solo
 * lo necesario. Lógica pura, se prueba con Node (tests/interprete.test.js).
 */
import { MUSCLES, STRESS_PHRASES, WEEK_DAYS } from '../dominio/catalogo.js';
import { timeText } from '../utilidades/formato.js';
import { alternatives, generate, generateToday, listText, normalizeProfile, recalc, replaceItem, skipText, stuckNote } from './generador.js';
import { DAYS_FOR, interpret } from './interprete.js';
import { fold } from './vocabulario.js';

const LISTS = ['avoid', 'exclude', 'include', 'noEquipment', 'have', 'focus', 'skip'];
const LEVELS = ['principiante', 'intermedio', 'avanzado'];
const copy = plan => structuredClone(plan);

/** Junta lo que se acaba de pedir con el perfil que había. Lo nuevo manda si se contradice. */
export function mergeProfile(profile, patch) {
  const next = { ...normalizeProfile(profile), ...patch };
  const old = normalizeProfile(profile);
  LISTS.forEach(key => { if (patch[key]) next[key] = [...new Set([...old[key], ...patch[key]])]; });
  if (patch.fixed) next.fixed = { ...old.fixed, ...patch.fixed };
  if (patch.freq) next.freq = { ...old.freq, ...patch.freq };
  if (patch.priorities) next.priorities = [...new Set([...patch.priorities, ...(patch.only ? [] : old.priorities)])].slice(0, 4);
  if (patch.less) next.less = [...new Set([...old.less, ...patch.less])];
  // Pedir «más pecho» otra vez es querer todavía más
  if (patch.priorities) next.boost = { ...old.boost, ...Object.fromEntries(patch.priorities.map(m => [m, old.priorities.includes(m) ? (old.boost[m] || 1) + 1 : 1])) };
  if (patch.priorities) {
    next.less = next.less.filter(m => !patch.priorities.includes(m));
    next.skip = next.skip.filter(m => !patch.priorities.includes(m) && !(m === 'gemelos' && patch.priorities.includes('pierna')));
  }
  if (patch.less) next.priorities = next.priorities.filter(m => !patch.less.includes(m));
  if (patch.skip) ['priorities', 'less'].forEach(key => { next[key] = next[key].filter(m => !patch.skip.includes(m)); });
  if (patch.exclude) next.include = next.include.filter(id => !patch.exclude.includes(id));
  if (patch.include) next.exclude = next.exclude.filter(id => !patch.include.includes(id));
  // El reparto a mano deja de valer
  if ((patch.days || patch.split || next.skip.join() !== old.skip.join()) && !patch.sessions) { next.sessions = []; next.order = []; }
  if (patch.freq) next.order = [];
  return next;
}

/** Día libre que mejor separa las sesiones: el de la propuesta para ese número de días o el primero que quede. */
function freeDay(days) {
  return (DAYS_FOR[days.length + 1] || WEEK_DAYS).find(d => !days.includes(d)) || WEEK_DAYS.find(d => !days.includes(d));
}

/**
 * Órdenes que dependen de lo que ya hay: «los viernes no puedo», «añade el sábado», «un día más», «media hora menos».
 * Devuelve { days, minutes, notes }; en notes va lo que no se ha podido hacer.
 */
export function adjust({ days, minutes }, actions) {
  const notes = [];
  const of = type => actions.filter(a => a.type === type).map(a => a.day);
  const off = of('removeDay'), plus = of('addDay');
  off.filter(d => !days.includes(d)).forEach(d => notes.push('El ' + d.toLowerCase() + ' no entrenas.'));
  plus.filter(d => days.includes(d)).forEach(d => notes.push('El ' + d.toLowerCase() + ' ya entrenas.'));
  let week = WEEK_DAYS.filter(d => (days.includes(d) || plus.includes(d)) && !off.includes(d));
  let time = minutes;
  actions.forEach(a => {
    if (a.type === 'moveDay' && week.includes(a.from)) week = week.filter(d => d !== a.from && d !== a.to).concat(a.to);
    if (a.type === 'fewerDays') week = WEEK_DAYS.filter(d => week.includes(d)).slice(0, -1);
    if (a.type === 'moreDays' && week.length < 7) week = week.concat(freeDay(week));
    if (a.type === 'shorter' || a.type === 'longer') {
      const step = a.by || (time > 60 ? 15 : 10);
      time = Math.max(30, Math.min(180, time + (a.type === 'shorter' ? -step : step)));
      if (time === minutes) notes.push('Ya está en el límite de tiempo.');
    }
  });
  return { days: WEEK_DAYS.filter(d => week.includes(d)), minutes: time, notes };
}

/** «Más difícil» o «es muy duro»: el nivel de al lado, o undefined si ya no hay más. */
const levelAfter = (level, actions) => {
  const step = actions.some(a => a.type === 'harder') ? 1 : actions.some(a => a.type === 'easier') ? -1 : 0;
  return step ? LEVELS[LEVELS.indexOf(level) + step] : undefined;
};

/** Al crear un plan aún no hay nada que cambiar: las órdenes pasan a la ficha. Devuelve el patch completo. */
export function ordersToProfile(base, patch, actions) {
  const out = { ...patch };
  const now = { days: patch.days || base.days, minutes: patch.minutes || base.minutes };
  const { days, minutes } = adjust(now, actions);
  if (days.join() !== now.days.join()) out.days = days;
  if (minutes !== now.minutes) out.minutes = minutes;
  const level = levelAfter(base.level, actions);
  if (level && !out.level) out.level = level;
  actions.filter(a => a.type === 'moveDay' && out.sessions).forEach(a => {
    const moved = day => (day === a.from ? a.to : day === a.to ? a.from : day);
    out.sessions = out.sessions.map(s => ({ ...s, day: moved(s.day) }));
    out.days = WEEK_DAYS.filter(d => out.sessions.some(s => s.day === d));
  });
  actions.filter(a => a.type === 'swap').forEach(a => { // «prensa en vez de sentadilla»
    out.exclude = [...new Set([...(out.exclude || []), ...a.from])];
    if (a.to) out.include = [...new Set([...(out.include || []), a.to])];
  });
  return out;
}

/** Diferencias entre dos planes, para marcarlas en pantalla y contarlas con palabras. */
export function diffPlans(before, after) {
  const key = (r, i) => r.day + '|' + String(i.exId);
  const index = plan => new Map(plan.routines.flatMap(r => r.items.map(i => [key(r, i), i])));
  const old = index(before), now = index(after);
  const ids = plan => new Set(plan.routines.flatMap(r => r.items.map(i => String(i.exId))));
  const oldIds = ids(before), nowIds = ids(after);
  const same = (a, b) => a.sets === b.sets && a.reps === b.reps && a.repsMax === b.repsMax && a.rest === b.rest && a.group === b.group;
  return {
    changed: new Set([...now].filter(([k, i]) => !old.has(k) || !same(old.get(k), i)).map(([k]) => k)),
    added: [...nowIds].filter(id => !oldIds.has(id)),
    removed: [...oldIds].filter(id => !nowIds.has(id)),
    days: { before: before.routines.length, after: after.routines.length }
  };
}
export const itemKey = (routine, item) => routine.day + '|' + String(item.exId);

/** Resumen de lo que ha cambiado: «Entran X e Y. Sale Z. Espalda: de 16 a 19 series.» counted: músculos cuyos días se cuentan. */
export function describeChange(before, after, exercises, muscles = [], counted = []) {
  const d = diffPlans(before, after);
  const name = id => (exercises.find(e => String(e.id) === id) || { name: 'un ejercicio' }).name;
  const some = list => (list.length > 3 ? list.length + ' ejercicios' : listText(list.map(name)));
  const out = [];
  const week = plan => listText(plan.routines.map(r => r.day.toLowerCase()));
  if (d.days.after !== d.days.before) out.push('Ahora son ' + d.days.after + ' días: ' + week(after) + '.');
  else if (week(before) !== week(after)) out.push('Ahora entrenas ' + week(after) + '.');
  const muscleOf = new Map(exercises.map(e => [String(e.id), e.muscle]));
  const daysOf = (plan, m) => plan.routines.filter(r => r.items.some(i => muscleOf.get(String(i.exId)) === m)).length;
  counted.forEach(m => out.push(MUSCLES[m] + ': de ' + daysOf(before, m) + ' a ' + daysOf(after, m) + ' días.'));
  muscles.forEach(m => {
    const a = before.volume[m].sets, b = after.volume[m].sets;
    if (a !== b) out.push(MUSCLES[m] + ': de ' + String(a).replace('.', ',') + ' a ' + String(b).replace('.', ',') + ' series' + (after.single ? '.' : ' por semana.'));
  });
  if (d.added.length) out.push((d.added.length === 1 ? 'Entra ' : 'Entran ') + some(d.added) + '.');
  if (d.removed.length) out.push((d.removed.length === 1 ? 'Sale ' : 'Salen ') + some(d.removed) + '.');
  if (!out.length && d.changed.size) out.push('He ajustado series y descansos.');
  return out.join(' ');
}

const HELP = 'Prueba con «más corta», «más espalda», «cambia el press banca», «quita el viernes» o «sin barra».';
/** Lo que se dice sin pedir ningún cambio y lo que no depende del plan. */
const TALK = [
  [/\b(?:mas|menos|cuanto|que|subir|sube|bajar|baja) (?:el |de )?(?:peso|kilos|kg)\b/, 'El peso de cada día sale de tus marcas: cuando completas todas las repeticiones, la siguiente vez sube.'],
  [/\b(?:calorias|dieta|comer|proteinas?)\b/, 'De la comida se encarga el apartado Nutrición.'],
  [/\b(?:gracias|perfect\w*|genial|vale|ok|okey|guay|mola|bien|me gusta|me vale|de lujo)\b/, 'Perfecto. Cuando quieras, guárdalo.'],
  [/\b(?:hola|buenas|hey|buenos dias)\b/, '¡Hola! Dime qué quieres cambiar. ' + HELP]
];
/** Lo que se confirma al contestar, porque en la lista de ejercicios no se ve: «Con cardio», «Sin poleas». */
const TOLD = ['goal', 'level', 'place', 'noEquipment', 'have', 'prefer', 'supersets', 'cardio', 'split', 'weight', 'height', 'rest', 'fixed'];

/**
 * Aplica un cambio pedido con palabras.
 * state = { plan, profile, seed } · context = resumen del historial (logica/contexto.js)
 * Devuelve { plan, profile, seed, reply } o { reply, undo: true } o solo { reply } si no hay nada que cambiar.
 */
export function applyChange(state, text, exercises, context = {}) {
  let { plan, profile, seed } = state;
  const { hits, patch, actions, asked, dropped, warnings } = interpret(text, { exercises, profile, today: !!plan.single });
  const byId = new Map(exercises.map(e => [String(e.id), e]));
  const action = type => actions.find(a => a.type === type);
  const note = warnings.length ? ' ' + warnings.join(' ') : '';

  if (action('undo')) return { undo: true, reply: 'He vuelto a la versión anterior.' };
  const why = action('why');
  if (why) return { reply: explain(why, fold(text), plan, byId) + note };
  if (patch.days && patch.days.length === 1) {
    const day = patch.days[0].toLowerCase();
    return { reply: plan.routines.some(r => r.day === patch.days[0]) ? 'Para tocar solo la sesión del ' + day + ', abre ese día y pulsa el ejercicio que quieras cambiar. Si no puedes ese día, escribe «quita el ' + day + '».'
      : 'Un solo día no da para repartir la semana. Para sumarlo, escribe «añade el ' + day + '».' };
  }

  // «Esta semana no puedo el jueves»: por una vez no se rehace el plan
  const missed = actions.length === 1 && action('removeDay') && plan.routines.find(r => r.day === action('removeDay').day);
  if (missed && !Object.keys(patch).length && /\b(?:esta semana|manana|hoy|este)\b/.test(fold(text))) {
    const day = missed.day.toLowerCase();
    return { reply: 'Si es solo esta vez, deja el plan como está y haz ' + missed.name + ' otro día: puedes empezarla cuando quieras desde Rutinas. Si ya nunca puedes, escribe «quita el ' + day + '».' };
  }

  // Un ejercicio por otro o una sesión de día: se cambian en su sitio, sin rehacer el plan
  const lead = [], hints = [];
  const SMALL = { swap: swapNamed, moveDay: moveSession, place: placeSession };
  // En una sesión suelta, «empieza por bíceps» también lo añade si no estaba; entonces se ordena al final
  const later = plan.single ? actions.filter(a => a.type === 'place' && !a.muscles.every(m => plan.muscles.includes(m))) : [];
  if (plan.single && action('place') && !later.length) delete patch.priorities;
  const small = actions.filter(a => a.type in SMALL && !later.includes(a));
  // «Cambia el press por algo que no me cargue el hombro»: el que entra ya tiene que cumplirlo
  if (small.length && patch.avoid) profile = mergeProfile(profile, { avoid: patch.avoid });
  small.forEach(a => {
    const result = SMALL[a.type](a, plan, profile, exercises, context);
    if (result.plan) { plan = result.plan; profile = result.profile; }
    lead.push(result.reply);
    if (result.hint) hints.push(result.hint);
  });
  if (small.length && small.length === actions.length && !Object.keys(patch).length) {
    return { ...(plan === state.plan ? {} : { plan, profile, seed }), reply: [...lead, ...hints].join(' ') + note };
  }

  if (plan.single) profile = { ...normalizeProfile(profile), priorities: plan.muscles }; // en una sesión suelta, los músculos son los que ya tiene
  // El resto cambia el perfil y rehace el plan conservando lo que se pueda
  const inPlan = ids => ids.filter(id => plan.routines.some(r => r.items.some(i => String(i.exId) === id)));
  const wanted = { ...patch };
  // Lo que pide y ya tiene se queda donde está
  const has = (patch.include || []).filter(id => !(patch.fixed || {})[id] && inPlan([id]).length);
  has.forEach(id => lead.push(byId.get(id).name + ' ya está en tu plan (' + listText(plan.routines.filter(r => r.items.some(i => String(i.exId) === id)).map(r => r.name)) + ').'));
  // Los días de un músculo que ya se cumplen no se tocan
  if (patch.freq && !plan.single) {
    const daysOf = m => plan.routines.filter(r => r.items.some(i => byId.get(String(i.exId)).muscle === m)).length;
    const met = Object.keys(patch.freq).filter(m => daysOf(m) === Math.min(patch.freq[m], plan.routines.length));
    met.forEach(m => lead.push(MUSCLES[m] + ': ya ' + (daysOf(m) === 1 ? 'es 1 día.' : 'son ' + daysOf(m) + ' días.')));
    wanted.freq = Object.fromEntries(Object.entries(patch.freq).filter(([m]) => !met.includes(m)));
    if (!Object.keys(wanted.freq).length) delete wanted.freq;
  }
  // «Quita el remo» es el primero que haya en el plan; «quita los remos», los que haya; «sin remos», ninguno nunca
  dropped.filter(x => inPlan(x.ids).length).forEach(x => {
    const found = plan.routines.flatMap(r => r.items.map(i => String(i.exId))).filter(id => x.ids.includes(id));
    const gone = x.all ? found : found.slice(0, 1);
    wanted.exclude = wanted.exclude.filter(id => !x.ids.includes(id) || gone.includes(id));
  });
  const level = levelAfter(profile.level, actions);
  if (level) {
    wanted.level = level;
    lead.push('Nivel ' + level + '.');
  } else if (action('harder')) lead.push('Ya estás en el nivel más alto. Para apretar más, pide «más series» o «más pecho».');
  else if (action('easier')) lead.push('Ya es el nivel más suave. Si aún es mucho, escribe «más corta».');
  let next = mergeProfile(profile, wanted);
  actions.filter(a => a.type === 'healed').forEach(({ zone }) => { // «ya no me duele la rodilla»
    lead.push(next.avoid.includes(zone) ? 'Vuelvo a contar con ejercicios que cargan ' + STRESS_PHRASES[zone] + '.' : 'Tu plan no estaba evitando nada por eso.');
    next.avoid = next.avoid.filter(z => z !== zone);
  });
  const nextSeed = action('again') ? seed + 7919 : seed;
  const now = normalizeProfile(profile);
  const isNew = field => TOLD.includes(field) && JSON.stringify(next[field]) !== JSON.stringify(now[field]);
  const told = hits.filter(h => (h.fields || []).some(isNew)).map(h => h.label + '.');
  lead.push(...told);
  const { days, minutes, notes } = adjust(next, actions.filter(a => a.type !== 'moveDay'));
  lead.push(...notes);
  if (days.length < 2 || days.length > 6) {
    if (!plan.single) lead.push(days.length < 2 ? 'Con menos de 2 días no puedo repartir la semana.' : 'Ya entrenas 6 días: deja al menos uno de descanso.');
  } else if (days.join() !== next.days.join()) {
    const fewer = days.every(d => next.days.includes(d)); // si solo se quitan días, los demás conservan lo que tenían
    next = { ...next, days, sessions: fewer ? next.sessions.filter(s => days.includes(s.day)) : [], order: [] };
  }
  next.minutes = minutes;
  if (minutes !== now.minutes) lead.push((plan.single ? 'Sesión de ' : 'Sesiones de ') + timeText(minutes) + '.');
  if (patch.skip) lead.push(skipText(next.skip) + '.');
  if (patch.avoid) lead.push('Dejo fuera lo que carga ' + listText(patch.avoid.map(z => STRESS_PHRASES[z])) + '.');

  const asksNothing = !actions.length && !Object.keys(patch).length;
  if (asksNothing) {
    const talk = TALK.find(([words]) => words.test(fold(text)));
    return { reply: warnings.length ? warnings.join(' ') : asked.length ? 'Ese ejercicio no está en tu plan.' : talk ? talk[1] : 'Eso no lo he entendido. ' + HELP };
  }

  let after;
  try {
    const keep = action('again') ? {} : Object.fromEntries(plan.routines.map(r => [r.day, r.items.map(i => i.exId)]));
    const build = boost => {
      next = { ...next, boost };
      return (plan.single ? generateToday : generate)(next, exercises, nextSeed, { ...context, keep, shun: dropped.flatMap(x => x.ids) });
    };
    const first = next.boost;
    after = build(first);
    // «Más pecho» tiene que notarse: se insiste hasta que suba y, si no cabe, se dice
    const behind = plan.single ? () => [] : () => (patch.priorities || []).filter(m => after.volume[m].sets <= state.plan.volume[m].sets);
    for (let i = 0; i < 4 && behind().length; i++) after = build({ ...next.boost, ...Object.fromEntries(behind().map(m => [m, (next.boost[m] || 1) + 1])) });
    if (behind().length) {
      after = build(first);
      const reply = stuckNote(behind(), after.volume, next);
      if (!actions.length && Object.keys(patch).join() === 'priorities') return { reply: reply + note }; // no pedía nada más: el plan se queda como está
      lead.push(reply);
    }
  } catch (err) {
    return { ...(plan === state.plan ? {} : { plan, profile, seed }), reply: [...lead, err.message + '.'].join(' ') };
  }
  later.forEach(a => {
    const result = placeSession(a, after, next, exercises);
    if (result.plan) after = result.plan;
    lead.push(result.reply);
  });
  keepIds(plan, after);
  if (patch.sessions) lead.push(after.routines.map(r => r.day + ', ' + r.name.charAt(0).toLowerCase() + r.name.slice(1) + '.').join(' '));
  const diff = diffPlans(state.plan, after);
  if (!diff.changed.size && !diff.removed.length && diff.days.before === diff.days.after) return { reply: [...lead, ...(lead.length > told.length ? [] : ['El plan ya lo cumple: no hace falta cambiar nada.'])].join(' ') + note, profile: next, plan: after, seed: nextSeed };
  const effect = action('again') ? 'Otra versión con los mismos datos.' : describeChange(small.length ? plan : state.plan, after, exercises, [...(patch.priorities || []), ...(patch.less || [])], Object.keys(patch.freq || {}));
  return { plan: after, profile: next, seed: nextSeed, reply: [...lead, patch.sessions ? effect.replace(/^Ahora [^.]*\. /, '') : effect].join(' ') + note }; // el reparto ya dice los días
}

/**
 * Las sesiones ya guardadas conservan su identificador, para que al guardar se cambien y no se dupliquen:
 * primero la que se llama igual y, si no, la del mismo día.
 */
function keepIds(before, after) {
  const free = before.routines.filter(r => r.id !== undefined);
  const take = test => { const i = free.findIndex(test); return i < 0 ? undefined : free.splice(i, 1)[0].id; };
  after.routines.forEach(r => { r.id = take(o => o.name === r.name); });
  after.routines.forEach(r => { if (r.id === undefined) r.id = take(o => o.day === r.day); });
}

/** Pasa una sesión a otro día. Si ese día ya había una, se intercambian. */
function moveSession({ from, to }, plan, profile) {
  const next = copy(plan), p = normalizeProfile(profile);
  const routine = next.routines.find(r => r.day === from), other = next.routines.find(r => r.day === to);
  if (!routine) return { reply: 'El ' + from.toLowerCase() + ' no entrenas.' };
  const moved = day => (day === from ? to : day === to ? from : day);
  next.routines.forEach(r => { r.day = moved(r.day); });
  next.routines.sort((a, b) => WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day));
  return {
    plan: next,
    profile: { ...p, days: next.routines.map(r => r.day), order: (p.order.length ? p.order : p.days).map(moved), sessions: p.sessions.map(s => ({ ...s, day: moved(s.day) })) },
    reply: routine.name + ' pasa al ' + to.toLowerCase() + (other ? ' y ' + other.name + ' al ' + from.toLowerCase() : '') + '.'
  };
}

/** «Pon pierna el viernes», «empieza por pierna»: la sesión que más la trabaja cambia de día. to: null es el primero. */
function placeSession({ muscles, to, not }, plan, profile, exercises) {
  const byId = new Map(exercises.map(e => [String(e.id), e])), names = listText(muscles.map(m => MUSCLES[m].toLowerCase()));
  if (plan.single) { // «empieza por tríceps»: solo cambia el orden
    const next = copy(plan), [r] = next.routines, first = i => muscles.includes(byId.get(String(i.exId)).muscle);
    if (!r.items.some(first) || r.items.some(i => i.group)) return { reply: r.items.some(first) ? 'Con superseries no cambio el orden: van por parejas.' : 'En esta sesión no hay ejercicios de ' + names + '.' };
    r.items = [...r.items.filter(first), ...r.items.filter(i => !first(i))];
    return { plan: next, profile, reply: 'Empiezas por ' + names + '.' };
  }
  const share = r => r.items.filter(i => muscles.includes(byId.get(String(i.exId)).muscle)).reduce((n, i) => n + i.sets, 0) / r.items.reduce((n, i) => n + i.sets, 0);
  const day = to || plan.routines[0].day, there = plan.routines.find(r => r.day === day);
  const best = plan.routines.reduce((a, b) => (share(b) > share(a) ? b : a)), least = plan.routines.reduce((a, b) => (share(b) < share(a) ? b : a));
  if (not) { // «el viernes no quiero pierna»
    if (!there || share(there) < 0.2) return { reply: 'El ' + day.toLowerCase() + ' no toca ' + names + '.' };
    if (share(least) >= 0.2) return { reply: 'En este reparto trabajas ' + names + ' todos los días. Pide otro, por ejemplo «torso y pierna».' };
    return moveSession({ from: least.day, to: day }, plan, profile);
  }
  if (!share(best)) return { reply: 'En tu plan no hay ejercicios de ' + names + '.' };
  if (there && share(there) >= share(best) * 0.7) return { reply: 'El ' + day.toLowerCase() + ' ya toca ' + names + ' (' + there.name + ').' };
  return moveSession({ from: best.day, to: day }, plan, profile);
}
/** Lo mismo con un plan recién creado: devuelve { plan, profile } con cada sesión en su día. */
export function arrange(plan, profile, text, exercises) {
  return interpret(text, { exercises, profile, today: !!plan.single }).actions.filter(a => a.type === 'place').reduce((now, a) => {
    const result = placeSession(a, now.plan, now.profile, exercises);
    return result.plan ? { plan: result.plan, profile: result.profile } : now;
  }, { plan, profile });
}

const withGear = equipment => (['Máquina', 'Polea'].includes(equipment) ? 'en ' : 'con ') + equipment.toLowerCase();
/** Cambia un ejercicio por otro en todas las sesiones donde esté. */
function swapNamed(swap, plan, profile, exercises, context) {
  const next = copy(plan), byId = new Map(exercises.map(e => [String(e.id), e]));
  const inPlan = [...new Set(plan.routines.flatMap(r => r.items.map(i => String(i.exId))))];
  if (swap.muscles) swap = { ...swap, from: inPlan.filter(id => swap.muscles.includes(byId.get(id).muscle)) }; // «otros ejercicios de pecho»
  // «press banca» es la de barra; si no está en el plan, vale otra de su familia. «El press» es el primero que haya
  const family = swap.from.length === 1 || !swap.exact || !inPlan.includes(swap.exact) ? inPlan.filter(id => swap.from.includes(id)) : [swap.exact];
  if (!family.length) {
    const asked = swap.from.map(id => byId.get(id));
    const near = inPlan.map(id => byId.get(id)).find(e => e && asked.some(a => a.pattern === e.pattern && a.muscle === e.muscle && a.zone === e.zone));
    return { reply: 'Ese ejercicio no está en tu plan.' + (near ? ' Lo más parecido que tienes es ' + near.name.toLowerCase() + '.' : '') };
  }
  const pending = swap.equipment ? family.filter(id => byId.get(id).equipment !== swap.equipment) : family;
  if (!pending.length) return { reply: byId.get(family[0]).name + ' ya se hace ' + withGear(swap.equipment) + '.' };
  // Si solo es uno, antes el que carga lo que le duele
  const { avoid } = normalizeProfile(profile), loads = id => (byId.get(id).stress || []).some(z => avoid.includes(z));
  const from = swap.all ? pending : [pending.find(loads) || pending[0]];
  const done = [], fresh = [], said = [];
  next.routines.forEach(r => r.items.forEach((item, i) => {
    const id = String(item.exId);
    if (!from.includes(id)) return;
    const others = alternatives(r.items, i, exercises, profile, context.known).filter(e => !from.includes(String(e.id)) && (!swap.equipment || e.equipment === swap.equipment));
    const there = swap.to && r.items.some(x => String(x.exId) === swap.to);
    // «Cambia el press banca» pide otra cosa; «cambia el remo», otro remo. Y si son varios, que no salgan iguales
    const other = e => swap.generic || swap.equipment || !swap.from.includes(String(e.id)), unused = e => !fresh.includes(String(e.id)) && !inPlan.includes(String(e.id));
    const ex = swap.to && !there ? byId.get(swap.to) : others.find(e => other(e) && unused(e)) || others.find(unused) || others[0];
    if (!ex) return;
    r.items[i] = replaceItem(item, ex, profile, i === 0);
    done.push(id);
    fresh.push(String(ex.id));
    said.push((there ? byId.get(swap.to).name + ' ya está en ' + r.name + ': ' : '') + byId.get(id).name + ' pasa a ser ' + ex.name + '.');
  }));
  if (!done.length) return { reply: 'No hay otro ejercicio parecido' + (swap.equipment ? ' ' + withGear(swap.equipment) : '') + ' que encaje con lo que has pedido.' };
  const rest = family.filter(id => !from.includes(id) && !fresh.includes(id)).map(id => byId.get(id).name.toLowerCase());
  recalc(next, profile, byId);
  return { plan: next, profile: mergeProfile(profile, { exclude: [...new Set(done)], include: [...new Set(fresh)] }), reply: said.join(' '),
    hint: rest.length ? 'También tienes ' + listText(rest) + ': si querías cambiar otro, dímelo por su nombre.' : '' };
}

/** Responde a «¿por qué…?» con el motivo del ejercicio y un consejo de técnica. */
function explain({ ids, muscles }, text, plan, byId) {
  for (const r of plan.routines) {
    const item = r.items.find(i => ids.includes(String(i.exId)));
    if (item) { const ex = byId.get(String(item.exId)); return ex.name + ': ' + item.why + (ex.cue ? ' Técnica: ' + ex.cue : ''); }
  }
  if (ids.length) {
    const ex = byId.get(ids[0]);
    return ex.name + ' no está en tu plan.' + (ex.cue ? ' Técnica: ' + ex.cue : '') + ' Si lo quieres, escribe «añade ' + ex.name.toLowerCase() + '».';
  }
  const items = plan.routines.flatMap(r => r.items), range = list => [Math.min(...list), Math.max(...list)];
  const [least, most] = range(plan.routines.map(r => r.estMin));
  if (/\bdura\w*|\btiempo\b/.test(text)) return (least === most ? 'Dura unos ' + most : 'Tus sesiones duran entre ' + least + ' y ' + most) + ' min, calentamiento incluido.';
  if (/\bdescans/.test(text)) return 'Descansas entre ' + range(items.map(i => i.rest)).join(' y ') + ' segundos: más en los ejercicios pesados, para mover el mismo peso en todas las series.';
  if (muscles.length) {
    return muscles.map(m => {
      const { sets, min, max } = plan.volume[m], on = plan.routines.filter(r => r.items.some(i => byId.get(String(i.exId)).muscle === m)).map(r => r.name);
      return MUSCLES[m] + ': ' + String(sets).replace('.', ',') + ' series por semana' + (on.length ? ' en ' + listText(on) : '') + '. Para tu nivel se recomiendan de ' + min + ' a ' + max + '.';
    }).join(' ');
  }
  return plan.why + ' Pregúntame por un ejercicio concreto, por ejemplo «¿por qué el face pull?».';
}
