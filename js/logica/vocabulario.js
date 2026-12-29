/**
 * logica/vocabulario.js
 * Las palabras que entiende el intérprete (logica/interprete.js): números, días, músculos, ejercicios,
 * negaciones, molestias, material… Para que entienda algo nuevo casi siempre basta con añadirlo aquí.
 *
 * Todo está escrito en minúsculas y sin tildes, porque el texto se compara después de pasar por fold().
 * Los textos que acaban en _RE o van dentro de una expresión regular llevan «|» entre las opciones.
 */
import { WEEK_DAYS } from '../dominio/catalogo.js';

/** Quita tildes y mayúsculas SIN cambiar la longitud, para que las posiciones valgan en el texto original. */
export const fold = text => text.split('').map(c => c.normalize('NFD').charAt(0).toLowerCase().charAt(0) || c).join('');

// ---------------- Números ----------------

const NUMBERS = { 'un par de': 2, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
/** Un número en cifras o en letras; con NUM además se captura. */
export const ANY_NUM = '(?:\\d+|' + Object.keys(NUMBERS).join('|') + ')';
export const NUM = '(' + ANY_NUM + ')';
export const toNumber = text => (text in NUMBERS ? NUMBERS[text] : Number(String(text).replace(',', '.')));

// ---------------- Días ----------------

const DAY = '(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|findes?|fin(?:es)? de semana)';
/** Un día o varios: «el lunes», «lunes, martes y jueves», «ni lunes ni martes». */
export const DAY_LIST = '(?:(?:el|los)\\s+)?' + DAY + '(?:\\s*(?:,|\\by\\b|\\be\\b|\\bo\\b|\\bni\\b)\\s*(?:(?:y|ni|el|los)\\s+)*' + DAY + ')*';
export const ONE_DAY = '(?:(?:el|los)\\s+)?(' + DAY + ')';
const daysFrom = word => (word.startsWith('fin') ? ['Sábado', 'Domingo'] : WEEK_DAYS.filter(d => fold(d) === word.replace(/^(sabado|domingo)s$/, '$1')));
/** Días que nombra un texto, en orden de la semana. De «sábado o domingo» vale el primero. */
export function daysIn(text) {
  const sure = text.replace(new RegExp('\\bo\\s+(?:(?:el|los)\\s+)?' + DAY + '\\b', 'g'), '');
  const found = [...sure.matchAll(new RegExp('\\b' + DAY + '\\b', 'g'))].flatMap(m => daysFrom(m[0]));
  return WEEK_DAYS.filter(d => found.includes(d));
}
/** Los días de otro deporte no son de gimnasio: «juego al fútbol los martes y jueves por la tarde». */
export const SPORT = '(?:futbol|futbito|baloncesto|basket|padel|tenis|natacion|nad(?:o|ar)|correr|corro|running|boxeo|judo|karate|kickboxing|mma|jiu ?jitsu|bici|ciclismo|escalada|escalo|voleibol|voley|balonmano|rugby|atletismo|crossfit|yoga|pilates|spinning|baile|bailo|partidos?)';

// ---------------- Músculos y grupos ----------------

const MUSCLE_WORDS = [
  ['pecho', 'pechos?|pectoral(?:es)?'], ['espalda', 'espalda|dorsal(?:es)?'], ['hombro', 'hombros?|deltoides'],
  ['brazos', 'brazos?'], ['biceps', 'biceps'], ['triceps', 'triceps'],
  ['pierna', 'piernas?|cuadriceps|femoral(?:es)?|isquios(?:tibiales)?|gluteos?|culo'], ['gemelos', 'gemelos?|pantorrillas?'],
  ['abdominales', 'abdominal(?:es)?|abdomen|abs|core|oblicuos?|six ?pack|tableta']
];
/** Partes del cuerpo que valen como sesión entera (GENERADOR: plantillas «Torso», «Empuje»…). */
const GROUP_WORDS = [
  ['torso', 'torso|tren superior|parte de arriba', ['pecho', 'espalda', 'hombro', 'biceps', 'triceps']],
  ['pierna', 'tren inferior|parte de abajo', ['pierna', 'gemelos']],
  ['empuje', 'empujes?|push', ['pecho', 'hombro', 'triceps']],
  ['tiron', 'tir(?:on|ones)|pull(?! ?(?:up|over))', ['espalda', 'biceps']],
  ['completo', 'cuerpo completo|todo el cuerpo|full ?body', ['pecho', 'espalda', 'pierna', 'hombro', 'biceps', 'triceps']]
];
export const MUSCLE = '(?:' + MUSCLE_WORDS.map(([, re]) => re).join('|') + ')';
const GROUP = '(?:' + GROUP_WORDS.map(([, re]) => re).join('|') + ')';
/** Un músculo o un grupo, y varios seguidos: «pecho y tríceps», «espalda-bíceps», «torso». */
export const PART = '(?:' + GROUP + '|' + MUSCLE + '(?:\\s+(?:complet[ao]s?|enter[ao]s?))?)';
export const PARTS = PART + '(?:\\s*(?:,|\\by\\b|\\be\\b|-|\\+|/|\\bcon\\b|\\bmas\\b)\\s*(?:(?:el|la|los|las)\\s+)?' + PART + ')*';

const exact = (re, word) => new RegExp('^(?:' + re + ')$').test(word);
export function musclesFrom(word) {
  const found = MUSCLE_WORDS.find(([, re]) => exact(re, word));
  if (!found) return [];
  return found[0] === 'brazos' ? ['biceps', 'triceps'] : [found[0]];
}
/** Todo lo que nombra un texto: { muscles: ['pecho', …], group: 'torso' si solo nombra ese grupo } */
export function partsIn(text) {
  const muscles = new Set(), groups = [];
  let words = 0;
  for (const [word] of text.matchAll(new RegExp('\\b(?:' + GROUP + '|' + MUSCLE + ')\\b', 'g'))) {
    const group = GROUP_WORDS.find(([, re]) => exact(re, word));
    if (group) groups.push(group[0]);
    (group ? group[2] : musclesFrom(word)).forEach(m => muscles.add(m));
    words++;
  }
  return { muscles: [...muscles], group: words === 1 ? groups[0] || null : null, hasGroup: groups.length > 0 };
}
/** Palabras que señalan una parte concreta del músculo. */
const ZONE_WORDS = [['gluteo', /gluteo|culo/], ['cuadriceps', /cuadriceps/], ['femoral', /femoral|isquio/], ['dorsal', /dorsal/], ['oblicuo', /oblicuo/]];
export const zoneFrom = word => (ZONE_WORDS.find(([, re]) => re.test(word)) || [])[0];

// ---------------- Ejercicios ----------------

/** Primera palabra que ya basta para saber de qué familia de ejercicios se habla. */
export const HEADS = ['sentadilla', 'dominada', 'zancada', 'fondo', 'flexion', 'plancha', 'crunch', 'prensa', 'jalon', 'remo', 'encogimiento', 'hiperextension', 'superman', 'pajaro', 'pullover', 'apertura', 'aductor', 'abductor', 'escalador', 'pallof'];
/** «El press» o «el curl», a secas: solo los que se llaman así en el gimnasio (el press Pallof es de abdomen; el curl femoral, de pierna). */
export const SHORT_HEADS = { pres: e => e.kind === 'compuesto', curl: e => e.muscle === 'biceps' };
/** Otras formas de llamarlos → cómo empieza su nombre en el catálogo. */
export const ALIASES = {
  // Pecho, hombro y tríceps
  'banca': 'press banca', 'press de banca': 'press banca', 'press plano': 'press banca', 'bench press': 'press banca', 'press pecho': 'press de pecho',
  'contractor': 'apertura en contractor', 'contractora': 'apertura en contractor', 'peck deck': 'apertura en contractor', 'cruce': 'cruce de poleas', 'cruce en polea': 'cruce de poleas',
  'press militar': 'press militar con barra', 'press hombro': 'press de hombro', 'elevacion laterale': 'elevacion lateral', 'facepull': 'face pull',
  'rompecraneo': 'press frances', 'skullcrusher': 'press frances', 'extension de triceps en polea': 'extension en polea', 'triceps en polea': 'extension en polea',
  'fondo de triceps': 'fondo', 'dips': 'fondo', 'lagartija': 'flexion', 'push up': 'flexion', 'push ups': 'flexion',
  // Espalda y bíceps
  'pull up': 'dominada', 'pull ups': 'dominada', 'chin ups': 'dominada supina', 'polea al pecho': 'jalon al pecho',
  'remo gironda': 'remo en polea baja', 'remo sentado': 'remo en polea baja', 'remo en punta': 'remo en t', 'remo t': 'remo en t', 'encogimiento de hombro': 'encogimiento',
  'martillo': 'curl martillo', 'curl de biceps': 'curl', 'biceps en polea': 'curl en polea', 'extension lumbar': 'hiperextension', 'hiperextension de cadera': 'hiperextension',
  // Pierna y abdomen
  'squat': 'sentadilla con barra', 'leg press': 'prensa', 'press de pierna': 'prensa', 'hack': 'sentadilla hack', 'goblet': 'sentadilla goblet', 'bulgara': 'sentadilla bulgara', 'zancada bulgara': 'sentadilla bulgara', 'lunge': 'zancada',
  'deadlift': 'peso muerto', 'rumano': 'peso muerto rumano', 'empuje de cadera': 'hip thrust', 'step up': 'subida a cajon', 'patada de gluteo': 'patada de gluteo en polea',
  'elevacion de gemelo': 'gemelo en maquina', 'gemelo de pie': 'gemelo en maquina',
  'plancha abdominal': 'plancha', 'abdominal en polea': 'crunch en polea', 'abdominal en maquina': 'crunch en maquina', 'rueda': 'rueda abdominal', 'elevacion de pierna': 'elevacion de pierna colgado',
  // «La máquina de…», como se dice en la sala
  'maquina de pecho': 'press de pecho en maquina', 'maquina de hombro': 'press de hombro en maquina', 'maquina de espalda': 'remo en maquina', 'maquina de remo': 'remo en maquina',
  'maquina de dorsal': 'jalon al pecho', 'maquina de dominada': 'dominada asistida en maquina', 'maquina de biceps': 'curl predicador en maquina', 'maquina de triceps': 'fondo en maquina',
  'maquina de fondo': 'fondo en maquina', 'maquina de pierna': 'prensa', 'maquina de cuadriceps': 'extension de cuadriceps', 'maquina de extension': 'extension de cuadriceps',
  'maquina de femoral': 'curl femoral', 'maquina de isquio': 'curl femoral', 'maquina de gluteo': 'hip thrust en maquina', 'maquina de aductor': 'aductor', 'maquina de abductor': 'abductor',
  'maquina de gemelo': 'gemelo en maquina', 'maquina de abdominal': 'crunch en maquina', 'maquina de abdomen': 'crunch en maquina'
};
export const LINKS = new Set(['con', 'en', 'de', 'a', 'al', 'la', 'el', 'una', 'para']);
/** Singular aproximado: «dominadas» → «dominada», «flexiones» → «flexion». Se aplica igual al texto y al catálogo. */
export const stem = word => (word.length < 5 ? word : /[rnlsd]es$/.test(word) ? word.slice(0, -2).replace(/ss$/, 's') : word.replace(/s$/, ''));

// ---------------- Sí, no y «me duele» ----------------

/** «Menos ejercicios de pierna» es menos pierna. */
export const WORK = 'ejercicios?|series|volumen|trabajo';
const ARTICLES = '(?:\\s+(?:el|la|los|las|tod[oa]s?|de|del|para|mas|mucho|mucha|tanto|tanta|hacer|usar|entrenar|trabajar|' + WORK + '))*\\s*$';
/** Lo que va justo delante y lo descarta: «sin», «no quiero hacer», «pero no el», «nada de», «quita», «no hay». */
export const NO = new RegExp('(?:\\bsin|\\bni|\\bno(?: (?:quiero|puedo|se|pongas|metas|incluyas|hagas?|hago|entreno|hay|tengo|tenemos|tienen?))?|\\bnada de|\\bquita\\w*|\\belimina\\w*|\\bexcepto|\\bsalvo|\\bpaso de)' + ARTICLES);
/** Lo que no gusta o se quiere en menor cantidad: «menos», «odio», «me da miedo», «no me gusta», «no tanto». */
export const DISLIKE = new RegExp('(?:\\bmenos|\\bodio|\\bdetesto|\\bevita\\w*|\\bme aburren?|\\bme dan? (?:miedo|respeto|pereza|asco)|\\bno (?:me gustan?|me van?(?: bien)?|soporto|aguanto|tant[oa]s?|much[oa]s?|demasiad[oa]s?))' + ARTICLES);
/** Lo mismo, dicho después: «las zancadas no», «la prensa me hace daño», «la prensa siempre está ocupada». Con «no lo quites» se quiere conservar. */
export const NO_AFTER = /^\s+(?:(?:(?:casi )?siempre\s+)?estan?\s+(?:(?:casi\s+)?siempre\s+|muy\s+)?(?:ocupad|llen|pillad|cogid|rot|estropead)[oa]s?\b|no\b(?!\s+(?:solo|falten?|(?:me\s+)?(?:lo|la)s?\s+(?:quit|cambi|toqu)\w*))|(?:lo|la)s?\s+(?:odio|detesto)\b|(?:me\s+)?(?:da|dan|hace|hacen|sienta|sientan)\s+(?:dano|mal|miedo|pereza|asco)|me\s+(?:duele|molesta|fastidia|aburre)\w*)/;
/** Entre dos cosas de una misma enumeración: «sin peso muerto, hip thrust ni zancadas». */
export const LIST_GLUE = /^\s*(?:,|\by\b|\bni\b|\bo\b|\be\b)?\s*(?:,|\by\b|\bni\b|\bo\b)?\s*(?:(?:el|la|los|las|de|hacer|sin)\s+)*$/;

/** Dolor o lesión. Un ejercicio en la misma frase es el que lo provoca: «me duele la rodilla al hacer sentadillas». */
export const PAIN = '(?:duele\\w*|molest\\w*|lesion\\w*|dolor\\w*|dano|opera(?:do|da|ron|cion)\\w*|fastidi\\w*|tendinitis|artrosis|artritis|esguinces?|rotura|rot[oa]|rompi\\w*|pinzamiento|dan? (?:problemas|guerra|la lata|pinchazos))';
/** Aquí además cuenta «mal», «problemas» o «cuidar», porque va pegado a una zona del cuerpo. */
export const PAIN_NEAR = '(?:' + PAIN + '|evit\\w+(?=\\s+(?:(?:cargar|forzar|la|el|los|las|mi|mis)\\s+)*(?:zona|lumbar|rodilla|hombro|manguito|menisco))|cuid\\w+|problemas?|mal|fatal|tocad[oa]s?|jodid[oa]s?|delicad[oa]s?|regular|proteg\\w*|(?:sin|no|no puedo|no debo) (?:mover|usar|hacer nada)|(?:sin|no)(?: (?:puedo|debo|quiero|ejercicios|nada|que|me|se))* (?:sobre)?(?:carg|castig|forz|fuerc|forc|machac|machaqu)[a-z]+)';
/** Zonas del cuerpo con las que puede haber molestias → la que sabe cuidar la app, o su nombre si no sabe. */
export const SORE = [
  ['rodilla', 'rodillas?|meniscos?|ligamentos? cruzados?'], ['lumbar', 'lumbar(?:es)?|zona lumbar|espalda baja|(?:parte )?baja de la espalda|rinones'],
  [null, '(?:parte )?alta de la espalda|dorsal(?:es)?|trapecios?|escapulas?', 'la parte alta de la espalda'],
  ['espalda', 'espalda'], ['hombro', 'hombros?|manguito(?: rotador)?'],
  [null, 'munecas?', 'la muñeca'], [null, 'codos?', 'el codo'], [null, 'caderas?', 'la cadera'], [null, 'cuello|cervical(?:es)?', 'el cuello'], [null, 'tobillos?', 'el tobillo'],
  [null, 'pecho|pectoral', 'el pecho'], [null, 'biceps', 'el bíceps'], [null, 'triceps', 'el tríceps'], [null, 'gemelos?', 'el gemelo'],
  [null, 'femoral|isquios?|cuadriceps|gluteos?|piernas?|ingles?|aductor(?:es)?', 'la pierna'], [null, 'brazos?', 'el brazo'], [null, 'abdominales|abdomen', 'el abdomen']
];
export const SORE_ZONE = '(?:' + SORE.map(([, re]) => re).join('|') + ')';
export const soreFrom = word => SORE.find(([, re]) => exact(re, word));

/** Ya está recuperado: lo que cuente de una lesión es pasado. */
export const HEALED = /\bya (?:no me (?:duele|molesta)|estoy (?:bien|recuperad\w*|curad\w*)|est[ao]n? (?:bien|recuperad\w*|curad\w*))/;
/** Situaciones que tiene que valorar un médico, no una app. */
export const HEALTH = '(?:embaraz\\w+|hipertens\\w+|tension alta|corazon|cardiac\\w+|cardiopat\\w+|marcapasos|infarto|asma|asmatic\\w+|diabet\\w+|epilep\\w+|mareos?|desmay\\w+|cancer|postparto|recien operad\\w+)';

// ---------------- Material ----------------

/** Material que no hay en el catálogo de ejercicios. */
export const OTHER_GEAR = '(?:kettlebells?|pesas rusas|gomas?(?: elasticas?)?|bandas?(?: elasticas?)?|trx|anillas|bosu|balon(?:es)? medicinal(?:es)?|sacos?|chalecos? (?:lastrados?|con peso))';
