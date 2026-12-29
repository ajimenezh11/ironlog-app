/**
 * paginas/privacidad.js
 * Aviso de privacidad. ES UN BORRADOR: está escrito para esta app, pero no lo ha hecho un abogado. Antes de
 * abrirla al público tiene que revisarlo alguien que sepa (doc/poner-en-internet.md).
 * Si cambia lo que se guarda o para qué, hay que cambiar este texto y env.PRIVACY_VERSION.
 */
import { env } from '../environment.js';
import { account } from '../servicios/cuenta.js';
import { ui } from '../utilidades/ui.js';

const { esc } = ui;
/** Un dato de js/environment.js o, si falta, el hueco a la vista. */
const own = key => esc(env.OWNER[key]) || '<mark>por rellenar</mark>';

export function inicializar(view) {
  ui.setTopbar('');
  const updated = new Date(env.PRIVACY_VERSION).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  view.innerHTML = `
    <article class="legal">
      <h1>Tus datos</h1>
      <p class="muted">Qué guarda IronLog de ti, para qué y cómo se borra. Texto del ${updated}.</p>

      <h2>Quién responde de ellos</h2>
      <p>${own('NAME')}. Para cualquier duda o para ejercer tus derechos, escribe a ${own('EMAIL')}.</p>

      <h2>Qué se guarda</h2>
      <ul>
        <li>Tu correo y tu contraseña. La contraseña se guarda cifrada: nadie puede leerla, tampoco quien lleva la app.</li>
        <li>Lo que escribes en la app: rutinas, entrenamientos, comidas, peso, altura, edad, sexo, objetivo y las molestias que indiques.</li>
        <li>Si te apuntas a la clasificación, el apodo que elijas, los puntos de tus rangos y el día en que te apuntaste.</li>
        <li>El día en que aceptaste este texto.</li>
      </ul>
      <p>Tu peso, tus molestias y lo que comes dicen cosas de tu salud. Por eso se te pide permiso antes de guardarlos.</p>

      <h2>Quién lo ve</h2>
      <p>Solo tú, menos en la clasificación, que está en Progreso, Rangos. Si te apuntas, quien tenga cuenta ve tu apodo, tus puntos y tu puesto, en el global y en cada músculo. No ve tu correo, tu peso, tu sexo ni tus entrenamientos. Si no te apuntas, no sales. Puedes cambiar el apodo o quitarte cuando quieras, y se borra en el momento.</p>

      <h2>Para qué</h2>
      <p>Solo para que la app funcione: hacerte el plan, enseñarte tu progreso y que lo tengas en todos tus dispositivos. El sexo y el peso sirven también para que tus rangos se comparen con marcas de personas parecidas. No se venden, no se usan para publicidad y no hay programas que midan lo que haces.</p>

      <h2>Con qué permiso</h2>
      <p>Con el tuyo, al marcar la casilla cuando creas la cuenta. Para la clasificación hace falta otro, que das al pulsar «Apuntarme». Puedes retirarlos cuando quieras: el primero, borrando la cuenta; el segundo, quitándote de la lista.</p>

      <h2>Dónde están y quién más interviene</h2>
      <ul>
        <li><b>Supabase</b> guarda las cuentas y los datos, en ${own('REGION')}.</li>
        <li><b>GitHub Pages</b> sirve la web. Los dos reciben la dirección IP desde la que te conectas.</li>
        ${env.OWNER.MAIL ? '<li><b>' + own('MAIL') + '</b> envía los correos para activar la cuenta y cambiar la contraseña.</li>' : ''}
        <li><b>Open Food Facts</b> y <b>wger</b> reciben lo que buscas, sin saber quién eres, solo cuando buscas en ellos un producto o un ejercicio.</li>
      </ul>

      <h2>Cuánto tiempo</h2>
      <p>Hasta que borres la cuenta. Al hacerlo se borra también todo lo que habías apuntado.</p>

      <h2>Qué puedes hacer</h2>
      <ul>
        <li>Ver y corregir tus datos, en la propia app.</li>
        <li>Llevártelos en un archivo: ${account.who ? '<a href="#/ajustes">Ajustes</a>' : 'Ajustes'}, «Copia de seguridad».</li>
        <li>Borrarlos: ${account.who ? '<a href="#/ajustes">Ajustes</a>' : 'Ajustes'}, «Borrar mi cuenta».</li>
        <li>Pedir otra cosa sobre ellos escribiendo al correo de arriba. Si crees que no se respetan tus derechos, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</li>
      </ul>

      <h2>Edad</h2>
      <p>Para tener cuenta hay que haber cumplido 16 años.</p>

      <h2>En tu navegador</h2>
      <p>IronLog no usa cookies de publicidad ni de seguimiento. En tu navegador se queda la sesión abierta, el entrenamiento que tengas a medias y, si pruebas la app sin cuenta, lo que apuntes.</p>

      <h2>No es un consejo médico</h2>
      <p>Los planes y las calorías se calculan con reglas generales. Si tienes una lesión o una enfermedad, tomas medicación o estás embarazada, habla antes con tu médico.</p>
      <p class="legal-back"><a class="btn" href="${account.who ? '#/ajustes' : '#/bienvenida'}">Volver</a></p>
    </article>`;
}

export const nav = '';
export const titulo = 'Tus datos';
export const narrow = true;
