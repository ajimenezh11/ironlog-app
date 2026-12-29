/**
 * paginas/bienvenida.js
 * Lo primero que ve quien no ha entrado: qué hace IronLog y cómo empezar, con cuenta o probándola sin ella.
 * La frase de la pizarra lleva marcado lo mismo que marca la app al escribirla en Crear.
 */
import { env } from '../environment.js';
import { account } from '../servicios/cuenta.js';
import { ui } from '../utilidades/ui.js';

const { icon } = ui;

const FEATURES = [
  ['Plan', 'Cuatro semanas con tus días, tu material y tus molestias. Si algo no te va, se lo dices y lo cambia.'],
  ['Entreno', 'Qué toca hoy, con cuántos kilos, qué discos poner a cada lado y cuánto descansar.'],
  ['Comida', 'Las calorías y la proteína del día, buscando el alimento o leyendo su código de barras.'],
  ['Progreso', 'En qué ejercicios subes, cómo va tu peso y qué músculos ya están descansados.']
];

const chev = '<span class="chev">' + icon('siguiente') + '</span>';

export function inicializar(view) {
  const withAccounts = account.ready;
  ui.setTopbar(withAccounts ? '<a class="btn sm ghost" href="#/entrar">Entrar</a>' : '');
  view.innerHTML = `
    <div class="home welcome">
      <section class="board" aria-label="Qué es IronLog">
        <div class="board-in">
          <h1>Escribe cómo quieres entrenar y sale el plan</h1>
          <p class="welcome-ask">Quiero <mark>más pecho</mark> y <mark>hombro</mark>, <mark>4 días a la semana</mark>, <mark>una hora</mark>. <mark>Me molesta la rodilla</mark> y <mark>no quiero peso muerto</mark>.</p>
        </div>
        ${withAccounts ? '<a class="tray" href="#/registro">Crear cuenta</a>' : '<button class="tray" type="button" data-try>Probar IronLog</button>'}
      </section>
      <div class="home-side">
        ${withAccounts ? `
        <div class="rows welcome-ways">
          <a class="row" href="#/entrar"><div><b>Ya tengo cuenta</b></div>${chev}</a>
          <button class="row" type="button" data-try><div><b>Probar sin cuenta</b><p class="muted small">Con los datos de una persona inventada y sin dar tu correo. Se guarda solo en este navegador.</p></div>${chev}</button>
        </div>` : '<p class="note">' + icon('info') + '<span>Todavía no se pueden crear cuentas. Lo que apuntes se guarda solo en este navegador.</span></p>'}
        <h2 class="sr-only">Qué hace</h2>
        <dl class="welcome-list">${FEATURES.map(([name, text]) => '<div><dt>' + name + '</dt><dd>' + text + '</dd></div>').join('')}</dl>
        <p class="muted small"><a href="#/privacidad">Qué se guarda de ti y para qué</a></p>
        ${env.LOCAL ? '<p class="muted small">Estás en tu ordenador: los correos de prueba llegan a <a href="/_correo" target="_blank" rel="noopener">este buzón</a>.</p>' : ''}
      </div>
    </div>`;
  view.querySelectorAll('[data-try]').forEach(b => b.addEventListener('click', () => account.startTrial()));
}

export const nav = '';
export const titulo = 'Tu plan de gimnasio';
