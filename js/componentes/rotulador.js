/**
 * componentes/rotulador.js
 * Cuadro de texto que subraya con rotulador lo que la app va entendiendo mientras escribes.
 *
 * Un <textarea> no puede llevar partes de colores: detrás se pone una copia del texto, letra a letra
 * en el mismo sitio, con los trozos entendidos dentro de <mark>. El textarea va encima, transparente.
 *
 *   const box = marker.mount(elemento, { id, name, value, placeholder, onChange(texto) → trozos })
 *   trozos = [{ start, end, label }] ordenados y sin pisarse
 */
import { ui } from '../utilidades/ui.js';

const { esc } = ui;

function mount(root, { id, name, label, value = '', placeholder, onChange }) {
  root.className = 'marker';
  root.innerHTML = `
    <div class="marker-copy" aria-hidden="true"></div>
    <textarea class="marker-text" id="${id}" name="${name}" aria-label="${esc(label)}" maxlength="600" rows="3" spellcheck="false" autocapitalize="sentences" placeholder="${esc(placeholder)}"></textarea>`;
  const copy = root.querySelector('.marker-copy');
  const area = root.querySelector('textarea');

  function update() {
    const text = area.value;
    const hits = onChange(text) || [];
    let at = 0, html = '';
    hits.forEach(h => {
      html += esc(text.slice(at, h.start)) + '<mark>' + esc(text.slice(h.start, h.end)) + '</mark>';
      at = h.end;
    });
    copy.innerHTML = html + esc(text.slice(at)) + '\n'; // el salto final evita que se pierda la última línea vacía
    area.style.height = 'auto';
    area.style.height = area.scrollHeight + 'px'; // crece con el texto: así nunca hay que desplazarlo
  }
  area.addEventListener('input', update);
  area.value = value;
  update();

  return {
    get value() { return area.value; },
    set(text) { area.value = text; update(); },
    /** Añade una frase al final, con el signo que toque. */
    add(phrase) {
      const text = area.value.trimEnd();
      const joined = !text ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : text + (/[.,;:]$/.test(text) ? ' ' : ', ') + phrase;
      area.value = joined;
      update();
      area.focus();
    },
    refresh: update,
    focus() { area.focus(); }
  };
}

export const marker = { mount };
