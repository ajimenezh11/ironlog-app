/**
 * datos/ejercicios.js
 * Catálogo de ejercicios de la aplicación. build-seed.js lo copia a db.seed.json y
 * ensure-db.js lo usa para completar una base de datos de una versión anterior.
 *
 * Cada fila: [id, nombre, zona, material, tipo, patrón, consejo de técnica, extras]
 *  - zona: parte concreta del músculo (dominio/catalogo.js, ZONES). De ella sale el músculo.
 *  - tipo: 'c' compuesto (varias articulaciones) o 'a' aislamiento.
 *  - extras (opcional): stress → zonas del cuerpo que carga; hard → técnica difícil o fuerza previa;
 *    seconds → se mide en segundos y no en repeticiones; needs → hace falta algo más que el suelo;
 *    starter → versión más fácil de otro ejercicio, pensada para empezar.
 */
import { ZONES } from '../../js/dominio/catalogo.js';

const EH = 'empuje-horizontal', EV = 'empuje-vertical', TH = 'tiron-horizontal', TV = 'tiron-vertical';
const SQ = 'sentadilla', HI = 'bisagra', UN = 'unilateral', IS = 'aislamiento', CO = 'core';
const MAQ = 'Máquina', BAR = 'Barra', BZ = 'Barra Z', POL = 'Polea', MAN = 'Mancuernas', PC = 'Peso corporal';
const HOMBRO = { stress: ['hombro'] }, RODILLA = { stress: ['rodilla'] }, LUMBAR = { stress: ['lumbar'] };
const BARRA_FIJA = { needs: 'Barra de dominadas' };

