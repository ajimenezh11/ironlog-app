/**
 * paginas/registro.js
 * Crear una cuenta con correo y contraseña. Después hay que activarla con el enlace que llega al correo.
 */
import { access } from '../componentes/acceso.js';
import { account } from '../servicios/cuenta.js';
import { ui } from '../utilidades/ui.js';

const CONSENT = `
  <div class="field" data-field="consent">
    <label class="consent"><input type="checkbox" name="consent"><span>Tengo 16 años o más y acepto que IronLog guarde mis entrenamientos, mis medidas, mis molestias y mis comidas para hacerme el plan y enseñarme mi progreso.</span></label>
    <p class="field-error" id="err-consent" hidden></p>
    <p class="small"><a href="#/privacidad">Qué se guarda y cómo se borra</a></p>
  </div>`;

export function inicializar(view) {
  let stop = null;
  access.mount(view, {
    title: 'Crea tu cuenta',
    fields: access.emailField() + access.passwordField({ fresh: true }) + CONSENT,
    schema: {
      email: access.rules.email,
      password: access.rules.newPassword,
      consent: [v => (v ? null : 'Para crear la cuenta hay que marcar esta casilla')]
    },
    button: 'Crear cuenta', busy: 'Creando tu cuenta…',
    after: '<p class="access-after">¿Ya tienes cuenta? <a href="#/entrar">Inicia sesión</a></p>',
    async onSubmit({ email, password }) {
      if (await account.register(email, password) === 'dentro') return; // app.js abre la página de inicio
      stop = access.mailSent(view, {
        text: 'Te hemos enviado un enlace a <b>' + ui.esc(email) + '</b>. Ábrelo para activar la cuenta. Si ya tenías una con ese correo, no te llega nada nuevo: inicia sesión.',
        again: () => account.resend(email),
        back: '<p class="access-after">¿Te has equivocado de correo? <a href="#/registro" data-retry>Escribirlo otra vez</a><br>¿Ya la has activado? <a href="#/entrar">Inicia sesión</a></p>'
      });
      view.querySelector('[data-retry]').addEventListener('click', e => { e.preventDefault(); stop(); inicializar(view); });
    }
  });
  return () => { if (stop) stop(); };
}

export const nav = '';
export const titulo = 'Crear cuenta';
