/**
 * utilidades/fechas.js
 * Días en formato 'AAAA-MM-DD' y siempre en hora local. No se usa toISOString()
 * porque da la fecha en UTC: a las 00:30 en España devolvería el día anterior.
 */

/** Día local de una fecha (por defecto, hoy): '2026-12-28'. */
export function isoDay(date = new Date()) {
  const d = new Date(date);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** Objeto Date de un día ISO, a mediodía para que el cambio de hora no lo mueva de día. */
export function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Suma (o resta) días a un día ISO. */
export function addDays(iso, days) {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return isoDay(d);
}

/** ¿Es un día válido? '2026-02-30' tiene el formato bien pero no existe. */
export function isDay(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && isoDay(toDate(text)) === text;
}

/** Los siete días (de lunes a domingo) de la semana de un día ISO. */
export function weekOf(iso) {
  const fromMonday = (toDate(iso).getDay() + 6) % 7; // 0 = lunes
  const monday = addDays(iso, -fromMonday);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Texto para el usuario: «Hoy», «Ayer» o «martes, 22 dic». */
export function dayTitle(iso, today = isoDay()) {
  if (iso === today) return 'Hoy';
  if (iso === addDays(today, -1)) return 'Ayer';
  if (iso === addDays(today, 1)) return 'Mañana';
  return toDate(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' });
}
