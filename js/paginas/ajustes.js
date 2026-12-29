/**
 * paginas/ajustes.js
 * Ajustes: incremento de peso, barras del gimnasio, tiempo máximo y sonido; la cuenta (cambiar la
 * contraseña, cerrar sesión y borrarla) y la copia de seguridad de todos los datos en JSON.
 * Quien prueba la app sin cuenta ve, en su lugar, cómo crearla y cómo empezar con sus propios datos.
 */
import { access } from '../componentes/acceso.js';
import { modal } from '../componentes/modal.js';
import { toast } from '../componentes/toast.js';
import { browserStorage } from '../servicios/almacen-navegador.js';
import { account } from '../servicios/cuenta.js';
import { store } from '../servicios/datos.js';
import { forms } from '../servicios/formularios.js';
import { validation } from '../servicios/validaciones.js';
import { downloadFile } from '../utilidades/descargas.js';
import { isoDay } from '../utilidades/fechas.js';
import { ui } from '../utilidades/ui.js';

const { esc } = ui;

function schema() {
  const r = validation.rules;
  return {
    increment: [r.required(), r.oneOf(['1', '1.25', '2.5', '5'])],
    barKg: [r.required('Escribe lo que pesa'), r.number(5, 30, { unit: 'kg' })],
    barZKg: [r.required('Escribe lo que pesa'), r.number(3, 20, { unit: 'kg' })],
    maxMinutes: [r.required('Escribe los minutos'), r.number(15, 240, { integer: true, unit: 'minutos' })]
  };
}

const accountHTML = () => `
  <section class="set-block" id="account">
    <h2>Tu cuenta</h2>
    <p>${esc(account.user.email)}</p>
    <p class="muted small">Lo que apuntas se guarda en tu cuenta: lo tienes en cualquier dispositivo donde entres. <a href="#/privacidad">Qué se guarda</a></p>
    <div class="row-actions">
      <a class="btn" href="#/nueva-clave">Cambiar contraseña</a>
      <button class="btn" type="button" id="leave">Cerrar sesión</button>
    </div>
    <button class="btn danger-ghost" type="button" id="remove">Borrar mi cuenta</button>
  </section>`;

const trialHTML = () => `
  <section class="set-block" id="account">
    <h2>Estás probando IronLog</h2>
    <p class="muted small">Lo que apuntes se guarda solo en este navegador. Los entrenamientos, comidas y pesos que ves al principio son de una persona inventada. <a href="#/privacidad">Tus datos</a></p>
    <div class="row-actions">
      ${account.ready ? '<a class="btn primary" href="#/registro">Crear cuenta</a>' : ''}
      <button class="btn" type="button" data-reset="empty">Quitar los datos de ejemplo</button>
      <button class="btn" type="button" data-reset="sample">Volver a ponerlos</button>
    </div>
    <button class="btn danger-ghost" type="button" id="leave">Salir de la prueba</button>
  </section>`;

/** Prueba sin cuenta: la deja vacía (catálogos y rutinas) o vuelve a los datos de ejemplo. */
async function resetTrial(empty) {
  const ok = await (empty
    ? modal.confirm('Quitar los datos de ejemplo', 'Se borran los entrenamientos, las comidas y los pesos que hay ahora, también los que hayas apuntado tú. Se quedan los catálogos y las rutinas de partida.', 'Quitarlos', true)
    : modal.confirm('Volver a los datos de ejemplo', 'Se borra todo lo que hayas apuntado.', 'Borrar y volver', true));
  if (!ok) return;
  browserStorage.clear(empty);
  store.clearDraft();
  location.reload();
}

/** Cierra la sesión o termina la prueba. Lo que haya a medias en este dispositivo se pierde: se avisa. */
async function leave(button) {
  if (store.getDraft() && !(await modal.confirm('Tienes un entrenamiento a medias', 'Solo está en este dispositivo: si sales ahora, se pierde.', 'Salir y perderlo', true))) return;
  button.disabled = true;
  try {
    await account.leave(); // app.js recarga la página
  } catch (err) {
    button.disabled = false;
    toast.show(err.message, 'error');
  }
}

