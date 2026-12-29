/**
 * logica/interprete.js
 * Entiende lo que escribe la persona en español («4 días, una hora, más pecho, me duele la rodilla y sin
 * peso muerto») y lo convierte en datos para el generador. Son expresiones regulares y listas de palabras
 * (logica/vocabulario.js): no hay IA. Lógica pura, se prueba con Node (tests/interprete.test.js).
 *
 * interpret(texto, { exercises, profile, today }) → {
 *   hits:    [{ start, end, label }]  trozos entendidos, para marcarlos en el texto
 *   patch:   { days, minutes, goal… }  campos del perfil que cambian
 *   actions: [{ type, … }]             órdenes que dependen de lo que ya hay («quita el viernes», «más corta»)
 *   asked:   ids de los ejercicios que nombra
 *   dropped: [{ ids, all }] de los vetados, los de «quita el remo»: es uno que haya en el plan, no todos los remos que existen
 *   warnings: [texto]                  lo que se ha leído pero la app no sabe tener en cuenta
 * }
 *
 * Se lee por temas, del más concreto al más general, y lo que ya se ha leído no lo vuelve a leer nadie:
 * por eso «me duele la espalda» no acaba en «más espalda».
 */
import { MUSCLES, STRESS_PHRASES, WEEK_DAYS, ZONES } from '../dominio/catalogo.js';
import { timeText } from '../utilidades/formato.js';
import { EQUIPMENT_BY_PLACE, listText, MUSCLE_KEYS, whyNot } from './generador.js';
import {
  ALIASES, ANY_NUM, DAY_LIST, daysIn, DISLIKE, fold, HEADS, HEALED, HEALTH, LINKS, LIST_GLUE, MUSCLE, musclesFrom, NO, NO_AFTER, NUM, ONE_DAY, OTHER_GEAR,
  PAIN, PAIN_NEAR, PART, PARTS, partsIn, SHORT_HEADS, SORE_ZONE, soreFrom, SPORT, stem, toNumber, WORK, zoneFrom
} from './vocabulario.js';

/** Días que se proponen si solo se dice cuántos: con descanso entre medias mientras se pueda. */
export const DAYS_FOR = {
  2: ['Lunes', 'Jueves'], 3: ['Lunes', 'Miércoles', 'Viernes'], 4: ['Lunes', 'Martes', 'Jueves', 'Viernes'],
  5: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'], 6: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
};

/** Días que hay entre dos días de la semana. */
const far = (a, b) => Math.abs(WEEK_DAYS.indexOf(a) - WEEK_DAYS.indexOf(b));
/** Los días para entrenar n veces. Si ya tiene marcados justo esos, se quedan; el que no puede se cambia por el libre más cercano. */
function daysFor(n, off = [], own = []) {
  if (own.length === n) return own;
  const days = DAYS_FOR[n].filter(d => !off.includes(d));
  DAYS_FOR[n].filter(d => off.includes(d)).forEach(d => {
    const [near] = WEEK_DAYS.filter(x => !off.includes(x) && !days.includes(x)).sort((a, b) => far(a, d) - far(b, d));
    if (near) days.push(near);
  });
  return WEEK_DAYS.filter(d => days.includes(d));
}

/**
 * Las sesiones que le faltan a una semana a medias: con «un día solo de brazos» y 4 días, los otros tres son pierna,
 * pecho con hombro y espalda. own: lista de { muscles } que ha pedido. Devuelve free sesiones.
 */
function restOfWeek(own, free) {
  const missing = m => !own.some(x => x.muscles.includes(m));
  const left = ['pierna', 'pecho', 'espalda'].filter(missing).map(m => [m]), small = [];
  const next = (big, m) => (left.find(g => g[0] === big) || small).push(m); // cada pequeño va con el grande con el que trabaja
  if (missing('triceps')) next('pecho', 'triceps');
  if (missing('biceps')) next('espalda', 'biceps');
  if (missing('hombro')) (small.length || !missing('pecho') ? small : left.find(g => g[0] === 'pecho')).splice(small.length ? 0 : 1, 0, 'hombro');
  if (small.length) left.push(small);

  const again = left.length ? [['pierna'], ['pecho'], ['espalda']] : own.map(x => x.muscles);
  while (left.length > free && left.length > 1) { const last = left.pop(); left.push([...left.pop(), ...last]); }
  for (let i = 0; left.length < free; i++) {
    // Sobra un día: el grupo más largo se parte en dos y, si no se puede, se repite un músculo grande
    const long = left.find(g => g.length > 2 || (g.length > 1 && g[1] === 'hombro'));
    left.push(long ? [long.shift()] : again[i % again.length]);
  }
  return left.slice(0, free).map(muscles => ({ muscles, filled: true })); // filled: no lo ha pedido, es lo que faltaba
}

// ---------------- Nombres de ejercicios ----------------

/**
 * Principios de nombre → ejercicios: «peso muerto» → los cuatro pesos muertos del catálogo.
 * full guarda el que se llama justo así: «press banca» es la de barra, aunque haya otras que empiecen igual.
 */
function nameIndex(exercises) {
  const index = new Map(), full = new Map();
  const put = (key, id) => { if (!index.has(key)) index.set(key, []); index.get(key).push(id); };
  const stems = name => name.split(' ').map(stem).join(' ');
  exercises.forEach(e => {
    const words = fold(e.name).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(Boolean).map(stem);
    for (let n = 1; n <= words.length; n++) {
      if (LINKS.has(words[n - 1])) continue;
      const alone = SHORT_HEADS[words[0]];
      if (n === 1 && words.length > 1 && !(alone ? alone(e) : HEADS.includes(words[0]))) continue;
      put(words.slice(0, n).join(' '), String(e.id));
    }
    full.set(words.join(' '), String(e.id));
  });
  Object.entries(ALIASES).map(pair => pair.map(stems)).forEach(([alias, key]) => {
    if (!index.has(key) || index.has(alias)) return;
    index.set(alias, index.get(key));
    if (full.has(key)) full.set(alias, full.get(key));
  });
  return { index, full };
}

let cache = { exercises: null, names: null }; // el catálogo casi nunca cambia: no hace falta repetirlo en cada tecla
function namesOf(exercises) {
  const key = exercises.length + ':' + (exercises[0] && exercises[0].id);
  if (cache.exercises !== key) cache = { exercises: key, names: nameIndex(exercises) };
  return cache.names;
}

/** Ejercicios nombrados en el texto, quedándose siempre con el nombre más largo. */
function findExercises(text, exercises) {
  const { index, full } = namesOf(exercises);
  const words = [...text.matchAll(/[a-z0-9ñ]+/g)].map(m => ({ s: stem(m[0]), start: m.index, end: m.index + m[0].length }));
  const found = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(8, words.length - i); n > 0; n--) {
      const name = words.slice(i, i + n).map(w => w.s).join(' '), ids = index.get(name);
      if (!ids) continue;
      found.push({ start: words[i].start, end: words[i + n - 1].end, ids, exact: full.get(name) || null, generic: n === 1 }); // generic: «el remo», «el press»
      i += n - 1;
      break;
    }
  }
  return found;
}

/** De varios ejercicios con el mismo nombre de familia, el primero que se puede hacer con su material. */
function bestOf({ ids, exact }, exercises, { place = 'gimnasio', noEquipment = [], prefer, exclude = [], have = [] }) {
  const list = ids.map(id => exercises.find(e => String(e.id) === id)).filter(e => e && !exclude.includes(String(e.id)));
  const fits = list.filter(e => EQUIPMENT_BY_PLACE[place].includes(e.equipment) && !noEquipment.includes(e.equipment) && !(e.needs && place !== 'gimnasio' && !have.includes(e.needs)));
  const liked = prefer === 'maquinas' ? fits.find(e => e.equipment === 'Máquina' || e.equipment === 'Polea') : null;
  const best = liked || fits.find(e => !e.starter) || fits[0];
  // «Plancha» es la plancha, no la lateral; pero en el gimnasio «zancadas» son con mancuernas
  const same = best && fits.find(e => String(e.id) === exact && e.equipment === best.equipment);
  const [plain] = [...list].sort((a, b) => a.name.length - b.name.length); // si no se puede hacer ninguno, el de nombre más simple
  return String((same || best || plain || { id: ids[0] }).id);
}

// ---------------- Frases ----------------

