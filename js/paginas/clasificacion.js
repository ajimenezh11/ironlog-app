/**
 * paginas/clasificacion.js
 * Clasificación (#/progreso/clasificacion): los rangos de quienes han querido apuntarse, en el global o en un
 * músculo. Quien no se apunta puede mirarla, pero no sale en ella. Para apuntarse basta con elegir un apodo.
 */
import { badge } from '../componentes/insignia.js';
import { modal } from '../componentes/modal.js';
import { subnav } from '../componentes/subnav.js';
import { tabla } from '../componentes/tabla.js';
import { toast } from '../componentes/toast.js';
import { RANKED, rankOf } from '../logica/rangos.js';
import { ALIAS, board, isStale } from '../servicios/clasificacion.js';
import { forms } from '../servicios/formularios.js';
import { ranks } from '../servicios/rangos.js';
import { validation } from '../servicios/validaciones.js';
import { ui } from '../utilidades/ui.js';

const { esc, icon } = ui;
const label = list => (list === 'global' ? 'Global' : ui.muscleLabel(list));
const where = list => (list === 'global' ? 'en el global' : 'en ' + label(list).toLowerCase());
let list = 'global'; // la que se está viendo: se recuerda al volver

const r = validation.rules;
const SCHEMA = { alias: [r.required('Escribe un apodo'), r.minLength(ALIAS.min), r.maxLength(ALIAS.max),
  r.custom(v => (ALIAS.pattern.test(v) ? null : 'Usa letras, números, espacios, puntos o guiones, y que empiece y acabe en letra o número'))] };

const aliasField = value => `
  <div class="field" data-field="alias"><label for="alias">Tu apodo</label>
    <input class="input" id="alias" name="alias" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="${ALIAS.max}" value="${esc(value)}">
    <p class="field-error" id="err-alias" hidden></p>
    <p class="muted small">Si no quieres que te reconozcan, no pongas tu nombre.</p></div>`;

const boardHTML = (title, text, tray, inside = '') => `
  <section class="board" aria-label="Tu puesto"><div class="board-in"><h1>${esc(title)}</h1><p class="today-text">${esc(text)}</p>${inside}</div>${tray}</section>`;

function rowHTML(row) {
  const rank = rankOf(row.points);
  return `<tr${row.mine ? ' class="me"' : ''}><td class="row-n">${row.place}</td>
    <td><div class="who">${badge(rank)}<div><b>${esc(row.alias)}</b>${row.mine ? ' <span class="tag ok">Tú</span>' : ''}<small>${esc(rank.label)}</small></div></div></td>
    <td class="num row-n">${row.points}</td></tr>`;
}

/** La tabla. Si tu puesto está más abajo de los que salen, una fila de puntos avisa del salto. */
function tableHTML(rows) {
  const jump = rows.findIndex((row, i) => i && row.place > rows[i - 1].place + rows.filter(x => x.place === rows[i - 1].place).length);
  return `<table class="table ranking"><caption class="sr-only">Clasificación: ${esc(label(list))}</caption>
    <thead><tr><th scope="col">Puesto</th><th scope="col">Apodo</th><th scope="col" class="num">Puntos</th></tr></thead>
    <tbody>${rows.map((row, i) => (i === jump ? '<tr class="jump" aria-hidden="true"><td colspan="3">…</td></tr>' : '') + rowHTML(row)).join('')}</tbody></table>`;
}

