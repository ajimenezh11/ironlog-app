/**
 * paginas/entrar.js
 * Iniciar sesión. Si la cuenta está sin activar, se puede pedir otra vez el correo.
 */
import { access } from '../componentes/acceso.js';
import { toast } from '../componentes/toast.js';
import { account } from '../servicios/cuenta.js';

export function inicializar(view) {
  const form = access.mount(view, {
    title: 'Inicia sesión',
    fields: access.emailField() + access.passwordField() + '<p class="small"><a href="#/recuperar">He olvidado la contraseña</a></p>',
    schema: { email: access.rules.email, password: access.rules.password },
    extra: '<button class="btn access-extra" type="button" id="resend" hidden>Enviarme otra vez el correo</button>',
    button: 'Entrar', busy: 'Entrando…',
    after: '<p class="access-after">¿No tienes cuenta? <a href="#/registro">Créala</a></p>',
    async onSubmit({ email, password }) {
      try {
        await account.enter(email, password); // app.js carga sus datos y abre la página de inicio
      } catch (err) {
        form.querySelector('#resend').hidden = err.code !== 'email_not_confirmed';
        throw err;
      }
    }
  });
  form.querySelector('#resend').addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await account.resend(access.email);
      button.hidden = true;
      toast.show('Correo enviado. Mira también en spam', 'ok');
    } catch (err) {
      toast.show(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
}

export const nav = '';
export const titulo = 'Iniciar sesión';