/** Una frase acaba en la coma, el punto, un «pero» o un «y quiero». «Me duele la rodilla, sobre todo en sentadilla» es una sola. */
const STARTS = '(?:me (?:gusta|encanta|falta|due|molest|fastidi|lesion|opera|romp|aburr)|(?:quiero|prefiero|busco|necesito|puedo|tengo|entreno|odio|priorizar|mejorar|ganar|mejor|con|sin|no|nada de|poc[oa]|mas|menos|solo)\\b|(?:haz|dame|met[ea]|pon|anad|quit|elimin|cambi|sustitu|mueve|pasa|reduc)[a-z]*)';
const CUT = new RegExp('[.;:\\n]|,(?!\\s*(?:sobre todo|especialmente|cuando|al hacer|si hago))|\\b(?:pero|aunque|asi que)\\b|\\b(?:y|ademas)\\s+(?=' + STARTS + ')|\\b(?:mas|menos|sin|solo)\\b(?=\\s+' + MUSCLE + '\\b)', 'g');
function phraseRange(text, start, end) {
  let from = 0, to = text.length;
  for (const m of text.matchAll(CUT)) {
    if (m.index + m[0].length <= start) from = m.index + m[0].length;
    else if (m.index >= end) { to = m.index; break; }
  }
  return [from, to];
}
const phraseAt = (text, start, end) => text.slice(...phraseRange(text, start, end));
/** ¿Duele al hacerlo? En «más pecho y la rodilla me molesta» el dolor es de otra cosa: lo pide y hay un «y» en medio. */
function hurtsHere(text, start, end) {
  const phrase = phraseAt(text, start, end);
  if (!HURTS.test(phrase)) return false;
  const after = text.slice(end, phraseRange(text, start, end)[1]);
  const [between] = after.split(HURTS);
  return !(HURTS.test(after) && WISH.test(text.slice(0, start)) && /\b(?:y|ademas)\b/.test(between) && !/\b(?:duelen|molestan)\b/.test(after));
}
const phraseBefore = (text, start) => text.slice(phraseRange(text, start, start)[0], start);
/** «Lunes, miércoles y viernes»: solo la primera con mayúscula. */
const dayText = days => listText(days.map((d, i) => (i ? d.toLowerCase() : d)));
const CHANGE = /\b(?:cambi[ae]\w*|sustitu\w*|reemplaz\w*|pon(?:me|le|er|gas?)?)\b/; // «cambia X por Y», «pon X por Y»
/** Lo que manda sobre un ejercicio es la última orden que lleva delante: en «cambia la prensa y añade dominadas», añadir. */
const ORDER = /\b(?:(cambi[ae]|sustitu|reemplaz)|quiero|quit|anad|met[ea]|pon|haz|inclu|sum[ae])[a-z]*\b/g;
const wantsChange = before => { const last = [...before.matchAll(ORDER)].pop(); return !!last && !!last[1]; };
const HURTS = new RegExp('\\b' + PAIN + '\\b');
/** Lo que va delante de un músculo o un ejercicio que se pide: «más pecho», «sin pierna», «quiero press banca». */
const SIGN_WORDS = '\\s+(?:(?:mas|menos|el|la|los|las|de|para|ganar|mejorar|priorizar|hacer|entrenar|con|' + WORK + ')\\s+)*', LIST = '(?:' + MUSCLE + '\\s*(?:,|\\by\\b)\\s*(?:(?:el|la|los|las)\\s+)?)*$';
const LITTLE = 'menos|sin|nada de|poc[oa]|no tant[oa]', MUCH = 'mas|ganar|mejorar|priorizar|me faltan?';
const WISH = new RegExp('\\b(?:' + MUCH + '|' + LITTLE + '|quiero|me gustan?|me encantan?|prefiero|con|mete|pon\\w*|anad\\w*|cambi\\w*|sustitu\\w*|por)' + SIGN_WORDS + LIST);
const MORE = new RegExp('\\b(?:' + MUCH + ')' + SIGN_WORDS + LIST), LESS = new RegExp('\\b(?:' + LITTLE + '|solo|no quiero)' + SIGN_WORDS + '$');
/** «Sin cardio», «no me gustan las máquinas», «el cardio me aburre»: lo contrario de lo que nombra. */
const denied = (before, after) => NO.test(before) || DISLIKE.test(before) || NO_AFTER.test(after);
const NEXT = Symbol('siguiente palabra');
const WEEKLY = '(?:\\s+(?:a la|por)\\s+semana)?';
const EVERY = 7; // todos los días que entrene
/** «Menos ejercicios de pierna» habla de la pierna, no de lo que dura la sesión. */
const OF_MUSCLE = new RegExp('^\\s+(?:de|para|en)\\s+(?:(?:el|la|los|las)\\s+)?' + PART + '\\b');
const GEAR_NAMES = { mancuerna: 'Mancuernas', maquina: 'Máquina', barra: 'Barra', polea: 'Polea' };
/** «Cambia el press por una máquina», «el remo por uno en polea»: con qué quiere hacer el que entra. */
const TO_GEAR = /^\s*(?:por|a|con|en)\s+(?:(?:el|la|las|su|una?|uno|otr[oa]|alg(?:o|una?|uno)|ejercicio|version|que|sea|se haga|de|en|con|a)\s+)*(mancuerna|maquina|barra|polea)s?\b(?! de dominadas)/;
const inPhrase = list => listText(list.map(m => MUSCLES[m].toLowerCase()));

// ---------------- Intérprete ----------------