function render(view) {
  let alive = true, me = null, all = null;
  ui.setTopbar('');
  view.innerHTML = `${subnav.html('progreso', '#/progreso/rangos')}
    <p class="back"><a class="link" href="#/progreso/rangos">${icon('anterior')} Mis rangos</a></p>
    <div id="mine"></div>
    ${board.open ? `<section aria-labelledby="t-list">
      <div class="section-head"><h2 id="t-list">Clasificación</h2><p class="muted small" id="people" role="status"></p></div>
      <label class="select-label">Qué se compara
        <select class="input" id="list">${['global', ...RANKED].map(k => '<option value="' + k + '"' + (k === list ? ' selected' : '') + '>' + esc(label(k)) + '</option>').join('')}</select></label>
      <div id="rows"></div>
      <div class="row-actions" id="manage" hidden><button class="btn" type="button" id="rename">Cambiar apodo</button><button class="btn danger-ghost" type="button" id="leave">Quitarme de la lista</button></div>
    </section>` : ''}`;
  const mine = view.querySelector('#mine');

  if (!board.open) {
    mine.innerHTML = boardHTML('Compárate con los demás', 'La clasificación es entre personas de verdad, así que hace falta una cuenta. Después eliges tú si quieres salir en ella.',
      '<a class="tray" href="#/registro"><span>Crear cuenta</span></a>');
    return null;
  }
  const rowsBox = view.querySelector('#rows'), people = view.querySelector('#people'), manage = view.querySelector('#manage');

  /** Lo que va en la pizarra: apuntarse o, si ya estás, tu puesto en la lista que se ve. */
  function drawMine(rows) {
    manage.hidden = !me;
    if (me) {
      const own = rows.find(row => row.mine);
      const rank = own && rankOf(own.points);
      mine.innerHTML = own
        ? boardHTML('Puesto ' + own.place + ' de ' + own.people, rank.label + ' ' + where(list) + '.' + (rank.next ? ' Te faltan ' + rank.left + (rank.left === 1 ? ' punto' : ' puntos') + ' para ' + rank.next + '.' : '') + ' Los demás te ven como ' + me.alias + '.',
          '<a class="tray" href="#/progreso/rangos"><span>Ver mis rangos</span></a>')
        : boardHTML('Sin puesto ' + where(list), list === 'global' ? 'Guarda un entrenamiento y volverás a aparecer.' : 'Haz un ejercicio de ' + label(list).toLowerCase() + ' y aparecerás en esta lista.',
          '<a class="tray" href="#/"><span>Ver qué toca hoy</span></a>');
      return;
    }
    if (!all || !all.measured.length) {
      mine.innerHTML = boardHTML('Aún no puedes apuntarte', 'Primero necesitas tener rango en algún músculo.', '<a class="tray" href="#/progreso/rangos"><span>Ver mis rangos</span></a>');
      return;
    }
    if (mine.querySelector('form')) return; // no se borra lo que se esté escribiendo
    mine.innerHTML = `
      <form class="board" id="join" novalidate aria-label="Apuntarme a la clasificación">
        <div class="board-in"><h1>Apúntate</h1><p class="today-text">Quien tenga cuenta verá tu apodo y tus rangos. Nunca tu correo, tu peso ni tus entrenamientos.</p>
          <div class="form">${aliasField('')}</div></div>
        <button class="tray" type="submit">Apuntarme</button>
      </form>`;
    const form = mine.querySelector('form');
    forms.liveClear(form);
    form.addEventListener('submit', async e => { e.preventDefault(); if (await saveAlias(form)) toast.show('Te has apuntado a la clasificación', 'ok'); });
  }

  /** Guarda el apodo (y los puntos). Si ya lo tiene otra persona, lo dice junto al campo. */
  async function saveAlias(form) {
    const field = form.elements.alias;
    field.value = field.value.replace(/\s+/g, ' ');
    const data = forms.submit(form, SCHEMA);
    if (!data) return false;
    forms.setBusy(form, true);
    try {
      await board.join(data.alias, all);
      await load();
      return true;
    } catch (err) {
      forms.setBusy(form, false);
      forms.showErrors(form, { alias: err.message });
      return false;
    }
  }

  async function drawRows() {
    const wanted = list;
    if (!rowsBox.querySelector('table')) tabla.state(rowsBox, 'loading', 'Cargando la clasificación…');
    const rows = await board.top(wanted);
    if (!alive || wanted !== list) return;
    people.textContent = rows.length ? rows[0].people + (Number(rows[0].people) === 1 ? ' persona' : ' personas') : '';
    if (rows.length) rowsBox.innerHTML = tableHTML(rows);
    else tabla.state(rowsBox, 'empty', list === 'global' ? 'Todavía no se ha apuntado nadie.' : 'Todavía no hay nadie con rango ' + where(list) + '.');
    drawMine(rows);
  }

  const guard = async task => {
    try { await task(); } catch (err) {
      if (!alive) return;
      tabla.state(rowsBox, 'error', err.message, '<button class="btn sm" type="button" id="retry">Reintentar</button>');
      rowsBox.querySelector('#retry').addEventListener('click', () => { rowsBox.innerHTML = ''; guard(load); });
    }
  };
  async function load() {
    const [own, result] = await Promise.all([board.mine(), ranks.load()]);
    all = result.all;
    if (own && all && isStale(own, all)) await board.sync(all);
    if (!alive) return;
    me = own;
    if (me) mine.innerHTML = '';
    await drawRows();
  }

  view.querySelector('#list').addEventListener('change', e => { list = e.target.value; guard(drawRows); });
  view.querySelector('#rename').addEventListener('click', () => {
    const dialog = modal.open({ title: 'Cambiar apodo', bodyHTML: '<form novalidate>' + aliasField(me.alias) + '<div class="modal-actions"><button class="btn ghost" type="button" data-a="no">Cancelar</button><button class="btn primary" type="submit">Guardar</button></div></form>' });
    const form = dialog.el.querySelector('form');
    forms.liveClear(form);
    form.elements.alias.select();
    form.querySelector('[data-a=no]').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async e => { e.preventDefault(); if (await saveAlias(form)) { dialog.close(); toast.show('Apodo cambiado', 'ok'); } });
  });
  view.querySelector('#leave').addEventListener('click', async () => {
    if (!await modal.confirm('Quitarme de la lista', 'Se borran tu apodo y tus puntos de la clasificación. Tus rangos siguen igual y puedes volver a apuntarte.', 'Quitarme', true)) return;
    try {
      await board.leave();
      await load();
      toast.show('Te has quitado de la clasificación', 'ok');
    } catch (err) { toast.show('No se ha podido hacer: ' + err.message, 'error'); }
  });
  guard(load);
  return () => { alive = false; };
}

/** Menú que se marca como activo, título de la pestaña y columna estrecha en escritorio. */
export const nav = 'progreso';
export const titulo = 'Clasificación';
export const narrow = true;

/** Punto de entrada: el enrutador de app.js la llama al abrir la página. */
export function inicializar(contenedor) {
  return render(contenedor);
}
