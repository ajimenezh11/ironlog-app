/**
 * paginas/nueva-clave.js
 * Cambiar la contraseña. Se llega desde el enlace de «he olvidado la contraseña» o desde Ajustes; en ese
 * caso se pide antes la actual, por si alguien ha cogido un móvil con la sesión abierta.
 */
import { access } from '../componentes/acceso.js';
import { toast } from '../componentes/toast.js';
import { account } from '../servicios/cuenta.js';

export function inicializar(view) {
  const forgotten = account.recovering;
  access.mount(view, {
    title: forgotten ? 'Pon una contraseña nueva' : 'Cambia tu contraseña',
    text: 'Es la de ' + account.user.email + '. Al cambiarla se cierra la sesión en tus otros dispositivos.',
    // El correo va oculto para que el gestor de contraseñas sepa de qué cuenta es
    fields: '<input class="sr-only" type="text" autocomplete="username" tabindex="-1" aria-hidden="true" readonly value="' + account.user.email.replace(/"/g, '&quot;') + '">' +
      (forgotten ? '' : access.passwordField({ name: 'current', label: 'Contraseña actual' })) +
      access.passwordField({ label: 'Contraseña nueva', fresh: true }),
    schema: { ...(forgotten ? {} : { current: access.rules.password }), password: access.rules.newPassword },
    button: 'Guardar contraseña', busy: 'Guardando…',
    after: '<p class="access-after"><a href="' + (forgotten ? '#/' : '#/ajustes') + '">Dejar la que tengo</a></p>',
    async onSubmit({ current, password }) {
      if (!forgotten) {
        try {
          await account.check(current);
        } catch (err) {
          throw err.code === 'invalid_credentials' ? new Error('Esa no es tu contraseña actual') : err;
        }
      }
      await account.changePassword(password);
      toast.show('Contraseña cambiada', 'ok');
      location.hash = forgotten ? '#/' : '#/ajustes';
    }
  });
}

export const nav = 'ajustes';
export const titulo = 'Cambiar la contraseña';
