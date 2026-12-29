/**
 * utilidades/formato.js
 * Textos cortos que se repiten en varias pantallas: repeticiones, tiempos y pesos.
 */

/** «8–12», «20» o «30–45 s» según el ejercicio. */
export function repsText(item, ex) {
  const range = item.repsMax > item.reps ? item.reps + '–' + item.repsMax : String(item.reps);
  return range + (ex && ex.unit === 'seg' ? ' s' : '');
}

/** Descanso en minutos y segundos: 90 → «1:30». */
export const restText = seconds => Math.floor(seconds / 60) + ':' + String(Math.round(seconds % 60)).padStart(2, '0');

/** Minutos en texto corto: 45 min · 1 h · 1 h 30 min */
export function timeText(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? h + ' h' : '', m ? m + ' min' : ''].filter(Boolean).join(' ');
}

/** Peso sin ceros de más y con coma: 82.5 → «82,5». */
export const kgText = kg => String(Math.round(kg * 100) / 100).replace('.', ',');
