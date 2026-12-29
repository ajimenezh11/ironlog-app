/**
 * logica/discos.js
 * Qué discos poner en la barra para llegar a un peso y con qué series calentar.
 */

/** Discos de un gimnasio, del más pesado al más ligero (kg). */
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * Discos de cada lado: loadBar(82.5, 20) → { side: [25, 5, 1.25], bar: 20, missing: 0 }.
 * missing son los kilos que no se pueden montar con esos discos. Con menos peso que la barra, null.
 */
export function loadBar(kg, bar = 20, plates = PLATES) {
  let left = (kg - bar) / 2;
  if (!(left >= 0)) return null;
  const side = [];
  plates.forEach(p => { while (left >= p - 0.001) { side.push(p); left -= p; } });
  return { side, bar, missing: Math.round(left * 200) / 100 };
}

/**
 * Series de calentamiento antes de un ejercicio pesado: pocas repeticiones y cada vez más cerca del
 * peso de trabajo. bar: peso de la barra, o 0 si es máquina o mancuernas.
 */
export function warmupSets(kg, bar = 0) {
  if (!(kg >= 20)) return [];
  const step = bar ? 2.5 : kg >= 40 ? 5 : 1;
  const at = part => Math.max(bar, Math.round(kg * part / step) * step);
  const plan = bar && kg >= bar * 2 ? [[0, 10], [0.5, 6], [0.7, 4], [0.85, 2]] : [[0.5, 8], [0.75, 4]];
  return plan.map(([part, reps]) => ({ kg: at(part), reps })).filter((s, i, all) => s.kg < kg && (i === 0 || s.kg > all[i - 1].kg));
}