/** Borrar la cuenta: se pide la contraseña, por si alguien ha cogido un móvil con la sesión abierta. */
function removeAccount() {
  const m = modal.open({
    title: 'Borrar mi cuenta',
    bodyHTML: `
      <p>Se borran tu cuenta y todo lo que has apuntado. No se puede recuperar. Si quieres guardarlo, cancela y descarga antes la copia de seguridad.</p>
      <form novalidate>
        ${access.passwordField({ label: 'Tu contraseña' })}
        <div class="modal-actions"><button class="btn ghost" type="button" data-no>Cancelar</button><button class="btn danger" type="submit">Borrar para siempre</button></div>
      </form>`
  });
  const form = m.el.querySelector('form');
  access.showable(form);
  forms.liveClear(form);
  form.querySelector('input').focus();
  form.querySelector('[data-no]').addEventListener('click', () => m.close(null));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = forms.submit(form, { password: access.rules.password });
    if (!data) return;
    forms.setBusy(form, true, 'Borrando…');
    try {
      await account.check(data.password);
      toast.later('Tu cuenta y tus datos se han borrado', 'ok');
      await account.remove(); // app.js recarga la página
    } catch (err) {
      toast.later(null);
      forms.setBusy(form, false);
      forms.showErrors(form, { password: err.code === 'invalid_credentials' ? 'Esa no es tu contraseña' : err.message });
    }
  });
}

function render(view) {
  const s = store.state.settings;
  ui.setTopbar('');

  view.innerHTML = `
    <section class="page-head"><div><h1>Ajustes</h1></div></section>

    <form class="form" id="settings-form" novalidate>
      <div class="form-grid two">
        <div class="field" data-field="increment">
          <label for="s-inc">Subir de peso de</label>
          <select class="input" id="s-inc" name="increment">
            ${[1, 1.25, 2.5, 5].map(v => `<option value="${v}">${v.toLocaleString('es-ES')} kg</option>`).join('')}
          </select>
          <p class="field-error" id="err-increment" hidden></p>
        </div>
        <div class="field" data-field="maxMinutes">
          <label for="s-max">Avisar a los</label>
          <div class="unit-input"><input class="input" id="s-max" name="maxMinutes" type="number" inputmode="numeric" min="15" max="240" step="5"><span>min</span></div>
          <p class="field-error" id="err-maxMinutes" hidden></p>
        </div>
        <div class="field" data-field="barKg">
          <label for="s-bar">Peso de la barra</label>
          <div class="unit-input"><input class="input" id="s-bar" name="barKg" type="number" inputmode="decimal" min="5" max="30" step="any"><span>kg</span></div>
          <p class="field-error" id="err-barKg" hidden></p>
        </div>
        <div class="field" data-field="barZKg">
          <label for="s-barz">Peso de la barra Z</label>
          <div class="unit-input"><input class="input" id="s-barz" name="barZKg" type="number" inputmode="decimal" min="3" max="20" step="any"><span>kg</span></div>
          <p class="field-error" id="err-barZKg" hidden></p>
        </div>
      </div>
      <p class="muted small">Con el peso de las barras se calculan los discos que tienes que poner a cada lado.</p>
      <label class="switch"><input type="checkbox" name="sound"><span>Sonido al terminar el descanso</span></label>
      <div class="form-actions"><button class="btn primary" type="submit">Guardar ajustes</button></div>
    </form>

    ${account.user ? accountHTML() : trialHTML()}

    <section class="set-block">
      <h2>Copia de seguridad</h2>
      <p class="muted small">Descarga en un archivo JSON todo lo que tienes guardado: rutinas, entrenamientos, comidas y pesos.</p>
      <div class="row-actions"><button class="btn" id="export">Exportar JSON</button></div>
    </section>

    <p class="muted small set-block">Tienes ${store.exerciseList().length} ejercicios, ${store.state.routines.length} rutinas y ${store.state.sessions.length} entrenamientos.</p>
  `;

  const form = view.querySelector('#settings-form');
  forms.fill(form, { ...s, increment: String(s.increment) });
  forms.liveClear(form);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = forms.submit(form, schema());
    if (!data) return;
    forms.setBusy(form, true);
    try {
      await store.updateSettings({ increment: Number(data.increment), maxMinutes: Number(data.maxMinutes), barKg: Number(data.barKg), barZKg: Number(data.barZKg), sound: data.sound });
      toast.show('Ajustes guardados', 'ok');
    } catch (err) {
      toast.show('No se han podido guardar: ' + err.message, 'error');
    } finally {
      forms.setBusy(form, false);
    }
  });

  view.querySelector('#leave').addEventListener('click', e => leave(e.currentTarget));
  if (account.user) view.querySelector('#remove').addEventListener('click', removeAccount);
  view.querySelectorAll('[data-reset]').forEach(b => b.addEventListener('click', () => resetTrial(b.dataset.reset === 'empty')));

  view.querySelector('#export').addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await downloadFile('ironlog-copia-' + isoDay() + '.json', await store.exportJSON());
      toast.show('Copia descargada', 'ok');
    } catch (err) {
      toast.show('No se ha podido hacer la copia: ' + err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'ajustes';
export const titulo = 'Ajustes';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor, params) {
  return render(contenedor, params);
}
