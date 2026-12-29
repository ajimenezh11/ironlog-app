/**
 * componentes/acceso.js
 * Formularios de la cuenta, en la pizarra. Los comparten crear cuenta, iniciar sesión, recuperar la
 * contraseña y poner una nueva.
 *
 *   access.mount(view, { title, text, fields, schema, extra, button, busy, after, onSubmit })
 *     onSubmit(datos) hace el trabajo. Si falla, el mensaje sale encima del botón. Si va bien, el botón se
 *     queda ocupado: lo siguiente es cambiar de pantalla.
 *   access.mailSent(view, { title, text, again, back })  «Mira tu correo», con el botón para pedir otro
 *   access.email     lo último que se escribió, para no repetirlo al pasar de una pantalla a otra
 *   access.notice    aviso que sale en el próximo formulario
 */
import { forms } from '../servicios/formularios.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const r = validation.rules;
const AGAIN_SECONDS = 60; // Supabase no envía dos correos a la misma persona en menos de un minuto

// Las primeras que prueba quien quiere entrar en una cuenta ajena
const COMMON = ['12345678', '123456789', '1234567890', '11111111', '00000000', 'password', 'password1', 'contraseña', 'qwertyui', 'qwertyuiop', 'asdfghjk', 'iloveyou', 'tequiero', 'ironlog1', 'ironlog123'];

const rules = {
  email: [r.required('Escribe tu correo'), r.custom(v => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : 'Al correo le falta algo: tiene que ser como nombre@ejemplo.com'))],
  password: [r.required('Escribe tu contraseña')],
  newPassword: [
    r.required('Escribe una contraseña'), r.minLength(8),
    r.custom((v, data) => (COMMON.includes(v.toLowerCase()) || v.toLowerCase() === (data.email || '').toLowerCase() ? 'Esa es de las primeras que se prueban. Pon otra más difícil' : null))
  ]
};

const emailField = () => `
  <div class="field" data-field="email">
    <label for="a-email">Correo</label>
    <input class="input" id="a-email" name="email" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" value="${esc(access.email)}">
    <p class="field-error" id="err-email" hidden></p>
  </div>`;

/** Contraseña con el botón para verla. fresh: es nueva, así que el navegador puede proponer una. */
const passwordField = ({ name = 'password', label = 'Contraseña', fresh = false } = {}) => `
  <div class="field" data-field="${name}">
    <label for="a-${name}">${label}${fresh ? ' <span class="muted">8 caracteres o más</span>' : ''}</label>
    <div class="pass">
      <input class="input" id="a-${name}" name="${name}" type="password" autocomplete="${fresh ? 'new-password' : 'current-password'}" autocapitalize="none" spellcheck="false" maxlength="72">
      <button class="pass-show" type="button" data-show="a-${name}" aria-pressed="false" aria-label="Ver lo que escribo en ${esc(label.toLowerCase())}">Ver</button>
    </div>
    <p class="field-error" id="err-${name}" hidden></p>
  </div>`;

/** Botones «Ver» de las contraseñas que haya dentro de un elemento. */
function showable(root) {
  root.addEventListener('click', e => {
    const button = e.target.closest('[data-show]');
    if (!button) return;
    const input = root.querySelector('#' + button.dataset.show);
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.textContent = visible ? 'Ocultar' : 'Ver';
    button.setAttribute('aria-pressed', String(visible));
    input.focus();
  });
}

function mount(view, { title, text = '', fields, schema, extra = '', button, busy, after = '', onSubmit }) {
  ui.setTopbar('');
  view.innerHTML = `
    <div class="access">
      <form class="board" novalidate>
        <div class="board-in">
          <h1 class="h-sm">${esc(title)}</h1>
          ${text ? '<p class="access-text">' + esc(text) + '</p>' : ''}
          <p class="note access-note" id="note" role="status" hidden>${icon('info')}<span></span></p>
          <div class="access-fields">${fields}</div>
          <p class="note access-error" id="problem" role="alert" hidden>${icon('aviso')}<span></span></p>
          ${extra}
        </div>
        <button class="tray" type="submit">${esc(button)}</button>
      </form>
      ${after}
    </div>`;
  const form = view.querySelector('form'), problem = form.querySelector('#problem');
  const say = (box, message) => { box.querySelector('span').textContent = message; box.hidden = !message; };
  say(form.querySelector('#note'), access.notice);
  access.notice = '';
  showable(form);
  forms.liveClear(form);
  form.addEventListener('input', e => { if (e.target.name === 'email') access.email = e.target.value.trim(); say(problem, ''); });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    say(problem, '');
    const data = forms.submit(form, schema);
    if (!data) return;
    forms.setBusy(form, true, busy);
    try {
      await onSubmit(data);
    } catch (err) {
      if (!form.isConnected) return;
      forms.setBusy(form, false);
      say(problem, err.message);
    }
  });
  return form;
}

function mailSent(view, { title = 'Mira tu correo', text, again, back }) {
  ui.setTopbar('');
  view.innerHTML = `
    <div class="access">
      <section class="board">
        <div class="board-in">
          <h1 class="h-sm" tabindex="-1">${esc(title)}</h1>
          <p class="access-text">${text}</p>
          <p class="access-text">Puede tardar un par de minutos. Si no lo ves, mira en la carpeta de spam.</p>
          <p class="note access-error" id="problem" role="alert" hidden>${icon('aviso')}<span></span></p>
        </div>
        <button class="tray" type="button" id="again"></button>
      </section>
      ${back}
    </div>`;
  view.querySelector('h1').focus();
  const button = view.querySelector('#again'), problem = view.querySelector('#problem');
  let left = AGAIN_SECONDS, timer = 0;
  function tick() {
    button.disabled = left > 0;
    button.textContent = left > 0 ? 'Enviar otra vez en ' + left + ' s' : 'Enviar otra vez';
    if (left-- > 0) timer = setTimeout(tick, 1000);
  }
  tick();
  button.addEventListener('click', async () => {
    problem.hidden = true;
    button.disabled = true;
    button.textContent = 'Enviando…';
    try {
      await again();
      left = AGAIN_SECONDS;
    } catch (err) {
      problem.querySelector('span').textContent = err.message;
      problem.hidden = false;
      left = 0;
    }
    if (button.isConnected) tick();
  });
  return () => clearTimeout(timer);
}

export const access = { email: '', notice: '', rules, emailField, passwordField, showable, mount, mailSent };
