/**
 * paginas/recuperar.js
 * «He olvidado la contraseña»: envía un enlace para poner otra. La respuesta es la misma exista o no una
 * cuenta con ese correo, para que nadie pueda averiguar quién usa la app.
 */
import { access } from '../componentes/acceso.js';
import { account } from '../servicios/cuenta.js';
import { ui } from '../utilidades/ui.js';

export function inicializar(view) {
  let stop = null;
  access.mount(view, {
    title: 'Pon otra contraseña',
    text: 'Escribe el correo de tu cuenta y te enviamos un enlace para cambiarla.',
    fields: access.emailField(),
    schema: { email: access.rules.email },
    button: 'Enviar el enlace', busy: 'Enviando…',
    after: '<p class="access-after"><a href="#/entrar">Volver a iniciar sesión</a></p>',
    async onSubmit({ email }) {
      await account.recover(email);
      stop = access.mailSent(view, {
        text: 'Si hay una cuenta con <b>' + ui.esc(email) + '</b>, te llega un enlace para poner una contraseña nueva.',
        again: () => account.recover(email),
        back: '<p class="access-after">¿Te has equivocado de correo? <a href="#/recuperar" data-retry>Escribirlo otra vez</a><br><a href="#/entrar">Volver a iniciar sesión</a></p>'
      });
      view.querySelector('[data-retry]').addEventListener('click', e => { e.preventDefault(); stop(); inicializar(view); });
    }
  });
  return () => { if (stop) stop(); };
}

export const nav = '';
export const titulo = 'Recuperar la contraseña';