export function interpret(original, { exercises = [], profile = {}, today = false } = {}) {
  const text = fold(original);
  const hits = [], taken = [], actions = [], warnings = [], asked = [], dropped = [];
  const patch = {};
  const free = (a, b) => !taken.some(h => a < h.end && b > h.start);
  const mark = (start, end, label) => {
    const hit = { start, end, label };
    taken.push(hit);
    if (label) hits.push(hit);
    return hit;
  };
  /** El texto con lo ya leído tapado, para que nadie lo vuelva a leer. */
  const unread = () => taken.reduce((t, h) => t.slice(0, h.start) + '#'.repeat(h.end - h.start) + t.slice(h.end), text);
  /**
   * Recorre las coincidencias en lo que queda por leer. fn devuelve la etiqueta con la que se marca, '' para
   * apartar el trozo sin marcarlo (leído, pero no cambia nada), null para dejarlo como estaba o NEXT para
   * dejar solo su primera palabra y volver a probar desde la siguiente.
   */
  const each = (source, fn, signed = false) => {
    const re = new RegExp(source, 'g'), rest = unread();
    for (let m = re.exec(rest); m; m = re.exec(rest)) {
      if (!m[0]) { re.lastIndex++; continue; }
      const start = m.index + (m[0].length - m[0].trimStart().length), end = m.index + m[0].trimEnd().length;
      const was = { ...patch };
      const label = fn(m, text.slice(0, start), text.slice(end));
      if (label === NEXT) re.lastIndex = start + m[0].trimStart().search(/\s|$/);
      else if (label != null) mark(signed ? withSign(start) : start, end, label).fields = Object.keys(patch).filter(k => patch[k] !== was[k]);
    }
  };
  /** El «más», «sin» o «no quiero» de delante se marca con la palabra, para que se vea que se ha entendido. */
  const withSign = start => {
    const m = text.slice(0, start).match(/\b(?:mas|menos|sin|con|nada de|poc[oa]|no(?: (?:quiero|puedo|hago|me gustan?))?(?: (?:hacer|entrenar))?)\s+(?:(?:el|la|los|las|de|para|ejercicios?|series|volumen|trabajo)\s+)*$/);
    return m && free(start - m[0].length, start) ? start - m[0].length : start;
  };
  const addTo = (field, values) => { patch[field] = [...new Set([...(patch[field] || []), ...values])]; };
  const warn = message => { if (!warnings.includes(message)) warnings.push(message); };

  readHealth();
  readBody();
  const off = new Set(), plus = new Set(); // días que no puede y días que se suman
  const named = [], more = [];             // ejercicios que nombra y músculos que quiere reforzar
  readDaysOff();
  readEveryDay();
  readSessions();
  readExtras();
  readExercises();
  readRest();
  readTime();
  readSplit();
  readOften();
  if (!patch.sessions) readDays();
  readLevel();
  readEquipment();
  readGoal();
  readOptions();
  readMuscles();
  settleExercises();
  readOrders();

  // Un número concreto manda sobre «más corta» o «un día menos»
  const relative = [...(patch.minutes ? ['shorter', 'longer'] : []), ...(patch.days ? ['fewerDays', 'moreDays', 'addDay', 'removeDay'] : [])];
  hits.sort((a, b) => a.start - b.start);
  return { hits, patch, actions: actions.filter(a => !relative.includes(a.type)), asked: [...new Set(asked)], dropped, warnings };

  // ---------- 1. Salud: «me duele la rodilla», «tengo mal el hombro», «cuidar la zona lumbar» ----------
  function sore(word) {
    const [zone, , name] = soreFrom(word);
    if (HEALED.test(text)) { actions.push({ type: 'healed', zone: zone === 'espalda' ? 'lumbar' : zone }); return ''; }
    if (zone) {
      const key = zone === 'espalda' ? 'lumbar' : zone;
      if (zone === 'espalda') warn('De la espalda, IronLog solo sabe cuidar la zona lumbar. Si te duele más arriba, cambia los ejercicios que te molesten.');
      addTo('avoid', [key]);
      return STRESS_PHRASES[key];
    }
    warn(name === 'el pecho' ? 'Si te duele el pecho al hacer esfuerzo, para y que te vea un médico antes de entrenar.'
      : 'IronLog no sabe qué ejercicios cargan ' + name + ': cambia los que te molesten.');
    return '';
  }
  function care(names) {
    const known = names.filter(Boolean);
    return known.length ? 'Cuidar ' + listText(known) : '';
  }
  function readHealth() {
    if (new RegExp('\\b' + HEALTH + '\\b').test(text)) warn('Antes de empezar, enséñale el plan a tu médico: IronLog no tiene en cuenta tu situación de salud.');
    // «ayer hice pecho» o las agujetas solo importan para la sesión de hoy
    each('\\b(?:(?:ayer|anteayer|antes de ayer) (?:hice|entrene|toco|trabaje|fue)|agujetas (?:en|de))\\s+(?:(?:el|la|los|las)\\s+)?(' + PARTS + ')\\b', m => {
      if (!today) return '';
      addTo('skip', partsIn(m[1]).muscles);
      return 'Hoy sin ' + inPhrase(partsIn(m[1]).muscles);
    });
    each('\\b(?:hernia|ciatica|lumbago|lumbalgia|protusion(?:es)?|escoliosis)\\b(?: discal(?:es)?| lumbar)?', () => {
      addTo('avoid', ['lumbar']);
      warn('Con un problema de espalda así, que un médico o un fisioterapeuta te diga antes qué puedes hacer.');
      return 'Cuidar la zona lumbar';
    });
    each('\\b(?:nada |ejercicios )?por encima de la cabeza\\b', () => { addTo('avoid', ['hombro']); return 'Cuidar el hombro'; });
    // «la rodilla me molesta»: se marca la zona y se deja el verbo, que puede valer para la siguiente
    each('\\b(' + SORE_ZONE + ')(?=\\s+(?:(?:me|un|poco|muy|algo|bastante|derech[oa]|izquierd[oa]|la|lo|tengo)\\s+)*(?:' + PAIN + '|mal|fatal|tocad[oa]s?|jodid[oa]s?|delicad[oa]s?)\\b)', m => care([sore(m[1])]));
    // «me duele la rodilla y el hombro»: entre el dolor y la zona solo caben unas pocas palabras de la misma frase.
    // Si la primera zona lleva artículo, las demás también: en «me duele la rodilla y pecho 2 veces» el pecho es otra cosa
    const GAP = '(?:\\s+(?!(?:y|e|pero|mas(?!\\s+(?:el|la|los|las)\\b)|menos|sin|solo|no|quiero|para|porque|aunque|ademas)\\b)[a-zñ]+){0,4}?\\s+';
    const ART = '(?:el|la|los|las|mi|mis|del|al)\\s+', AND = '(?:\\s*,\\s*|\\s*,?\\s*\\b(?:y|e|ni)\\s+)(?:(?:tambien|a veces|en|de)\\s+)*';
    [ART, ''].forEach(art => each('\\b(?:me |tengo |con |una )*' + PAIN_NEAR + GAP + '(' + art + SORE_ZONE + '(?:' + AND + art + SORE_ZONE + '(?!\\s+(?:\\d|' + ANY_NUM + '\\b)))*)\\b', m =>
      care([...m[1].matchAll(new RegExp('\\b' + SORE_ZONE + '\\b', 'g'))].map(x => sore(x[0])))));
  }

  // ---------- 2. Días que no puede: «los viernes no puedo», «menos el domingo», «fútbol martes y jueves» ----------
  function readDaysOff() {
    const leave = (words, how, before = '') => {
      const [first, ...others] = words.split(/,|\by\b/).map(d => /^\s*(?:el|los)\s/.test(d));
      if (/\b(?:anad|sum|met|pon|mejor|quiero|tambien|puedo)\w*\s+(?:(?:el|los)\s+)?$/.test(before) || (others.length && !first && others[others.length - 1])) return NEXT;
      const list = words.replace(/\bo\b/g, 'y'); // «no puedo lunes o martes» son los dos
      daysIn(list).forEach(d => off.add(d));
      return how + listText(daysIn(list).map(d => 'el ' + d.toLowerCase()));
    };
    // «que los viernes sea más corta»: no se puede cambiar la duración de un solo día
    each('\\b' + ONE_DAY + '(?:\\s+(?:sea|haz|hazla|quiero|la|una|el|sesion|entrenamiento|que|tengo|con))*\\s+(?:(?:mas|menos)\\s+(?:cort|larg|rapid|tiempo|ejercicios|series)[a-z]*|(?:poco|menos) tiempo)\\b', m => {
      warn('Todas las sesiones duran lo mismo. Para dejar más corta la del ' + daysIn(m[1])[0].toLowerCase() + ', quítale ejercicios en el plan.');
      return '';
    });
    const move = (from, to) => { actions.push({ type: 'moveDay', from, to }); return from + ' → ' + to.toLowerCase(); };
    const one = word => daysIn(word)[0];
    each('\\b(?:cambia|pasa|mueve)\\w*\\s+(?:lo del\\s+)?' + ONE_DAY + '\\s+(?:al?|por)\\s+' + ONE_DAY + '\\b', m => move(one(m[1]), one(m[2])));
    each('\\b' + ONE_DAY + '\\s+(?:pasalo|muevelo|cambialo|ponlo)\\s+(?:al?|por)\\s+' + ONE_DAY + '\\b', m => move(one(m[1]), one(m[2])));
    each('\\b' + ONE_DAY + '\\s+no puedo\\s*,?\\s*(?:(?:y|asi que|pasal[oa]|muevel[oa]|cambial[oa]|ponl[oa]|mejor)\\s+)+(?:al?\\s+|por\\s+)?' + ONE_DAY + '\\b', m => move(one(m[1]), one(m[2])));
    each('\\b(?:mejor\\s+)?' + ONE_DAY + '\\s+(?:en (?:vez|lugar) del?|que)\\s+' + ONE_DAY + '\\b', m => move(one(m[2]), one(m[1])));
    each('\\b' + SPORT + '(?:\\s+(?:sala|con|mi|el|equipo|todos|por|las?|tardes?|noches?|mananas?|en|al?))*\\s+(' + DAY_LIST + ')\\b', m => leave(m[1], 'Libre '));
    each('\\b(' + DAY_LIST + ')\\s+(?:(?:tengo|juego|hago|voy|al?|el|de)\\s+)*' + SPORT + '\\b', m => leave(m[1], 'Libre '));
    each('\\b(?:(?:tengo|hay)\\s+(?:clases?|trabajo|curro|turno|guardia|examen(?:es)?|academia|reunion(?:es)?|planes|lio)|trabajo|curro|estudio)\\s+(?:todos\\s+)?(' + DAY_LIST + ')\\b', m => leave(m[1], 'Libre '));
    if (off.size) each('\\b(?:asi que |por lo que |entonces )?(?:ese dia|esos dias) no(?: (?:puedo|entreno|voy))?\\b', () => '');
    each('\\b(?:quita\\w*|elimina\\w*|sin|menos|excepto|salvo|no (?:puedo|entreno|voy|quiero|tengo tiempo)(?: (?:entrenar|ir))?(?: al (?:gym|gimnasio))?|descans\\w+|libres?)\\s+(?:(?:ni|en|de|del|dia)\\s+)*(' + DAY_LIST + ')\\b', m => leave(m[1], 'Sin '));
    each('\\b(' + DAY_LIST + ')\\s+(?:no (?:puedo|entreno|voy|tengo tiempo)\\b(?!\\s+(?:hacer|con|usar))|no(?=\\s*(?:[.;,]|$|\\by\\b|\\bpero\\b))|descans\\w+|libres?\\b|trabajo\\b|tengo (?:clases?|trabajo|curro)\\b)', (m, before) => leave(m[1], 'Sin ', before));
  }

  // ---------- 3. Reparto dicho día a día ----------
  function readSessions() {
    const all = re => [...unread().matchAll(new RegExp(re, 'g'))];
    const take = (matches, label) => matches.forEach((m, i) => mark(m.index, m.index + m[0].trimEnd().length, label(m, i)));
    const spread = n => daysFor(Math.max(2, Math.min(6, n)), [...off], (profile.days || []).filter(d => !off.has(d)));
    const TOPIC = '[\\s:,=>-]*(?:(?:toca|hago|para|de|entreno|dia de|sea|es|haya)\\s+)?(' + PARTS + ')\\b';
    /** list: [{ day, parts }] con parts = lo que devuelve partsIn(). */
    const set = list => {
      const anyGroup = list.some(x => x.parts.hasGroup);
      const sessions = new Map(); // un día repetido suma sus músculos
      list.forEach(({ day, parts }) => {
        const before = sessions.get(day);
        const group = parts.group || (anyGroup && parts.muscles.join() === 'pierna' ? 'pierna' : null);
        const muscles = [...new Set([...(before ? before.muscles : []), ...parts.muscles])];
        sessions.set(day, { day, muscles, ...(group && !before ? { group } : {}), ...(parts.filled ? { filled: true } : {}) });
      });
      patch.sessions = [...sessions.values()].sort((a, b) => WEEK_DAYS.indexOf(a.day) - WEEK_DAYS.indexOf(b.day));
      patch.days = patch.sessions.map(s => s.day);
    };

    /** Sesiones que faltan. Si lo que ha pedido no es toda la semana, se llegan a llenar los días que dice o los de su ficha. */
    const gaps = (own, usual) => {
      let said = 0;
      each('\\b' + NUM + '\\s+(?:dias?|sesiones|veces)\\b' + WEEKLY, m => {
        if (toNumber(m[1]) < 2) return '';
        said = Math.min(6, toNumber(m[1]));
        return said + ' días';
      });
      const whole = own.length > 1 && ['pecho', 'espalda', 'pierna'].every(muscle => own.some(x => x.muscles.includes(muscle)));
      return restOfWeek(own, Math.max(0, (said || (whole ? 0 : usual)) - own.length));
    };

    // «lunes y jueves pecho, martes pierna» o, al revés, «pecho los lunes y pierna los jueves»
    const dayFirst = all('\\b(' + DAY_LIST + ')\\b' + TOPIC).map(m => ({ m, days: daysIn(m[1]), parts: partsIn(m[2]) }));
    const dayLast = all('\\b(' + PARTS + ')\\s+(' + DAY_LIST + ')\\b').map(m => ({ m, days: daysIn(m[2]), parts: partsIn(m[1]) }));
    const byDay = dayLast.length > dayFirst.length ? dayLast : dayFirst;
    if (byDay.length >= 2) {
      take(byDay.map(x => x.m), (m, i) => dayText(byDay[i].days) + ': ' + inPhrase(byDay[i].parts.muscles));
      const own = byDay.flatMap(x => x.days.map(day => ({ day, parts: x.parts }))), used = own.map(x => x.day);
      const others = gaps(own.map(x => x.parts), (profile.days || []).length);
      const open = [...spread(Math.min(6, used.length + others.length)), ...WEEK_DAYS].filter((d, i, list) => !used.includes(d) && !off.has(d) && list.indexOf(d) === i);
      set(own.concat(others.slice(0, open.length).map((parts, i) => ({ day: open[i], parts }))));
      return;
    }
    // «día 1 pecho y tríceps, día 2 espalda…»
    const byNumber = all('\\bdia\\s+\\d\\b' + TOPIC);
    if (byNumber.length >= 2 && byNumber.length <= 6) {
      const days = spread(byNumber.length);
      set(byNumber.map((m, i) => ({ day: days[i], parts: partsIn(m[1]) })));
      take(byNumber, (m, i) => days[i] + ': ' + inPhrase(partsIn(m[1]).muscles));
      return;
    }
    // «2 días de torso y 2 de pierna», «tren superior 2 días y pierna 2», «un día de pecho, otro de espalda y otro de
    // pierna» o «un día solo de brazos»
    const ALONE = 'solo|entero|exclusivo|dedicado|especifico|aparte';
    const before = all('\\b(' + ANY_NUM + '|otro)\\s+(?:(?:dias?|sesiones|veces|vez)\\s+(?:(?:' + ALONE + '|de|para|a)\\s+)*|de\\s+|para\\s+)(' + PARTS + ')\\b')
      .map(m => ({ m, n: m[1] === 'otro' ? 1 : toNumber(m[1]), other: m[1] === 'otro', parts: partsIn(m[2]), short: !/\b(?:dias?|sesiones|ve[cz])/.test(m[0]),
        alone: new RegExp('\\b(?:' + ALONE + ')\\b').test(m[0]) || /\b(?:pon|met|anad|sum|dedic|quiero|haya|haz)[a-z]*\s+$/.test(text.slice(0, m.index)) && toNumber(m[1]) === 1 }));
    const after = all('\\b(' + PARTS + ')\\s+' + NUM + '(?:\\s+(?:dias?|sesiones|veces|vez)\\b(?:\\s+(?:a la|por)\\s+semana)?|(?=\\s*(?:[.,;]|$|\\by\\b)))').map(m => ({ m, n: toNumber(m[2]), parts: partsIn(m[1]) }));
    const counted = [before, after].find(list => (list.length >= 2 && list.some(x => x.parts.hasGroup || x.other || x.short)) || list.some(x => x.alone));
    // «añade un día full body» no dice nada del resto de la semana: es otro día más
    const total = counted && !today && !(counted.length === 1 && counted[0].parts.group === 'completo') ? counted.reduce((n, x) => n + x.n, 0) : 0;
    if (total >= 1 && total <= 6) {
      const order = []; // por turnos: torso, pierna, torso, pierna
      for (let turn = 0; order.length < total; turn++) counted.forEach(x => { if (turn < x.n) order.push(x.parts); });
      take(counted.map(x => x.m), (m, i) => counted[i].n + (counted[i].n === 1 ? ' día de ' : ' días de ') + inPhrase(counted[i].parts.muscles));
      const extra = counted.length === 1 && /\b(?:anad|sum)[a-z]*\s+$/.test(text.slice(0, counted[0].m.index)); // «añade un día de hombro»
      const others = gaps(order, Math.min(6, Math.max(2, (profile.days || []).length || 4) + (extra ? 1 : 0)));
      const week = []; // por turnos, para que lo que ha pedido no caiga en días seguidos
      for (let i = 0; week.length < total + others.length; i++) week.push(...[order[i], others[i]].filter(Boolean));
      const days = spread(week.length);
      set(week.map((parts, i) => ({ day: days[i], parts })));
      return;
    }
    // «pecho-tríceps, espalda-bíceps y pierna», «pecho y tríceps, espalda y bíceps, pierna», «torso, pierna, torso, pierna»
    // o tantos músculos como días: «5 días: pecho, espalda, pierna, hombro y brazo»
    const TIGHT = '\\s*[-+/]\\s*|\\s+con\\s+';
    const [run] = all('\\b' + PART + '(?:(?:' + TIGHT + '|\\s*[,;]\\s*(?:y\\s+)?|\\s+y\\s+)' + PART + '){2,}\\b');
    if (!run || MORE.test(text.slice(0, run.index))) return; // «más hombro y brazo, torso y pierna» no son dos sesiones
    const tight = new RegExp(PART + '(?:' + TIGHT + ')' + PART).test(run[0]);
    const count = text.match(new RegExp('\\b' + NUM + '\\s+(?:dias?|sesiones)\\b'));
    const one = run[0].split(/\s*[,;]\s*(?:y\s+)?|\s+y\s+/);
    const oneADay = !!count && one.length === toNumber(count[1]) && (one.length >= 4 || /:\s*$/.test(text.slice(0, run.index)));
    const pieces = (tight || oneADay ? one : run[0].split(/\s*[,;]\s*(?:y\s+)?/)).map(partsIn);
    const pairs = run[0].split(/[,;]/).filter(x => /\sy\s/.test(x.trim())).length;
    const repeated = pieces.some((x, i) => x.group && pieces.findIndex(y => y.group === x.group) !== i);
    if (!(tight || pairs >= 2 || repeated || oneADay) || pieces.length < 2 || pieces.length > 6) return;
    const days = spread(pieces.length);
    set(pieces.map((parts, i) => ({ day: days[i], parts })));
    take([run], () => pieces.length + ' sesiones a tu gusto');
  }

  // ---------- 4. Ejercicios ----------
  /** «Barra de dominadas» es material, no que quiera hacer dominadas: se lee antes que los ejercicios. */
  function readExtras() {
    each('\\bbarra (?:de dominadas|fija|de puerta)\\b', (m, before) => {
      if (NO.test(before)) return 'Sin barra de dominadas';
      addTo('have', ['Barra de dominadas']);
      return 'Con barra de dominadas';
    }, true);
    each('\\b(?:tengo|con|unas) paralelas\\b', () => { addTo('have', ['Paralelas']); return 'Con paralelas'; });
  }
  /** «Press militar con mancuernas», «aperturas en polea»: el del mismo tipo que se hace con ese material. */
  function withGear(x) {
    const gear = text.slice(x.end).match(/^\s+(?:con|en)\s+(?:(?:las?|el|una?)\s+)?(mancuerna|maquina|barra|polea)s?\b(?! de dominadas)/);
    if (!gear) return x;
    const equipment = GEAR_NAMES[gear[1]], own = exercises.filter(e => x.ids.includes(String(e.id)));
    const alike = e => own.some(o => o === e || (o.muscle === e.muscle && o.pattern === e.pattern && o.zone === e.zone));
    const fits = [own, exercises.filter(alike)].map(list => list.filter(e => e.equipment === equipment)).find(list => list.length);
    return { ...x, end: x.end + gear[0].length, ...(fits ? { ids: fits.map(e => String(e.id)), exact: null } : {}) };
  }
  function readExercises() {
    // «cambia los ejercicios de pecho»: otros para el mismo músculo
    each('\\b(?:(?:cambi|vari)\\w+\\s+(?:(?:todos|los|mis)\\s+)*|otr[oa]s\\s+|distint[oa]s\\s+)ejercicios\\s+(?:distintos\\s+)?(?:de|para)\\s+(?:(?:el|la|los|las)\\s+)?(' + PARTS + ')\\b', m => {
      actions.push({ type: 'swap', muscles: partsIn(m[1]).muscles, from: [], all: true });
      return 'Otros ejercicios de ' + inPhrase(partsIn(m[1]).muscles);
    });
    // «los tres básicos»: se apuntan al final, como si los hubiera nombrado
    const basics = [];
    each('\\b(?:los |las )?(?:tres|3) (?:grandes|basicos)\\b', m => {
      const { full } = namesOf(exercises);
      const ids = ['press banca', 'sentadilla con barra', 'peso muerto'].map(name => full.get(name.split(' ').map(stem).join(' '))).filter(Boolean);
      basics.push(...ids.map(id => ({ start: m.index, end: m.index + m[0].length, ids: [id], exact: id })));
      return 'Con press banca, sentadilla y peso muerto';
    });
    // Series y repeticiones fijas: «abdominales 3x20», «press banca 5x5»
    const SCHEME = '(\\d)\\s*(?:x|×|series de|por)\\s*(\\d{1,3})';
    each('\\b(' + MUSCLE + ')\\s*(?:de\\s+|a\\s+)?' + SCHEME, m => {
      const scheme = { sets: Number(m[2]), reps: Number(m[3]) };
      musclesFrom(m[1]).forEach(k => { patch.fixed = { ...patch.fixed, [k]: scheme }; });
      return MUSCLES[musclesFrom(m[1])[0]] + ' ' + scheme.sets + '×' + scheme.reps;
    });
    // «4x10 en todo», «4 series en todos los ejercicios», «series de 8 a 12 repeticiones»
    const ALL = '(?:todos los ejercicios|todos|todo|cada ejercicio|cada uno)', TO_ALL = '(?:\\s+(?:en|a|de|para|por)\\s+' + ALL + ')';
    const every = (scheme, label) => { patch.fixed = { ...patch.fixed, ...Object.fromEntries(MUSCLE_KEYS.map(k => [k, scheme])) }; return label; };
    // «4x8 en los básicos y 3x12 en el resto»: por tipo de ejercicio
    const KINDS = [['compuesto', '(?:los |ejercicios )*(?:basicos|compuestos|grandes|multiarticulares)', 'los básicos'], ['aislamiento', '(?:el resto|lo demas|los demas|(?:los )?accesorios|(?:los )?(?:de )?aislamiento)', 'el resto']];
    KINDS.forEach(([kind, words, label]) => each('\\b(?:' + SCHEME + '|(\\d) series|series de (\\d{1,2}))\\s+(?:en|para|a)\\s+' + words + '\\b', m => {
      const scheme = { ...(m[1] || m[3] ? { sets: Number(m[1] || m[3]) } : {}), ...(m[2] || m[4] ? { reps: Number(m[2] || m[4]) } : {}) };
      patch.fixed = { ...patch.fixed, [kind]: scheme };
      return label.replace(/^./, c => c.toUpperCase()) + ': ' + [scheme.sets && scheme.sets + (scheme.sets === 1 ? ' serie' : ' series'), scheme.reps && scheme.reps + ' repeticiones'].filter(Boolean).join(' de ');
    }));
    each('\\b(?:' + SCHEME + TO_ALL + '|' + ALL + '\\s+(?:(?:a|en|de|con)\\s+)?' + SCHEME + ')\\b', m => {
      const sets = Number(m[1] || m[3]), reps = Number(m[2] || m[4]);
      return every({ sets, reps }, 'Todo a ' + sets + '×' + reps);
    });
    each('\\b(\\d) series' + TO_ALL + '\\b', m => every({ sets: Number(m[1]) }, m[1] + ' series de todo'));
    each('\\b(?:(?:series|rangos?)\\s+(?:de\\s+)?|entre\\s+)?(\\d{1,2})\\s*(?:-|a|y)\\s*(\\d{1,2})\\s*(?:repeticiones|reps?)\\b' + TO_ALL + '?|\\b(?:series|rangos?) de (\\d{1,2})\\s*(?:-|a)\\s*(\\d{1,2})\\b', m => {
      const from = Number(m[1] || m[3]), to = Number(m[2] || m[4]);
      return from < to ? every({ reps: from, repsMax: to }, 'De ' + from + ' a ' + to + ' repeticiones') : null;
    });
    each('\\b(\\d{1,2})\\s*(?:repeticiones|reps?)' + TO_ALL + '\\b', m => every({ reps: Number(m[1]) }, m[1] + ' repeticiones en todo'));
    // Los que se niegan (delante, detrás o porque duelen) se vetan, también en una enumeración
    const SETS = new RegExp('^\\s*(?:a\\s+|de\\s+)?' + SCHEME);
    named.push(...findExercises(text, exercises).filter(x => free(x.start, x.end)).map(withGear));
    named.forEach(x => { x.scheme = text.slice(x.end).match(SETS); });
    const between = i => (i > 0 ? text.slice(named[i - 1].end, named[i].start) : null);
    named.forEach((x, i) => {
      const before = text.slice(0, x.start), phrase = phraseAt(text, x.start, x.end);
      x.after = NO_AFTER.test(text.slice(x.end));
      const glued = i > 0 && named[i - 1].no && LIST_GLUE.test(between(i));
      x.no = x.after || NO.test(before) || DISLIKE.test(before) || (!x.scheme && (hurtsHere(text, x.start, x.end) || glued));
      x.drop = /\b(?:quit|elimin|sac|borr)[a-z]*\s+(?:(?:el|la|los|las)\s+)?$/.test(before) || (glued && named[i - 1].drop); // «quita la sentadilla y el remo»
      x.unsure = !x.no && /\b(?:nunca he|aun no|todavia no|no (?:llego|consigo|me salen?|soy capaz)|problemas?)\b/.test(phrase); // «nunca he hecho peso muerto»: ni se pone ni se quita
    });
    // «zancadas y prensa no» son las dos; «quiero zancadas, la prensa no», solo la prensa
    for (let i = named.length - 1; i > 0; i--) if (named[i].after && LIST_GLUE.test(between(i)) && !WISH.test(text.slice(0, named[i - 1].start))) Object.assign(named[i - 1], { no: true, after: true });
    // «press banca, sentadilla y peso muerto 5x5»: las series son para los tres
    for (let i = named.length - 1; i > 0; i--) if (named[i].scheme && !named[i - 1].scheme && (named[i].shared || /\by\b/.test(between(i))) && LIST_GLUE.test(between(i))) Object.assign(named[i - 1], { scheme: named[i].scheme, shared: true });

    const change = text.match(CHANGE);
    named.forEach((x, i) => {
      const insteadOf = i > 0 && !named[i - 1].no && /^\s*(?:,\s*)?en (?:vez|lugar) del?\s+(?:(?:el|la|los|las)\s+)*$/.test(between(i));
      if (insteadOf) x.replacedBy = named[i - 1];                                         // «prensa en vez de sentadilla»
      else if (i > 0 && change && /^\s*(?:por|con|a)\s+(?:(?:el|la|los|las|un|una)\s+)*$/.test(between(i))) named[i - 1].replacedBy = x; // «cambia la sentadilla por prensa»
      const names = original.slice(x.start, x.end).toLowerCase();
      asked.push(...x.ids);
      x.hit = mark(withSign(x.start), x.scheme && !x.shared ? x.end + x.scheme[0].length : x.end, x.no ? 'Sin ' + names : x.unsure ? '' : 'Con ' + names);
    });
    // El material de un cambio es solo para ese ejercicio: no es que prefiera máquinas en todo el plan
    named.forEach(x => {
      const gear = change && !x.no && !x.replacedBy && text.slice(x.end).match(TO_GEAR);
      if (!gear || !free(x.end, x.end + gear[0].length)) return;
      x.gear = GEAR_NAMES[gear[1]];
      x.hit.end = x.end + gear[0].length;
    });
    named.push(...basics);
    // Unas series sueltas, «…, 5x5», son para los ejercicios que ha pedido
    const wanted = named.filter(x => !x.no && !x.unsure && !x.scheme);
    if (wanted.length) each('\\b' + SCHEME + '\\b', m => {
      wanted.forEach(x => { x.scheme = m; });
      return m[1] + '×' + m[2] + ' en lo que has pedido';
    });
    else each('\\b' + SCHEME + '\\b', m => every({ sets: Number(m[1]), reps: Number(m[2]) }, 'Todo a ' + m[1] + '×' + m[2]));
  }

  /**
   * Al final, con el material y las molestias ya leídos, se decide qué ejercicio es cada uno («press banca» con
   * mancuernas es otro) y si se pone, se quita o se cambia. Lo que no puede ser se dice, en vez de callarlo.
   */
  function settleExercises() {
    // «Las sentadillas» y «los press» son todos los del plan; «el press», uno
    const isPlural = x => /\bl[oa]s\s+$/.test(text.slice(0, x.start)) || /^(?!press\b)[a-zñ]+s\b/.test(text.slice(x.start));
    const wanted = named.filter(x => !x.no && !x.unsure);
    // «sin press banca, pero con press banca con mancuernas»: gana el nombre más concreto; si es el mismo, el «sin»
    const saved = (x, id) => wanted.some(y => y.ids.length < x.ids.length && y.ids.includes(id));
    named.filter(x => x.no).forEach(x => {
      addTo('exclude', x.ids.filter(id => !saved(x, id)));
      if (x.generic && x.drop) dropped.push({ ids: x.ids, all: isPlural(x) });
    });
    const now = { ...profile, ...patch, place: patch.place || profile.place || 'gimnasio' };
    wanted.forEach(x => { x.id = bestOf(x, exercises, now); }); // «sentadilla» → la que mejor encaja con su material
    const polite = /\b(?:pued\w+|podri\w+|pon\w*|hac\w+|haz\w*|quit\w+|cambi\w+|anad\w+|met\w+|dame)\b/.test(text); // «¿me puedes cambiar…?» es una orden
    if (/\bpor que\b|\bpara que\b|\bque (?:es|son|ejercicio es|trabaja|hace)\b|\bcomo se hacen?\b|\bexplica\w*|\bcuant[oa]s? (?!mas|menos)/.test(text) || (text.includes('?') && !polite)) {
      actions.push({ type: 'why', ids: wanted.flatMap(x => x.ids), muscles: partsIn(text).muscles });
      return;
    }
    const possible = x => {
      const reason = whyNot(exercises.find(e => String(e.id) === x.id), now);
      if (!reason) return true;
      warn(reason);
      if (hits.includes(x.hit)) hits.splice(hits.indexOf(x.hit), 1);
      return false;
    };
    wanted.forEach(x => {
      if (named.some(y => y.replacedBy === x)) return; // ya va en su cambio
      const swap = { type: 'swap', from: x.ids, exact: x.exact, generic: x.generic, all: isPlural(x) };
      if (x.replacedBy && x.replacedBy.id) {
        if (possible(x.replacedBy)) actions.push({ ...swap, to: x.replacedBy.id });
      } else if (x.gear) actions.push({ ...swap, equipment: x.gear });
      else if (wantsChange(text.slice(0, x.start))) actions.push(swap);
      else if (!(patch.exclude || []).includes(x.id) && possible(x)) {
        addTo('include', [x.id]);
        if (x.scheme) patch.fixed = { ...patch.fixed, [x.id]: { sets: Number(x.scheme[1]), reps: Number(x.scheme[2]) } };
      }
    });
  }

  // ---------- 5. Descanso entre series y tiempo por sesión ----------
  /** «Descansos de 90 segundos», «descansar menos». Los días de descanso son otra cosa. */
  function readRest() {
    const TIME = '(?:(\\d{1,3}|un|medio|dos|tres)\\s*)?\\b(minutos?|min|seg(?:undos?)?|s)\\b( y medio)?', BETWEEN = '(?:\\s+entre series)?';
    const set = (m, before, after) => {
      const seconds = ((m[1] === 'medio' ? 0.5 : toNumber(m[1] || 'un')) + (m[3] ? 0.5 : 0)) * (m[2].startsWith('m') ? 60 : 1);
      if (!(seconds >= 15 && seconds <= 420)) return null;
      if (/^\s+(?:en|para|con)\s+(?!todo)/.test(after)) { warn('El descanso se cambia en todo el plan o, si es solo en unos ejercicios, pulsándolos en el plan.'); return ''; }
      patch.rest = seconds;
      return 'Descansos de ' + (seconds % 60 ? seconds + ' segundos' : seconds / 60 + ' min');
    };
    each('\\bdescans\\w+' + BETWEEN + '\\s+(?:(?:solo|de|unos|como mucho|maximo)\\s+)*' + TIME + BETWEEN, set);
    each('\\b' + TIME + '\\s+(?:de\\s+)?descanso\\b' + BETWEEN, set);
    each('\\b(?:(?:menos|poco) descanso|descans\\w+\\s+(?:menos|poco|(?:mas |muy )?(?:cort|rapid)[oa]s?))\\b' + BETWEEN, () => { patch.rest = 'corto'; return 'Descansos más cortos'; });
    each('\\b(?:mas descanso|descans[oa]s?\\s+(?:mas |muy )?larg[oa]s?|descansar (?:mas|bien)(?= entre series))\\b' + BETWEEN, () => { patch.rest = 'largo'; return 'Descansos más largos'; });
  }
  function readTime() {
    const times = [];
    const setTime = minutes => {
      if (!(minutes >= 15 && minutes <= 300)) return null;
      times.push(Math.max(30, Math.min(180, Math.floor(minutes / 5) * 5)));
      return timeText(times[times.length - 1]);
    };
    const HOUR = '(?:h|horas?|horitas?)\\b', MIN = '(?:min(?:utos?|utitos?|s)?\\b|\')';
    // Los minutos de cardio, de descanso o de hace un rato no son lo que dura la sesión
    const other = (before, after) => /(?:cardio|calentamiento|descans\w+|hace|duermo|trabajo|cada|a las|sobre las|hasta las)\s*(?:de\s*)?$/.test(before) || /^\s*(?:de (?:cardio|calentamiento|descanso|estira\w+|abdominales|cinta|bici|eliptica|comba)|entre)\b/.test(after);
    each('\\b\\d{1,3}\\s*' + MIN + '(?=\\s+de (?:cardio|calentamiento|descanso|estira\\w+|abdominales|cinta|bici|eliptica|comba)\\b)', () => ''); // «una hora y 20 min de cardio»
    const time = (source, minutes) => each(source, (m, before, after) => (other(before, after) ? '' : setTime(minutes(m))));

    each('\\b(?:(\\d{1,3})\\s*' + MIN + '|(media hora)|(?:un )?(cuarto de hora)|una hora)\\s+(mas|menos)\\b(?! o menos)', m => {
      const by = m[1] ? Number(m[1]) : m[2] ? 30 : m[3] ? 15 : 60;
      actions.push({ type: m[4] === 'mas' ? 'longer' : 'shorter', by });
      return timeText(by) + (m[4] === 'mas' ? ' más' : ' menos');
    });
    // «de 18:00 a 19:30» o «de 7 a 8 de la tarde»
    each('\\b(?:de|desde las|entre las)\\s+(?:las\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(?:a|hasta|y)\\s+(?:las\\s+)?(\\d{1,2})(?::(\\d{2}))?(\\s*(?:h|horas)?(?:\\s+de la (?:manana|tarde|noche)))?\\b', m => {
      const minutes = (Number(m[3]) - Number(m[1])) * 60 + Number(m[4] || 0) - Number(m[2] || 0);
      return m[2] || m[4] || m[5] ? setTime(minutes) : null;
    });
    time('\\btres cuartos de hora\\b', () => 45);
    time('\\bmedia hor(?:a|ita)\\b', () => 30);
    time('\\b(\\d)\\s*[:.,h]\\s*(10|15|20|30|40|45|50)\\s*(?:' + HOUR + ')', m => Number(m[1]) * 60 + Number(m[2])); // «1:30 h», «1.15 horas»
    time('\\b(\\d+(?:[.,]\\d+)?|una|dos|tres)\\s*' + HOUR + '(?:\\s*(?:y\\s+)?(media|cuarto|\\d{2}(?!\\d|\\s*(?:dias?|veces|sesiones|kg|kilos|anos|cm)))(?:\\s*(?:min\\w*|m\\b))?)?', m => toNumber(m[1]) * 60 + (m[2] === 'media' ? 30 : m[2] === 'cuarto' ? 15 : Number(m[2] || 0)));
    time('\\b(\\d)h(\\d{2})\\b', m => Number(m[1]) * 60 + Number(m[2]));
    time('\\bhora y (media|cuarto|\\d{2})\\b', m => 60 + (m[1] === 'media' ? 30 : m[1] === 'cuarto' ? 15 : Number(m[1])));
    time('\\b(?:\\d{2,3}\\s*(?:a|-|o|y)\\s*)?(\\d{2,3})\\s*' + MIN, m => Number(m[1])); // de «45 a 60 minutos» vale el máximo
    time('\\b(?:poco tiempo|no tengo (?:mucho |casi )?tiempo|con prisas?|voy justo de tiempo|algo rapido|rapidit[oa]|que no sea (?:muy )?larg[oa]|(?:rutinas?|sesion(?:es)?|entrenamientos?) (?:muy )?(?:cort|rapid)[oa]s?)\\b', () => times[0] || 45);
    if (!times.length) return;
    patch.minutes = Math.min(...times);
    if (new Set(times).size > 1) warn('Todas las sesiones duran lo mismo: he puesto ' + timeText(patch.minutes) + '.');
  }

  // ---------- 6. Reparto y días ----------
  function readSplit() {
    const setSplit = (split, label) => (m, before, after) => {
      if (today && split === 'completo') { more.push('pecho', 'espalda', 'pierna'); return label; }
      if (denied(before, after)) return ''; // «no quiero cuerpo completo»: se queda el que mejor encaje de los demás
      if (!patch.sessions) patch.split = split;
      return label;
    };
    each('\\b(?:cuerpo completo|full ?body)\\b', setSplit('completo', 'Cuerpo completo'));
    each('\\b(?:torso\\s*(?:y|/|-)?\\s*piernas?|upper\\s*(?:/|-)?\\s*lower)\\b', setSplit('torso-pierna', 'Torso y pierna'));
    each('\\b(?:empujes?,?\\s*(?:/|-)?\\s*tir(?:on|ones)(?:\\s*(?:,|y|/|-)?\\s*piernas?)?|push\\s*(?:/|-)?\\s*pull(?:\\s*(?:/|-)?\\s*legs?)?|ppl)\\b', setSplit('ppl', 'Empuje, tirón y pierna'));
    each('\\b(?:por musculos|(?:un )?musculo (?:por|al) dia|weider|por grupos musculares)\\b', setSplit('musculos', 'Por músculos'));
  }
  // «pecho y espalda 2 veces por semana», «dos días de pierna»: cuántos días sale ese músculo, no cuántos entrena.
  // En «sin pierna, pecho 2 veces» o «más hombro, pecho 2 veces» el signo es solo del primero
  function often(list, n, before = '', words = '', name = inPhrase(list)) {
    const wished = MORE.test(before) && !/,\s*$/.test(before);
    if (/\bno quiero\s+(?:(?:hacer|entrenar|tocar|el|la|los|las)\s+)*$/.test(before) && n > 1) n = n === EVERY ? 2 : n - 1; // «no quiero pierna dos veces»
    else if (LESS.test(before) || (wished && words.includes(','))) return NEXT;
    if (wished) {
      more.push(...list);
      const zones = [...words.matchAll(new RegExp('\\b' + MUSCLE + '\\b', 'g'))].map(m => zoneFrom(m[0])).filter(Boolean);
      if (zones.length) addTo('focus', zones);
    }
    if (today) return '';
    patch.freq = { ...patch.freq, ...Object.fromEntries(list.map(m => [m, Math.max(1, Math.min(EVERY, n))])) };
    return name.replace(/^./, c => c.toUpperCase()) + (n === EVERY ? ', todos los días' : ', ' + n + (n === 1 ? ' día' : ' días') + ' por semana');
  }
  /** «Abdominales todos los días». Va antes que el reparto: en «un día solo de brazos, abdominales todos los días» son dos cosas. */
  function readEveryDay() {
    const DAILY = '(?:(?:en|a|al final de)\\s+)?(?:todos los (?:dias|entrenamientos)|cada (?:dia|sesion|entrenamiento)|a diario|todas las sesiones)';
    each('\\b(' + PART + ')\\s+' + DAILY + '\\b', (m, before) => often(partsIn(m[1]).muscles, EVERY, before));
    each('\\b' + DAILY + '\\s+(?:(?:quiero|hacer|algo de|un poco de)\\s+)*(' + PART + ')\\b', (m, before) => (/\b(?:entren\w+|voy|puedo(?: ir)?)\s+$/.test(before) ? null : often(partsIn(m[1]).muscles, EVERY)));
  }
  /** Cuántos días sale un músculo y qué día cae su sesión: «abdominales todos los días», «pierna el viernes». */
  function readOften() {
    /** La sesión que más trabaja esos músculos, a ese día (o al primero de la semana). not: ese día, no. */
    const place = (muscles, to, not = false) => {
      actions.push({ type: 'place', muscles, to, not });
      if (today) more.push(...muscles); // en una sesión suelta, además tiene que estar
      return inPhrase(muscles).replace(/^./, c => c.toUpperCase()) + (to ? ', el ' + to.toLowerCase() : today ? ', lo primero' : ', al principio de la semana') + (not ? ' no' : '');
    };
    const LEAST = '(?:(?:solo|al menos|(?:como )?minimo)\\s+)?';
    each('\\b(?:cada|todos los) (?:musculos?|grupos?(?: muscular(?:es)?)?)\\s+' + NUM + '\\s+(?:veces|vez|dias?)\\b' + WEEKLY + '|\\bfrecuencia\\s+(?:de\\s+)?' + NUM + '\\b', m => often(['pecho', 'espalda', 'pierna', 'hombro'], toNumber(m[1] || m[2]), '', '', 'cada músculo'));
    each('\\b(' + PARTS + ')\\s+' + LEAST + NUM + '\\s+(?:veces|vez|dias?|sesiones)\\b' + WEEKLY, (m, before) => often(partsIn(m[1]).muscles, toNumber(m[2]), before, m[1]));
    each('\\b' + LEAST + NUM + '\\s+(?:(?:dias?|sesiones)\\s+de|veces|vez)\\s+(?:(?:el|la|los|las)\\s+)?(' + PARTS + ')\\b', m => often(partsIn(m[2]).muscles, toNumber(m[1])));

    if (patch.freq) each('\\b(' + PARTS + ')\\s+' + LEAST + NUM + '(?=\\s*(?:[.,;]|$|\\by\\b))', (m, before) => often(partsIn(m[1]).muscles, toNumber(m[2]), before, m[1])); // «pecho dos días y pierna uno»

    // «Pecho los lunes y jueves» son dos días de pecho; «pierna el viernes», que esa sesión caiga ese día
    each('\\b(' + PARTS + ')\\s+(' + DAY_LIST + ')\\b', (m, before) => {
      const { muscles } = partsIn(m[1]), days = daysIn(m[2]);
      if (days.length > 1) return often(muscles, days.length, before, m[1]);
      return today || MORE.test(before) ? null : place(muscles, days[0], NO.test(before));
    }, true);
    each('\\b(' + DAY_LIST + ')\\s*[,:]?\\s*(?:(?:quiero|mejor|siempre|solo|hago|hacer|haz|toca|pon|sea|con|de|para|entrenar|(no(?: (?:quiero|toca))?|sin|nada de))\\s+)*(' + PARTS + ')\\b', (m, before, after) => {
      const { muscles } = partsIn(m[3]), days = daysIn(m[1]);
      if (today || LESS.test(before) || (days.length > 1 && /^[^a-z]*[,:]/.test(m[0].slice(m[1].length)))) return null; // «lunes y jueves, pecho y espalda»: días y músculos
      return days.length > 1 ? often(muscles, days.length) : place(muscles, days[0], !!m[2] || NO_AFTER.test(after));
    });
    each('\\b(?:empez\\w+|empiez\\w+|primero)\\s+(?:(?:la semana|con|por|de|el|la|los|las)\\s+)*(' + PARTS + ')\\b|\\b(' + PARTS + ')\\s+(?:primero|al principio|lo primero)\\b', m =>
      place(partsIn(m[1] || m[2]).muscles, null));

  }
  function readDays() {
    let count = 0, listed = [];
    each('\\b(?:un dia menos|quita(?:me)? un dia)\\b', () => { actions.push({ type: 'fewerDays' }); return 'Un día menos'; });
    each('\\b(?:un dia mas(?! tarde)|(?:anade|pon|suma|mete)\\w* (?:otro|un) dia(?: mas)?|otro dia(?=\\s+(?:de|para)\\s))\\b', () => { actions.push({ type: 'moreDays' }); return 'Un día más'; });
    const join = list => { daysIn(list).forEach(d => plus.add(d)); return 'También ' + listText(daysIn(list).map(d => 'el ' + d.toLowerCase())); };
    each('\\b(?:(?:anad|sum|met|inclu)\\w+|pon(?:me|le)?|tambien(?: (?:puedo|entreno|voy))?|ademas(?=\\s+(?:el|los|tambien)\\b))\\s+(?:tambien\\s+)?(' + DAY_LIST + ')\\b', m => join(m[1]));
    each('\\b(' + DAY_LIST + ')\\s+tambien\\b', m => join(m[1]));

    each('\\b(?:de )?' + ONE_DAY + ' a ' + ONE_DAY + '\\b', m => {
      const [a, b] = [m[1], m[2]].map(d => WEEK_DAYS.indexOf(daysIn(d)[0]));
      if (b <= a) return null;
      listed = WEEK_DAYS.slice(a, b + 1);
      return 'De ' + WEEK_DAYS[a].toLowerCase() + ' a ' + WEEK_DAYS[b].toLowerCase();
    });
    each('\\b(?:todos los dias|cada dia|a diario)\\b', (m, before) => {
      if (/\b(?:horas?|media|cuarto|min\w*|\dh?)\s+$/.test(before)) return ''; // «una hora cada día» es lo que dura
      listed = off.size ? WEEK_DAYS : DAYS_FOR[6];
      return 'Todos los días';
    });
    let weekdays = false;
    each('\\bentre semana\\b', () => { weekdays = true; off.add('Sábado').add('Domingo'); return 'Entre semana'; });
    each('\\b(?:un dia si y (?:otro|uno) no|dias alternos|cada dos dias)\\b', () => { count = 3; return 'Días alternos'; });
    // «3 o 4 días»: el plan se hace para los que seguro que puede
    each('\\b(?:entre\\s+)?' + NUM + '\\s*(?:(?:o|u|y|a|-)\\s*' + ANY_NUM + '\\s*)?(?:dias?|sesiones|veces|entrenos|entrenamientos)\\b(?!\\s*(?:de descanso|sin (?:entrenar|ir|pisar|hacer)|seguidos))' + WEEKLY, (m, before) => {
      if (/(?:hace|llevo|cada|descans\w+|despues de|dentro de)\s*$/.test(before)) return null;
      if (toNumber(m[1]) === 1 && !/\bsemana$/.test(m[0]) && !/\b(?:solo|voy|entreno|puedo(?: ir)?)\s+$/.test(before)) return null; // «un día más tarde»
      count = Math.max(2, Math.min(6, toNumber(m[1])));
      return count + ' días';
    });
    const alone = [];
    each('\\b(' + DAY_LIST + ')\\b', (m, before) => {
      const days = daysIn(m[1]);
      // «press banca los lunes» no dice qué días entrena
      if (days.length === 1 && (named.some(x => x.end === before.trimEnd().length) || new RegExp('\\b(?:' + MUSCLE + '|cardio)\\s+$').test(before))) {
        warn('No sé dejar algo fijo para el ' + days[0].toLowerCase() + ': muévelo de día en el plan.');
        return '';
      }
      alone.push(...days);
      return dayText(days);
    });
    if (!listed.length) listed = alone;

    const own = WEEK_DAYS.filter(d => (profile.days || []).includes(d) && !off.has(d));
    const can = WEEK_DAYS.filter(d => (listed.includes(d) || plus.has(d)) && !off.has(d));
    if (can.length && (listed.length > 1 || (listed.length && !count))) patch.days = count && count < can.length ? daysFor(count, WEEK_DAYS.filter(d => !can.includes(d))) : can.slice(0, 6);
    else if (count) {
      // «3 días y añade el sábado»: el sábado ocupa el sitio del más cercano
      const days = [...daysFor(count, [...off], own)];
      [...plus].filter(d => !off.has(d) && !days.includes(d)).forEach(d => days.sort((a, b) => far(a, d) - far(b, d)).splice(0, 1, d));
      patch.days = WEEK_DAYS.filter(d => days.includes(d));
    }
    else if (weekdays && own.length < 2) patch.days = DAYS_FOR[5];
    else {
      off.forEach(day => actions.push({ type: 'removeDay', day }));
      plus.forEach(day => actions.push({ type: 'addDay', day }));
    }
  }

  // ---------- 7. Tu cuerpo ----------
  function readBody() {
    const setWeight = value => { if (value < 30 || value > 250) return null; patch.weight = value; return String(value).replace('.', ',') + ' kg'; };
    const setHeight = value => { if (value < 120 || value > 230) return null; patch.height = value; return value + ' cm'; };
    const KG = '(\\d{2,3}(?:[.,]\\d)?)\\s*(?:kg|kilos?)';
    // «75 kg y 180 cm»: un peso suelto solo es el tuyo si va con la altura
    each('\\b' + KG + '(?=\\s*(?:,|y|/|-)?\\s*(?:mido\\b|1\\d{2}\\s*cm|1[.,]\\d{2}))', m => setWeight(toNumber(m[1])));
    each('\\bpeso\\s*:?\\s*(?:unos\\s+|sobre\\s+|casi\\s+)?(\\d{2,3}(?:[.,]\\d)?)(?:\\s*(?:kg|kilos?)\\b)?|\\b' + KG + ' de peso\\b', m => setWeight(toNumber(m[1] || m[2])));
    each('\\b(?:mido|altura(?: de)?|estatura)\\s*:?\\s*(\\d)\\s*[.,\']?\\s*(\\d{2})(?:\\s*(?:m|cm|metros?)\\b)?|\\b(1\\d{2})\\s*cm\\b|\\b(1)[.,](\\d{2})\\s*(?:m|metros?)\\b', m => setHeight(Number(m[3] || (m[1] || m[4]) + (m[2] || m[5]))));
  }

  // ---------- 8. Nivel ----------
  function readLevel() {
    const LEVEL = { principiante: 'Principiante', intermedio: 'Intermedio', avanzado: 'Avanzado' };
    const setLevel = level => { patch.level = level; return LEVEL[level]; };
    const SPAN = '(?:ya\\s+)?(mas de\\s+)?(?:casi\\s+|unos?\\s+)?' + NUM + '\\s*(mes(?:es)?|anos?)';
    const byTime = m => {
      const months = toNumber(m[2]) * (m[3].startsWith('m') ? 1 : 12) + (m[1] ? 1 : 0);
      return setLevel(m[4] || months < 6 ? 'principiante' : months <= 24 ? 'intermedio' : 'avanzado');
    };
    each('\\b(?:llevo|tras|(?:entreno|voy al (?:gym|gimnasio)) desde hace|empece hace)\\s+' + SPAN + '(\\s+(?:sin entrenar|parad\\w+))?', byTime);
    each('\\bhace\\s+' + SPAN + '()\\s+que\\s+(?:entreno|voy|empece)\\b', byTime);
    each('\\bhace\\s+' + SPAN + '\\s+que\\s+no\\s+(?:entreno|voy|piso|hago nada)\\b', () => setLevel('principiante'));
    each('\\b(?:tengo\\s+)?' + SPAN + '()\\s+(?:de experiencia|entrenando)\\b', byTime);
    each('\\b(?:principiantes?|novat[oa]s?|(?:soy|estoy) nuev[oa]|empez\\w+|empiezo|empece|(?:es )?mi primera vez|nunca he (?:entrenado|ido)(?: al (?:gym|gimnasio))?|desde cero|vuel\\w+ a entrenar|volver a entrenar|(?:despues|tras) (?:de )?un paron)\\b', () => setLevel('principiante'));
    each('\\bintermedi[oa]s?\\b', () => setLevel('intermedio'));
    each('\\b(?:avanzad[oa]s?|expert[oa]s?)\\b', () => setLevel('avanzado'));
  }

  // ---------- 9. Material ----------
  function readEquipment() {
    const GEAR = '(?:barras?|poleas?|maquinas?|mancuernas)\\b(?! de dominadas)';
    const GEARS = '(?:(?:las?|los|el)\\s+)?' + GEAR + '(?:\\s*(?:,|\\by\\b|\\bni\\b|\\bo\\b)\\s*(?:(?:ni|las?|los|el)\\s+)*' + GEAR + ')*';
    const NO_GEAR = '\\b(?:sin|nada de|(?:quit|elimin)\\w+(?: tod[oa]s)?|no (?:quiero|tengo|tenemos|tienen?|hay|uses?|puedo usar|me gustan?)|odio|evita\\w*)\\s+(?:(?:usar|ejercicios (?:de|con))\\s+)?' + GEARS;
    each(NO_GEAR + '|\\b' + GEARS + '\\s+no(?: (?:me gustan?|(?:las? )?quiero))?(?=\\s*(?:[.,;]|$|\\by\\b|\\bpero\\b))', m => {
      const names = [...m[0].matchAll(/barra|polea|maquina|mancuerna/g)].map(x => x[0]);
      names.forEach(n => addTo('noEquipment', { barra: ['Barra', 'Barra Z'], polea: ['Polea'], maquina: ['Máquina'], mancuerna: ['Mancuernas'] }[n]));
      return 'Sin ' + listText(names.map(n => ({ barra: 'barra', polea: 'poleas', maquina: 'máquinas', mancuerna: 'mancuernas' }[n])));
    });
    if (/\bcasa\b|\bgaraje\b/.test(text)) each('\\b(?:barra(?: olimpica)? y discos|discos y barra|barra olimpica|rack|jaula)\\b', () => {
      patch.place = 'gimnasio';
      addTo('noEquipment', ['Máquina', 'Polea']);
      return 'Barra en casa, sin máquinas';
    });
    const place = (id, label) => { if (patch.place) return ''; patch.place = id; return label; };
    const gym = /\b(?:gimnasio|gym)\b/.test(text), SOME = '(?:(?:un par de|unas|mis|dos|\\d+)\\s+)?';
    each('\\b(?:prefiero|mejor)\\s+(?:con\\s+|las\\s+)?mancuernas(?:\\s+(?:a|que|antes que|en vez de)\\s+(?:(?:la|las)\\s+)?(?:barras?|maquinas?|poleas?))?\\b', () => { patch.prefer = 'mancuernas'; return 'Mejor mancuernas'; });
    each('\\b(?:solo (?:con |tengo |hay )?' + SOME + 'mancuernas|(?:en (?:mi )?casa )?(?:con|tengo|un banco y|banco y) ' + SOME + 'mancuernas(?: en casa)?|mancuernas en casa)\\b', m => (gym && !m[0].startsWith('solo') ? null : place('mancuernas', 'Solo mancuernas')));
    each('\\b(?:en (?:mi )?casa(?:,? sin (?:material|nada|pesas))?|sin (?:material|equipo|pesas)|peso corporal|calistenia)\\b', () => place('casa', 'En casa, sin material'));
    each('\\ben (?:el|un) parque(?: (?:de calistenia|con barras))?\\b', m => { if (/barras|calistenia/.test(m[0])) addTo('have', ['Barra de dominadas', 'Paralelas']); return place('casa', 'Sin material'); });
    each('\\ben (?:un|el) hotel\\b', () => place('casa', 'Sin material'));
    each('\\b(?:gimnasio|gym)\\b', (m, before) => (NO.test(before) || /\bno (?:(?:puedo|quiero) )?(?:ir|voy) al\s+$/.test(before) ? place('casa', 'Sin gimnasio') : place('gimnasio', 'Gimnasio')));
    each('\\b(?:(?:prefiero|solo|mejor|sobre todo|siempre|mas|todo)\\s+)?(?:con |en |las )?(?:maquinas?|poleas)\\b(?:\\s+(?:en la medida de lo posible|siempre que se pueda))?', (m, before, after) => {
      if ((patch.noEquipment || []).includes('Máquina')) return '';
      if (denied(before, after)) { addTo('noEquipment', ['Máquina']); return 'Sin máquinas'; }
      patch.prefer = 'maquinas';
      return 'Mejor máquinas y poleas';
    }, true);
    each('\\b(?:(?:prefiero|solo|mejor|sobre todo|mas)\\s+)?(?:con |el )?(?:peso libre|pesas libres)\\b', (m, before, after) => {
      patch.prefer = denied(before, after) ? 'maquinas' : 'libre';
      return patch.prefer === 'libre' ? 'Mejor peso libre' : 'Mejor máquinas y poleas';
    }, true);
    each('\\b' + OTHER_GEAR + '\\b', m => { warn('No hay ejercicios con ' + original.slice(m.index, m.index + m[0].length).toLowerCase() + ' en el catálogo.'); return ''; });
  }

  // ---------- 10. Objetivo ----------
  function readGoal() {
    const goals = [];
    const aim = (goal, label) => () => {
      goals.push(goal);
      const both = goals.includes('musculo') && goals.includes('grasa');
      patch.goal = both ? 'musculo' : goals.includes('fuerza') ? 'fuerza' : goals[0]; // los ejercicios secundarios de fuerza ya son para ganar músculo
      if (both) patch.cardio = 'si';
      return label;
    };
    const KEEP = '(?!\\s+(?:(?:el|la|los|las)\\s+)?' + MUSCLE + ')'; // «mantener la pierna» no es «mantenerme»
    each('\\b(?:(?:ganar|coger|mejorar|aumentar|mas)\\s+(?:de\\s+|la\\s+|mi\\s+|mas\\s+)?fuerza|(?:mas|ser) fuerte|fuerza|levantar mas(?: peso)?|power ?lifting|power ?building|subir (?:mis )?marcas)\\b', aim('fuerza', 'Ganar fuerza'));
    each('\\b(?:hipertrofia|(?:ganar|coger|aumentar|crear|mas|subir)\\s+(?:de\\s+|mas\\s+)?(?:musculo|masa(?: muscular)?|volumen|tamano)|(?:ganar|coger|subir)\\s+(?:de\\s+|unos\\s+|\\d+\\s*)?(?:peso|kilos|kg)|masa muscular|ponerme (?:mas )?(?:grande|fuerte|cachas|mazad[oa]|cuadrad[oa]|petad[oa])|en volumen|crecer|musculacion)\\b', aim('musculo', 'Ganar músculo'));
    each('\\b(?:(?:perder|bajar|quitar|quemar|eliminar)\\w*\\s+(?:de\\s+|algo de\\s+|la\\s+|unos\\s+|\\d+\\s*)?(?:grasa|peso|barriga|tripa|kilos|kg|calorias)|bajar\\s+de\\s+\\d{2,3}(?:\\s*(?:kg|kilos))?\\s+a\\s+\\d{2,3}|adelgaz\\w+|defini\\w+|secar\\w*)\\b', aim('grasa', 'Perder grasa'));
    each('\\b(?:manten\\w+(?: en forma)?' + KEEP + '|(?:estar|ponerme|ponernos) en forma|tonific\\w+|por salud)\\b', aim('mantener', 'Mantenerme en forma'));
  }

  // ---------- 11. Superseries y cardio ----------
  function readOptions() {
    each('\\b(?:con\\s+|haz\\s+|mete\\s+)?(?:superseries|circuitos?)(?:\\s+(?:en|de|para|con)\\s+(?:(?:el|la|los|las)\\s+)?' + PARTS + ')?\\b', (m, before, after) => {
      patch.supersets = !denied(before, after);
      return patch.supersets ? 'Con superseries' : 'Sin superseries';
    }, true);
    each('\\b(?:con\\s+|algo de\\s+|mas\\s+|anade\\s+|mete\\s+)?cardio\\b', (m, before, after) => {
      patch.cardio = denied(before, after) ? 'no' : 'si';
      return patch.cardio === 'si' ? 'Con cardio' : 'Sin cardio';
    }, true);
  }

  // ---------- 12. Músculos: «más pecho», «menos pierna», «sin gemelos», «solo torso» ----------
  function readMuscles() {
    const less = [], skip = [];
    // «solo pecho y espalda»: lo demás se queda fuera (en una sesión suelta, son los músculos de hoy)
    if (today) each('\\b(?:haz(?:la|lo|me)?\\s+(?:una\\s+)?de|que sea de|mejor|cambial[ao] (?:a|por))\\s+(' + PARTS + ')\\b', m => { more.push(...partsIn(m[1]).muscles); patch.only = true; return 'Solo ' + inPhrase(partsIn(m[1]).muscles); });
    each('\\b(?:solo|solamente|unicamente)\\s+(?:(?:quiero|entreno|entrenar|trabajar|hago|hacer|el|la|los|las)\\s+)*(' + PARTS + ')\\b', m => {
      const { muscles, hasGroup } = partsIn(m[1]);
      if (today) { more.push(...muscles); patch.only = true; }
      else skip.push(...MUSCLE_KEYS.filter(k => !muscles.includes(k) && !(hasGroup && k === 'abdominales')));
      return 'Solo ' + (hasGroup ? m[1] : inPhrase(muscles));
    });
    let last = { sign: null, end: -1 }; // «menos pecho y hombro»: el signo vale para toda la enumeración
    each('\\b(?:tren superior|tren inferior|torso|' + MUSCLE + ')\\b', (m, before, after) => {
      const start = m.index;
      const { muscles, group } = partsIn(m[0]), zone = zoneFrom(m[0]);
      const name = zone ? ZONES[zone].label : group ? m[0] : inPhrase(muscles);
      if (hurtsHere(text, start, start + m[0].length) && soreFrom(m[0])) return care([sore(m[0])]);
      const own = last.end < 0 || new RegExp('\\b(?:' + MUCH + '|' + LITTLE + ')' + SIGN_WORDS + '$').test(before);
      let sign = 'more';
      if (/\bno tengo\s+(?:(?:nada de|casi|mucho)\s+)*$/.test(before)) sign = 'more'; // «no tengo pecho»: le falta
      else if (!own && LIST_GLUE.test(text.slice(last.end, start)) && last.sign !== 'more') sign = last.sign;
      else if (new RegExp('\\b(?:mas|menos)\\s+(?:(?:el|la|los|las|de)\\s+)?' + PART + '\\s+que\\s+(?:(?:el|la|los|las|de)\\s+)?$').test(before)) sign = 'same'; // «más pecho que espalda»
      else if (/\b(?:demasiad|(?<!quiero |mas )much)[oa]s?\s+(?:ejercicios|series|volumen|trabajo)\s+(?:de|para)\s+(?:(?:el|la|los|las)\s+)?$/.test(before)) sign = 'less'; // «demasiadas series de pierna»
      else if (/\bno (?:tant|much|demasiad)[oa]s?\s+(?:(?:el|la|los|las|de)\s+)*$/.test(before)) sign = 'less';
      else if (NO.test(before) || NO_AFTER.test(after) || /\btodo\b[^.;]*\bmenos\s+(?:(?:el|la|los|las)\s+)?$/.test(before)) sign = 'skip';
      else if (/\bno (?:quiero|necesito|me interesa)\b/.test(phraseBefore(text, start))) sign = /\b(?:perder|descuidar|dejar)\b/.test(phraseBefore(text, start)) ? 'same' : 'less'; // «no quiero que crezca la espalda»
      else if (/\btengo\s+(?:muy\s+)?poc[oa]s?\s+$/.test(before)) sign = 'more';                             // «tengo poco pecho»: quiere más
      else if (DISLIKE.test(before) || /\b(?:poc[oa]s?(?: de)?|tengo (?:ya )?much[oa]s?|me sobran?)\s+$/.test(before)) sign = 'less';
      else if (/\btengo\s+(?:ya\s+)?(?:(?:el|la|los|las)\s+)?$/.test(before) && /^\s+(?:muy|ya|bastante|demasiado)?\s*(?:desarrollad|grande|fuerte)/.test(after)) sign = 'less';
      else if (/\bmanten\w+\s+(?:(?:el|la|los|las)\s+)?$/.test(before) || /^\s+(?:(?:lo|la|los|las)\s+)?(?:ya\s+)?(?:tengo|esta|estan)\s+(?:muy\s+|ya\s+)?bien\b/.test(after)) sign = 'same';
      last = { sign, end: start + m[0].length };
      if (sign === 'same') return name.replace(/^./, c => c.toUpperCase()) + ', como está';
      if (sign === 'skip') {
        // «sin glúteo» son sus ejercicios, no la pierna entera; sin pierna, tampoco gemelos
        if (zone) addTo('exclude', exercises.filter(e => e.zone === zone).map(e => String(e.id)));
        else skip.push(...muscles, ...(muscles.includes('pierna') ? ['gemelos'] : []));
        return 'Sin ' + name;
      }
      // «menos cuádriceps» es menos de sus ejercicios de aislamiento, no menos pierna
      if (zone && sign === 'less') { addTo('exclude', exercises.filter(e => e.zone === zone && e.kind === 'aislamiento').map(e => String(e.id))); return 'Menos ' + name; }
      (sign === 'less' ? less : more).push(...(group === 'torso' ? muscles.slice(0, 3) : muscles));
      if (zone && sign === 'more') addTo('focus', [zone]);
      return (sign === 'less' ? 'Menos ' : 'Más ') + name;
    }, true);
    const out = [...new Set(skip)].filter(k => !more.includes(k));
    const wanted = [...new Set(more)].filter(k => !less.includes(k));
    // Si nombra casi todos, está describiendo su semana, no una prioridad
    if (wanted.length && wanted.length <= 4) patch.priorities = wanted;
    if (less.length) patch.less = [...new Set(less)];
    if (out.length) addTo('skip', out);
  }

  // ---------- 13. Órdenes sobre un plan ya hecho ----------
  function readOrders() {
    each('\\b(?:deshaz\\w*|deshacer|vuelve atras|(?:vuelve a |deja )?(?:la|lo) (?:anterior|de antes)|como estaba(?: antes)?)\\b', () => { actions.push({ type: 'undo' }); return 'Deshacer'; });
    // «La prensa está ocupada, dame otra opción» habla de la prensa, no del plan entero
    const again = () => { actions.push({ type: 'again' }); return 'Otra versión'; };
    each('\\b(?:otra (?:version|rutina)|(?:hazl[ao]|empieza) de nuevo|cambial[ao] entera)\\b', again);
    each('\\botra (?:opcion|distinta|cosa)\\b', () => (named.length ? '' : again()));
    each('\\b(?:no me (?:gusta|convence|mola)(?: nada)?(?: (?:la rutina|el plan|esta|este|asi))?(?=\\s*(?:[.,;]|$))|(?:cambi|vari)\\w+ (?:(?:todos|los|mis) )*ejercicios(?! (?:de|para))|cambi\\w+ (?:tod[oa] )?(?:la rutina|el plan)(?: enter[oa]| complet[oa])?(?=\\s*(?:[.,;]|$))|^\\s*otr[oa](?=\\s*$)|(?:haz|dame|crea|pon)\\w* otr[oa](?=\\s*(?:[.,;]|$)))', () => (named.length ? '' : again()));
    const TOO = '(?:demasiad[oa]s?|muy|(?:son|hay|se (?:me )?hacen?)(?: muy)?(?: much[oa]s)?|se (?:me )?quedan?(?: muy)?)\\s+';
    const order = (type, label) => (m, before, after) => { if (OF_MUSCLE.test(after)) return ''; actions.push({ type }); return label; };
    each('\\b(?:' + TOO + '(?:larg[oa]s?|ejercicios|series|volumen)|mas (?:cort|rapid)[oa]s?|menos (?:tiempo|ejercicios|series|volumen)|(?<!(?:muy|hay|son|tan|demasiado) )poc[oa]s (?:ejercicios|series)|acorta\\w*|reduce\\w*)\\b', order('shorter', 'Más corta'));
    each('\\b(?:' + TOO + 'cort[oa]s?|(?:muy|hay|son|tan|demasiado) poc[oa]s (?:ejercicios|series)|mas (?:larg[oa]s?|tiempo|ejercicios|series|volumen)|alarga\\w*)\\b', order('longer', 'Más larga'));
    // «Entrenar muy duro» es querer más; «es muy duro», querer menos
    const HARD = '(?:dificil|dur[oa]|intens[oa]|exigente|cana|intensidad)', SOFT = '(?:facil|suave|floj[oa]|liger[oa]|light|sencill[oa])';
    each('\\b(?:entren\\w+|dar(?:le|me)?)\\s+(?:muy |mas )?' + HARD + '\\b|\\bmas ' + HARD + '\\b|\\b(?:demasiado|muy) ' + SOFT + '\\b|\\bmenos ' + SOFT + '\\b', order('harder', 'Más exigente'));
    each('\\b(?:mas|algo) ' + SOFT + '\\b|\\bestoy (?:muy )?(?:cansad|reventad|agotad)[oa]\\b|\\b(?:demasiado|muy) ' + HARD + '\\b|\\bmenos ' + HARD + '\\b|\\bno puedo con (?:tanto|todo|esto|el plan)\\b|\\bme (?:cuesta|canso) (?:mucho|demasiado)\\b', order('easier', 'Más suave'));
  }
}
