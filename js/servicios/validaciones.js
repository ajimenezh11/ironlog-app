/**
 * servicios/validaciones.js
 * Reglas de validación reutilizables. Cada regla recibe el valor (ya recortado)
 * y devuelve un texto de error o null. Un "esquema" es { campo: [reglas] }.
 * La misma validación sirve para cualquier formulario de la aplicación.
 */
const isEmpty = v => v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0);

const rules = {
  required: (msg) => v => isEmpty(v) ? (msg || 'Este campo es obligatorio') : null,
  minLength: (n) => v => !isEmpty(v) && String(v).length < n ? 'Escribe al menos ' + n + ' caracteres' : null,
  maxLength: (n) => v => !isEmpty(v) && String(v).length > n ? 'Máximo ' + n + ' caracteres' : null,
  oneOf: (list, msg) => v => !isEmpty(v) && !list.map(String).includes(String(v)) ? (msg || 'Elige una opción de la lista') : null,
  /** Número dentro de un rango; integer=true exige número entero. */
  number: (min, max, { integer = false, unit = '' } = {}) => v => {
    if (isEmpty(v)) return null;
    const n = Number(v);
    if (!Number.isFinite(n)) return 'Escribe un número';
    if (integer && !Number.isInteger(n)) return 'Escribe un número entero';
    if (n < min || n > max) return 'Debe estar entre ' + min + ' y ' + max + (unit ? ' ' + unit : '');
    return null;
  },
  /** Lista de casillas marcadas con un mínimo y un máximo. */
  count: (min, max, what) => v => {
    const n = Array.isArray(v) ? v.length : 0;
    if (n < min || n > max) return 'Marca entre ' + min + ' y ' + max + ' ' + (what || 'opciones');
    return null;
  },
  /** Regla personalizada: fn(v, data) devuelve error o null. */
  custom: (fn) => fn
};

/** Valida todos los campos y devuelve { campo: mensaje } solo con los que fallan. */
function validate(data, schema) {
  const errors = {};
  Object.entries(schema).forEach(([field, list]) => {
    for (const rule of list) {
      const msg = rule(data[field], data);
      if (msg) { errors[field] = msg; break; }
    }
  });
  return errors;
}

export const validation = { rules, validate };
