/**
 * servicios/formularios.js
 * Utilidades comunes para formularios:
 *  - read(): lee los campos (texto recortado, números, casillas múltiples).
 *  - showErrors(): pinta cada error junto a su campo, marca aria-invalid
 *    y lleva el foco al primer campo con error.
 *  - fill(): rellena el formulario al editar un registro.
 *  - setBusy(): desactiva el botón de enviar mientras se guarda (evita doble envío).
 *
 * Convención del HTML: cada campo va dentro de un <div class="field" data-field="nombre">
 * con un <p class="field-error" id="err-nombre"> para su mensaje.
 */
import { validation } from './validaciones.js';

function read(form) {
  const data = {};
  Array.from(form.elements).forEach(el => {
    if (!el.name || el.matches(':disabled')) return; // también los que están en un <fieldset disabled>
    if (el.type === 'checkbox' && el.dataset.multi !== undefined) {
      data[el.name] = data[el.name] || [];
      if (el.checked) data[el.name].push(el.value);
    } else if (el.type === 'checkbox') {
      data[el.name] = el.checked;
    } else if (el.type === 'radio') {
      if (el.checked) data[el.name] = el.value;
      else if (!(el.name in data)) data[el.name] = '';
    } else {
      data[el.name] = el.value.trim();
    }
  });
  return data;
}

function fieldBox(form, name) {
  return form.querySelector('[data-field="' + name + '"]');
}

function clearErrors(form) {
  form.querySelectorAll('.field.has-error').forEach(f => f.classList.remove('has-error'));
  form.querySelectorAll('[aria-invalid="true"]').forEach(el => el.removeAttribute('aria-invalid'));
  form.querySelectorAll('.field-error').forEach(p => { p.textContent = ''; p.hidden = true; });
}

function showErrors(form, errors) {
  clearErrors(form);
  let first = null;
  Object.entries(errors).forEach(([name, msg]) => {
    const box = fieldBox(form, name);
    if (!box) return;
    box.classList.add('has-error');
    const p = box.querySelector('.field-error');
    if (p) { p.textContent = msg; p.hidden = false; }
    box.querySelectorAll('input, select, textarea').forEach(el => {
      el.setAttribute('aria-invalid', 'true');
      if (p && p.id) el.setAttribute('aria-describedby', p.id);
    });
    if (!first) first = box.querySelector('input, select, textarea');
  });
  if (first) first.focus();
  return !first;
}

/** Lee, valida con el esquema y pinta los errores. Devuelve los datos o null. */
function submit(form, schema) {
  const data = read(form);
  const errors = validation.validate(data, schema);
  showErrors(form, errors);
  return Object.keys(errors).length ? null : data;
}

function fill(form, data) {
  Object.entries(data || {}).forEach(([name, value]) => {
    const els = form.querySelectorAll('[name="' + CSS.escape(name) + '"]');
    els.forEach(el => {
      if (el.type === 'checkbox' && el.dataset.multi !== undefined) el.checked = Array.isArray(value) && value.map(String).includes(el.value);
      else if (el.type === 'checkbox') el.checked = !!value;
      else if (el.type === 'radio') el.checked = String(el.value) === String(value);
      else el.value = value == null ? '' : value;
    });
  });
}

/** Al escribir en un campo con error, se limpia su mensaje. */
function liveClear(form) {
  const handler = e => {
    const box = e.target.closest('.field.has-error');
    if (!box) return;
    box.classList.remove('has-error');
    const p = box.querySelector('.field-error');
    if (p) { p.textContent = ''; p.hidden = true; }
    box.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  };
  form.addEventListener('input', handler);
  form.addEventListener('change', handler);
}

/** «Peso: debe estar entre 30 y 250 kg»: el primer error, con el nombre de su campo. */
function firstError(form) {
  const box = form.querySelector('.field.has-error');
  if (!box) return 'Revisa los datos marcados';
  const label = box.querySelector('label, legend').firstChild.textContent.replace(/\(.*/, '').trim();
  const message = box.querySelector('.field-error').textContent;
  return label + ': ' + message.charAt(0).toLowerCase() + message.slice(1);
}

/** Si alguien escribe su altura en metros (1,80), la pasa a centímetros. Devuelve si la ha cambiado. */
function toCm(input) {
  const n = Number(input.value);
  if (!(n >= 1.2 && n <= 2.3)) return false;
  input.value = Math.round(n * 100);
  return true;
}

function setBusy(form, busy, label) {
  const btn = form.querySelector('[type="submit"]');
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Guardando…'; }
  else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  btn.disabled = busy;
  form.setAttribute('aria-busy', busy ? 'true' : 'false');
}

export const forms = { read, submit, showErrors, clearErrors, fill, liveClear, firstError, toCm, setBusy };
