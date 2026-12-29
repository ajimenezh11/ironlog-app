/**
 * paginas/confirmar.js
 * Se ha llegado con el enlace de un correo, para activar la cuenta o para cambiar la contraseña. Hay que
 * pulsar un botón: si bastase con abrir el enlace, lo gastarían los programas de correo que los revisan.
 */
import { access } from '../componentes/acceso.js';
import { toast } from '../componentes/toast.js';
import { account } from '../servicios/cuenta.js';

export function inicializar(view) {
  const type = account.pending;
  if (!type) { location.replace('#/'); return; } // recargada o abierta a mano: el enlace ya no está
  const recovery = type === 'recovery';
  access.mount(view, {
    title: recovery ? 'Cambia tu contraseña' : 'Activa tu cuenta',
    text: recovery ? 'Pulsa para entrar y poner una contraseña nueva.' : 'Pulsa para activarla y entrar en IronLog.',
    fields: '', schema: {},
    button: recovery ? 'Continuar' : 'Activar mi cuenta', busy: 'Un momento…',
    after: recovery ? '<p class="access-after"><a href="#/recuperar">Pedir otro enlace</a></p>' : '<p class="access-after"><a href="#/entrar">Iniciar sesión</a></p>',
    async onSubmit() {
      await account.confirm(); // app.js abre la página que toca
      if (!recovery) toast.show('Cuenta activada: ' + account.user.email, 'ok');
    }
  });
}

export const nav = '';
export const titulo = 'Enlace del correo';