const ROWS = [
  // ---- Pecho ----
  ['press-banca', 'Press banca', 'pecho-medio', BAR, 'c', EH, 'Omóplatos juntos y pies firmes; baja la barra al centro del pecho y empuja.', HOMBRO],
  ['press-inclinado-barra', 'Press inclinado con barra', 'pecho-alto', BAR, 'c', EH, 'Banco a 30 grados; baja a la parte alta del pecho sin rebotar.', HOMBRO],
  ['press-inclinado-manc', 'Press inclinado con mancuernas', 'pecho-alto', MAN, 'c', EH, 'Banco a 30 grados y codos a unos 45 grados del cuerpo; baja hasta notar el estiramiento.'],
  ['press-inclinado-maquina', 'Press inclinado en máquina', 'pecho-alto', MAQ, 'c', EH, 'Ajusta el asiento para que las asas queden en la parte alta del pecho.'],
  ['press-pecho-maquina', 'Press de pecho en máquina', 'pecho-medio', MAQ, 'c', EH, 'Asas a la altura del pecho; no despegues la espalda y controla la vuelta.'],
  ['press-banca-manc', 'Press banca con mancuernas', 'pecho-medio', MAN, 'c', EH, 'Baja las mancuernas a los lados del pecho y júntalas arriba sin chocarlas.'],
  ['fondos-paralelas', 'Fondos en paralelas', 'pecho-medio', PC, 'c', EH, 'Inclina el cuerpo hacia delante y baja hasta que el brazo quede paralelo al suelo.', { ...HOMBRO, hard: true, needs: 'Paralelas' }],
  ['fondos-asistidos', 'Fondos asistidos en máquina', 'pecho-medio', MAQ, 'c', EH, 'Inclina un poco el tronco, baja despacio y usa la ayuda justa.', { ...HOMBRO, starter: true }],
  ['flexiones', 'Flexiones', 'pecho-medio', PC, 'c', EH, 'Cuerpo recto de la cabeza a los talones; baja hasta casi tocar el suelo.'],
  ['flexiones-pies-elevados', 'Flexiones con pies elevados', 'pecho-alto', PC, 'c', EH, 'Pies en una silla y abdomen apretado para no hundir la cadera.'],
  ['flexiones-inclinadas', 'Flexiones inclinadas', 'pecho-medio', PC, 'c', EH, 'Manos en una mesa firme: cuanto más alta, más fácil.', { starter: true }],
  ['contractor', 'Aperturas en contractor', 'pecho-medio', MAQ, 'a', IS, 'Codos algo flexionados; junta las manos delante y aprieta el pecho un segundo.'],
  ['cruce-poleas', 'Cruce de poleas', 'pecho-medio', POL, 'a', IS, 'Un paso adelante, brazos casi rectos y junta las manos a la altura del ombligo.'],
  ['cruce-poleas-bajo', 'Cruce de poleas desde abajo', 'pecho-alto', POL, 'a', IS, 'Poleas abajo; sube las manos juntas hasta la altura de la cara.'],
  ['aperturas-manc', 'Aperturas con mancuernas', 'pecho-medio', MAN, 'a', IS, 'Abre los brazos con los codos algo flexionados, sin bajar de la línea del hombro.', HOMBRO],
  // ---- Espalda ----
  ['jalon', 'Jalón al pecho', 'dorsal', POL, 'c', TV, 'Saca pecho y lleva la barra a la clavícula tirando con los codos.'],
  ['jalon-estrecho', 'Jalón con agarre estrecho', 'dorsal', POL, 'c', TV, 'Tira hacia la parte alta del pecho y estira los brazos del todo arriba.'],
  ['jalon-una-mano', 'Jalón a una mano', 'dorsal', POL, 'c', TV, 'Lleva el codo hacia la cadera; trabaja cada lado por separado.'],
  ['dominadas', 'Dominadas', 'dorsal', PC, 'c', TV, 'Empieza colgado del todo y sube hasta pasar la barbilla, sin balanceo.', { ...BARRA_FIJA, hard: true }],
  ['dominadas-asistidas', 'Dominadas asistidas en máquina', 'dorsal', MAQ, 'c', TV, 'Elige la ayuda justa para llegar a las repeticiones con buena técnica.', { starter: true }],
  ['remo-barra', 'Remo con barra', 'espalda-media', BAR, 'c', TH, 'Tronco inclinado y espalda recta; lleva la barra al ombligo.', LUMBAR],
  ['remo-t', 'Remo en T con apoyo', 'espalda-media', MAQ, 'c', TH, 'Pecho pegado al apoyo; junta los omóplatos arriba.'],
  ['remo-maquina', 'Remo en máquina', 'espalda-media', MAQ, 'c', TH, 'Pecho apoyado, codos hacia atrás y pausa de un segundo al final.'],
  ['remo-manc', 'Remo con mancuerna a una mano', 'dorsal', MAN, 'c', TH, 'Apoya la mano y la rodilla en el banco; lleva el codo hacia la cadera.'],
  ['remo-pecho-apoyado', 'Remo con pecho apoyado', 'espalda-media', MAN, 'c', TH, 'Boca abajo en un banco inclinado, tira sin despegar el pecho.'],
  ['remo-invertido', 'Remo invertido bajo una mesa', 'espalda-media', PC, 'c', TH, 'Mesa firme y cuerpo recto; lleva el pecho al borde.'],
  ['remo-polea', 'Remo en polea baja', 'espalda-media', POL, 'c', TH, 'Espalda recta; tira hacia el ombligo sin echarte hacia atrás.'],
  ['pullover-polea', 'Pullover en polea', 'dorsal', POL, 'a', IS, 'Brazos casi rectos; baja la barra hasta los muslos apretando el dorsal.'],
  ['pullover-manc', 'Pullover con mancuerna', 'dorsal', MAN, 'a', IS, 'Brazos casi rectos; baja la mancuerna por detrás de la cabeza sin arquear la espalda.', HOMBRO],
  ['encogimientos', 'Encogimientos con mancuernas', 'trapecio', MAN, 'a', IS, 'Sube los hombros hacia las orejas, para un segundo y baja despacio.'],
  ['hiperextension', 'Hiperextensiones en banco romano', 'lumbar', MAQ, 'a', IS, 'Baja con la espalda recta y sube solo hasta quedar en línea, sin arquear.', LUMBAR],
  ['superman', 'Superman', 'lumbar', PC, 'a', IS, 'Boca abajo, sube brazos y piernas a la vez y aguanta dos segundos.', LUMBAR],
  // ---- Hombro ----
  ['press-militar', 'Press militar con barra', 'hombro-delantero', BAR, 'c', EV, 'Aprieta glúteos y abdomen; sube la barra cerca de la cara.', { stress: ['hombro', 'lumbar'] }],
  ['press-hombro-maquina', 'Press de hombro en máquina', 'hombro-delantero', MAQ, 'c', EV, 'Asas a la altura de las orejas; empuja sin encoger los hombros.', HOMBRO],
  ['press-hombro-manc', 'Press de hombro con mancuernas', 'hombro-delantero', MAN, 'c', EV, 'Sentado con respaldo; baja hasta la altura de las orejas.', HOMBRO],
  ['press-arnold', 'Press Arnold', 'hombro-delantero', MAN, 'c', EV, 'Empieza con las palmas hacia ti y gíralas mientras subes.', HOMBRO],
  ['pike-push-up', 'Flexiones en pica', 'hombro-delantero', PC, 'c', EV, 'Cadera alta, en forma de V; baja la cabeza hacia el suelo.', { ...HOMBRO, hard: true }],
  ['elev-laterales', 'Elevaciones laterales', 'hombro-lateral', MAN, 'a', IS, 'Sube hasta la altura del hombro con los codos algo flexionados, sin impulso.'],
  ['elev-laterales-polea', 'Elevaciones laterales en polea', 'hombro-lateral', POL, 'a', IS, 'Polea abajo; cruza el cable por delante y sube hasta la altura del hombro.'],
  ['elev-laterales-maquina', 'Elevaciones laterales en máquina', 'hombro-lateral', MAQ, 'a', IS, 'Empuja con los codos, no con las manos, y baja despacio.'],
  ['pajaros-maquina', 'Pájaros en contractor inverso', 'hombro-posterior', MAQ, 'a', IS, 'Abre los brazos hacia atrás sin encoger los hombros.'],
  ['pajaros-manc', 'Pájaros con mancuernas', 'hombro-posterior', MAN, 'a', IS, 'Tronco inclinado y espalda recta; abre los brazos a los lados.'],
  ['face-pull', 'Face pull', 'hombro-posterior', POL, 'a', IS, 'Polea a la altura de la cara; tira de la cuerda hacia la frente abriendo los codos.'],
  ['elev-y-suelo', 'Elevaciones en Y tumbado', 'hombro-posterior', PC, 'a', IS, 'Boca abajo y brazos en Y; súbelos con los pulgares hacia arriba.'],
  // ---- Bíceps ----
  ['curl-barra', 'Curl con barra', 'biceps', BAR, 'a', IS, 'Codos pegados al cuerpo; sube sin balancear la espalda.'],
  ['curl-barra-z', 'Curl con barra Z', 'biceps', BZ, 'a', IS, 'El agarre en ángulo descansa las muñecas; baja del todo.'],
  ['curl-martillo', 'Curl martillo', 'braquial', MAN, 'a', IS, 'Palmas mirándose todo el tiempo y codos quietos.'],
  ['curl-inclinado', 'Curl inclinado con mancuernas', 'biceps', MAN, 'a', IS, 'Banco a 45 grados y brazos colgando por detrás del cuerpo.'],
  ['curl-concentrado', 'Curl concentrado', 'biceps', MAN, 'a', IS, 'Codo apoyado en el muslo; sube sin mover el hombro.'],
  ['curl-predicador', 'Curl predicador en máquina', 'biceps', MAQ, 'a', IS, 'Axilas pegadas al apoyo; no estires el codo de golpe.'],
  ['curl-polea', 'Curl en polea', 'biceps', POL, 'a', IS, 'Un paso atrás y codos quietos; aprieta arriba un segundo.'],
  ['curl-toalla', 'Curl isométrico con toalla', 'biceps', PC, 'a', IS, 'Pisa la toalla y tira hacia arriba con el codo a 90 grados.', { seconds: true }],
  ['dominadas-supinas', 'Dominadas supinas', 'biceps', PC, 'c', TV, 'Palmas hacia ti; sube llevando los codos hacia abajo.', { ...BARRA_FIJA, hard: true }],
  // ---- Tríceps ----
  ['ext-polea-cuerda', 'Extensión en polea con cuerda', 'triceps-lateral', POL, 'a', IS, 'Codos pegados al cuerpo; abre la cuerda al final.'],
  ['ext-polea-barra', 'Extensión en polea con barra', 'triceps-lateral', POL, 'a', IS, 'Empuja hasta estirar el codo del todo, sin mover los hombros.'],
  ['ext-polea-cabeza', 'Extensión en polea sobre la cabeza', 'triceps-largo', POL, 'a', IS, 'De espaldas a la polea; codos hacia delante y estira por encima de la cabeza.', HOMBRO],
  ['press-frances', 'Press francés', 'triceps-largo', BZ, 'a', IS, 'Baja la barra hacia la frente con los codos quietos.'],
  ['ext-triceps-manc', 'Extensión de tríceps con mancuerna', 'triceps-largo', MAN, 'a', IS, 'Una mancuerna con las dos manos por detrás de la cabeza y codos juntos.', HOMBRO],
  ['patada-triceps', 'Patada de tríceps', 'triceps-lateral', MAN, 'a', IS, 'Brazo pegado al tronco; estira el codo hacia atrás y para un segundo.'],
  ['press-cerrado', 'Press banca con agarre cerrado', 'triceps-lateral', BAR, 'c', EH, 'Manos a la anchura de los hombros y codos cerca del cuerpo.', HOMBRO],
  ['fondos-maquina', 'Fondos en máquina', 'triceps-lateral', MAQ, 'c', EH, 'Tronco recto; empuja hacia abajo con los codos cerca del cuerpo.'],
  ['fondos-banco', 'Fondos en banco o silla', 'triceps-lateral', PC, 'c', EH, 'Cadera cerca del banco; baja hasta que el codo llegue a 90 grados.', HOMBRO],
  ['flexiones-diamante', 'Flexiones diamante', 'triceps-lateral', PC, 'c', EH, 'Manos juntas bajo el pecho y codos pegados al cuerpo.'],
  // ---- Pierna ----
  ['sentadilla-barra', 'Sentadilla con barra', 'cuadriceps', BAR, 'c', SQ, 'Pecho alto y rodillas hacia la punta de los pies; baja al menos hasta la horizontal.', { stress: ['rodilla', 'lumbar'] }],
  ['sentadilla-smith', 'Sentadilla en máquina Smith', 'cuadriceps', MAQ, 'c', SQ, 'Pies un poco adelantados; baja recto y controla la vuelta.', RODILLA],
  ['prensa', 'Prensa de piernas', 'cuadriceps', MAQ, 'c', SQ, 'Baja hasta 90 grados sin que la zona lumbar se despegue del respaldo.', RODILLA],
  ['hack', 'Sentadilla hack', 'cuadriceps', MAQ, 'c', SQ, 'Espalda pegada al respaldo; baja lento y empuja con todo el pie.', RODILLA],
  ['sentadilla-goblet', 'Sentadilla goblet', 'cuadriceps', MAN, 'c', SQ, 'Mancuerna pegada al pecho y codos por dentro de las rodillas.', RODILLA],
  ['sentadilla-libre', 'Sentadilla sin peso', 'cuadriceps', PC, 'c', SQ, 'Baja en tres segundos y sube fuerte, sin despegar los talones.', RODILLA],
  ['sentadilla-cajon', 'Sentadilla a un cajón o silla', 'cuadriceps', PC, 'c', SQ, 'Siéntate despacio en la silla y levántate sin impulso.', { starter: true }],
  ['peso-muerto', 'Peso muerto', 'gluteo', BAR, 'c', HI, 'Barra pegada a las piernas y espalda recta de principio a fin.', { ...LUMBAR, hard: true }],
  ['peso-muerto-rumano', 'Peso muerto rumano', 'femoral', BAR, 'c', HI, 'Rodillas casi fijas; lleva la cadera atrás hasta notar el femoral.', LUMBAR],
  ['peso-muerto-rumano-manc', 'Peso muerto rumano con mancuernas', 'femoral', MAN, 'c', HI, 'Mancuernas cerca de las piernas; baja hasta media espinilla.', LUMBAR],
  ['hip-thrust', 'Hip thrust', 'gluteo', BAR, 'c', HI, 'Barbilla hacia el pecho; sube la cadera y aprieta el glúteo un segundo.'],
  ['hip-thrust-maquina', 'Hip thrust en máquina', 'gluteo', MAQ, 'c', HI, 'Ajusta el rodillo a la cadera y para un segundo arriba.'],
  ['puente-gluteo', 'Puente de glúteo', 'gluteo', PC, 'c', HI, 'Talones cerca del glúteo; sube la cadera sin arquear la espalda.'],
  ['rumano-una-pierna', 'Peso muerto a una pierna', 'femoral', PC, 'c', HI, 'Cadera recta; inclínate mientras la otra pierna sube por detrás.', { hard: true }],
  ['zancadas-manc', 'Zancadas con mancuernas', 'cuadriceps', MAN, 'c', UN, 'Paso largo y tronco recto; la rodilla de atrás casi toca el suelo.', RODILLA],
  ['bulgara-manc', 'Sentadilla búlgara con mancuernas', 'cuadriceps', MAN, 'c', UN, 'Pie de atrás en el banco; baja recto apoyando todo el pie de delante.', RODILLA],
  ['bulgara', 'Sentadilla búlgara', 'cuadriceps', PC, 'c', UN, 'Pie de atrás en una silla; baja recto y sin que la rodilla se meta hacia dentro.', { ...RODILLA, hard: true }],
  ['zancadas', 'Zancadas', 'cuadriceps', PC, 'c', UN, 'Paso largo, tronco recto y empuja con el talón de delante.', RODILLA],
  ['zancada-smith', 'Zancada en máquina Smith', 'cuadriceps', MAQ, 'c', UN, 'Un pie adelantado; baja en vertical y no juntes los pies entre repeticiones.', RODILLA],
  ['prensa-una-pierna', 'Prensa a una pierna', 'cuadriceps', MAQ, 'c', UN, 'Baja despacio sin girar la cadera; empieza por la pierna más débil.', RODILLA],
  ['step-up', 'Subida a cajón', 'gluteo', MAN, 'c', UN, 'Empuja con el pie de arriba, sin ayudarte con el de abajo.', RODILLA],
  ['extension-cuad', 'Extensión de cuádriceps', 'cuadriceps', MAQ, 'a', IS, 'Estira la rodilla del todo, aguanta un segundo y baja lento.', RODILLA],
  ['wall-sit', 'Sentadilla isométrica en pared', 'cuadriceps', PC, 'a', IS, 'Espalda en la pared y rodillas a 90 grados; aguanta sin dejar de respirar.', { ...RODILLA, seconds: true }],
  ['curl-femoral', 'Curl femoral tumbado', 'femoral', MAQ, 'a', IS, 'Cadera pegada al banco; lleva el talón hacia el glúteo.'],
  ['curl-femoral-sentado', 'Curl femoral sentado', 'femoral', MAQ, 'a', IS, 'Muslos sujetos; baja el rodillo del todo y vuelve despacio.'],
  ['curl-femoral-fitball', 'Curl femoral deslizando los pies', 'femoral', PC, 'a', IS, 'Talones sobre una toalla; desliza los pies con la cadera arriba.'],
  ['aductores', 'Aductores en máquina', 'aductor', MAQ, 'a', IS, 'Cierra las piernas sin golpe y controla la apertura.'],
  ['abductores', 'Abductores en máquina', 'gluteo', MAQ, 'a', IS, 'Abre las piernas con el tronco algo inclinado hacia delante.'],
  ['patada-gluteo-polea', 'Patada de glúteo en polea', 'gluteo', POL, 'a', IS, 'Abdomen firme; lleva la pierna atrás sin arquear la espalda.'],
  // ---- Gemelos ----
  ['gemelos-maquina', 'Gemelos en máquina', 'gemelo', MAQ, 'a', IS, 'Baja el talón todo lo que puedas y para un segundo arriba.'],
  ['gemelos-prensa', 'Gemelos en prensa', 'gemelo', MAQ, 'a', IS, 'Solo la punta del pie en la plataforma y rodillas casi estiradas.'],
  ['gemelos-sentado', 'Gemelos sentado', 'soleo', MAQ, 'a', IS, 'Rodillas a 90 grados; sube y baja sin rebotar.'],
  ['gemelos-manc', 'Elevación de talones con mancuernas', 'gemelo', MAN, 'a', IS, 'En un escalón, para bajar el talón por debajo de la punta.'],
  ['gemelos-libre', 'Elevación de talones', 'gemelo', PC, 'a', IS, 'A una pierna si con dos te resulta fácil; para un segundo arriba.'],
  // ---- Abdominales ----
  ['crunch', 'Crunch abdominal', 'recto', PC, 'a', CO, 'Despega los omóplatos llevando las costillas a la cadera, sin tirar del cuello.'],
  ['crunch-maquina', 'Crunch en máquina', 'recto', MAQ, 'a', CO, 'Dobla el tronco con el abdomen, no con los brazos.'],
  ['crunch-polea', 'Crunch en polea', 'recto', POL, 'a', CO, 'De rodillas, lleva los codos hacia los muslos doblando el tronco.'],
  ['elev-piernas', 'Elevaciones de piernas colgado', 'recto', PC, 'a', CO, 'Sube las piernas enrollando la cadera, sin balanceo.', { ...BARRA_FIJA, hard: true }],
  ['elev-rodillas', 'Elevaciones de rodillas colgado', 'recto', PC, 'a', CO, 'Rodillas al pecho y baja despacio para no balancearte.', BARRA_FIJA],
  ['giros-rusos', 'Giros rusos', 'oblicuo', PC, 'a', CO, 'Tronco inclinado y espalda recta; gira los hombros, no solo las manos.', LUMBAR],
  ['plancha-lateral', 'Plancha lateral', 'oblicuo', PC, 'a', CO, 'Codo bajo el hombro y cadera alta; el tiempo es por lado.', { seconds: true }],
  ['pallof', 'Press Pallof', 'oblicuo', POL, 'a', CO, 'De lado a la polea, estira los brazos sin dejar que el tronco gire.'],
  ['plancha', 'Plancha', 'estabilidad', PC, 'a', CO, 'Cuerpo recto, glúteos apretados y respira sin soltar el abdomen.', { seconds: true }],
  ['escaladores', 'Escaladores', 'estabilidad', PC, 'a', CO, 'Manos bajo los hombros y rodillas al pecho, a ritmo constante.', { seconds: true }],
  ['dead-bug', 'Dead bug', 'estabilidad', PC, 'a', CO, 'Zona lumbar pegada al suelo mientras estiras brazo y pierna contrarios.'],
  ['rueda-abdominal', 'Rueda abdominal', 'estabilidad', PC, 'a', CO, 'Abdomen apretado; avanza solo hasta donde no se arquee la espalda.', { ...LUMBAR, hard: true, needs: 'Rueda abdominal' }]
];

/** Dificultad: 1 fácil (máquina o polea), 2 media, 3 difícil. */
const difficultyOf = (equipment, extra) => extra.hard ? 3 : [MAQ, POL].includes(equipment) ? 1 : 2;

export const EXERCISES = ROWS.map(([id, name, zone, equipment, kind, pattern, cue, extra = {}]) => ({
  id, name, muscle: ZONES[zone].muscle, zone, equipment,
  kind: kind === 'c' ? 'compuesto' : 'aislamiento',
  pattern, stress: extra.stress || [],
  difficulty: difficultyOf(equipment, extra),
  unit: extra.seconds ? 'seg' : 'reps',
  needs: extra.needs || '',
  starter: !!extra.starter,
  cue, source: 'propio'
}));
