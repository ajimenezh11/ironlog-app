/**
 * componentes/graficas.js
 * Gráficas dibujadas a mano con <canvas>, sin librerías externas.
 * Los colores salen de las variables CSS del sitio donde está el <canvas>: la misma gráfica sirve en
 * el suelo oscuro y en la pizarra clara.
 */
const FONT = 'px Archivo, Arial, sans-serif';

/** Colores del entorno del canvas: { accent, strong, text, grid, bg, tip, mark } */
function palette(canvas) {
  const css = getComputedStyle(canvas);
  const v = name => css.getPropertyValue(name).trim();
  return { accent: v('--accent'), dim: v('--muted'), strong: v('--text'), text: v('--muted'), grid: v('--line'), bg: v('--surface'), tip: v('--surface-2'), mark: v('--lime'), ink: v('--lime-dark') };
}

function setup(canvas, height) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || canvas.parentElement.clientWidth || 320;
  const h = height;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '13' + FONT;
  return { ctx, w, h };
}

/** Eje con números redondos y unas 4 líneas: { min, max, step }. */
function niceAxis(min, max) {
  if (min === max) { min -= 5; max += 5; }
  const raw = (max - min) * 1.1 / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= raw);
  return { min: Math.max(0, Math.floor(min / step) * step), max: Math.ceil(max / step) * step, step };
}

/** Cuadro con el valor de cada serie en el punto señalado. */
function tooltip(ctx, C, w, x, title, rows) {
  ctx.font = '600 13' + FONT;
  const width = Math.max(...[title, ...rows.map(r => r.text)].map(t => ctx.measureText(t).width)) + 34;
  const height = 26 + rows.length * 18;
  const left = Math.min(w - width - 2, Math.max(2, x > w / 2 ? x - width - 12 : x + 12));
  ctx.fillStyle = C.tip;
  roundRect(ctx, left, 6, width, height, 9);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = C.text;
  ctx.fillText(title, left + 10, 20);
  rows.forEach((r, i) => {
    const y = 40 + i * 18;
    ctx.fillStyle = r.color;
    roundRect(ctx, left + 10, y - 4, 8, 8, 2);
    ctx.fillStyle = C.strong;
    ctx.fillText(r.text, left + 24, y);
  });
}

/**
 * Gráfica de líneas. Al pasar el ratón o deslizar el dedo se marca el punto más
 * cercano y se leen sus valores.
 * labels: [textos]; series: [{ name, color: 'accent' | 'dim', values: [números], dashed?, width? }]
 * opts: { height, unit }. El último valor de la serie principal va escrito
 * y marcado con el rotulador.
 */
function line(canvas, labels, series, opts = {}) {
  const all = series.flatMap(s => s.values);
  if (!all.length) return;
  const last = labels.length - 1;
  const pad = { l: 36, r: 14, t: 26, b: 28 };
  const C = palette(canvas);
  const text = v => v.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + (opts.unit ? ' ' + opts.unit : '');
  const r = niceAxis(Math.min(...all), Math.max(...all));
  const width = () => canvas.clientWidth - pad.l - pad.r;
  const x = i => pad.l + (last === 0 ? width() / 2 : i * width() / last);

  /** Pinta la gráfica entera; active es el punto señalado (−1 si no hay ninguno). */
  function draw(active) {
    const { ctx, w, h } = setup(canvas, opts.height || 220);
    const y = v => pad.t + (1 - (v - r.min) / (r.max - r.min)) * (h - pad.t - pad.b);

    // Rejilla y eje Y
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.text; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let k = 0; r.min + k * r.step <= r.max * 1.0001; k++) {
      const v = r.min + k * r.step;
      ctx.beginPath(); ctx.moveTo(pad.l, y(v)); ctx.lineTo(w - pad.r, y(v)); ctx.stroke();
      ctx.fillText(v.toLocaleString('es-ES', { maximumFractionDigits: 2 }), pad.l - 6, y(v));
    }
    // Etiquetas X: las que quepan sin pisarse y siempre la última, que va pegada al borde
    ctx.textBaseline = 'top';
    const step = last === 0 ? 0 : width() / last;
    const every = Math.max(1, Math.ceil(56 / step), Math.ceil(labels.length / 6));
    labels.forEach((label, i) => {
      const atEnd = i === last && last > 0;
      if (!atEnd && last > 0 && (i % every !== 0 || (last - i) * step < 56)) return;
      ctx.textAlign = atEnd ? 'right' : 'center';
      ctx.fillText(label, atEnd ? w - 1 : x(i), h - pad.b + 8);
    });

    if (active >= 0) {
      ctx.strokeStyle = C.dim; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x(active), pad.t); ctx.lineTo(x(active), h - pad.b); ctx.stroke();
    }
    series.forEach(s => {
      const color = C[s.color];
      ctx.strokeStyle = color; ctx.lineWidth = s.width || 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash(s.dashed ? [5, 6] : []);
      ctx.beginPath();
      s.values.forEach((v, i) => ctx[i ? 'lineTo' : 'moveTo'](x(i), y(v)));
      ctx.stroke();
      ctx.setLineDash([]);
      if (active >= 0) dot(ctx, x(active), y(s.values[active]), 5, color, C.bg);
    });
    const main = series[series.length - 1], value = main.values[last];
    if (active < 0) {
      dot(ctx, x(last), y(value), 6, C.mark, C.ink);
      ctx.font = '800 15' + FONT; ctx.fillStyle = C.strong; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      ctx.fillText(text(value), Math.min(w - 2, x(last) + 12), y(value) - 11);
    } else {
      tooltip(ctx, C, w, x(active), labels[active], series.map(s => ({ color: C[s.color], text: s.name + ': ' + text(s.values[active]) })));
    }
  }

  let active = -1;
  const point = e => {
    const px = e.clientX - canvas.getBoundingClientRect().left - pad.l;
    const next = last === 0 ? 0 : Math.min(last, Math.max(0, Math.round(px / width() * last)));
    if (next !== active) draw(active = next);
  };
  // Con on… en vez de addEventListener: al volver a dibujar se sustituye, no se acumula
  canvas.onpointermove = point;
  canvas.onpointerdown = point;
  canvas.onpointerleave = () => draw(active = -1);
  draw(active);
}

function dot(ctx, x, y, r, fill, border) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = border; ctx.stroke();
}

/** Gráfica de barras horizontales. data: [{ label, value }] */
function bars(canvas, data, opts = {}) {
  const rowH = 34;
  const { ctx, w } = setup(canvas, Math.max(60, data.length * rowH + 8));
  if (!data.length) return;
  const C = palette(canvas);
  const max = Math.max.apply(null, data.map(d => d.value)) || 1;
  const labelW = 96, valueW = 70;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  data.forEach((d, i) => {
    const y0 = 4 + i * rowH;
    const bw = (w - labelW - valueW) * d.value / max;
    ctx.fillStyle = C.strong;
    ctx.fillText(d.label, 0, y0 + rowH / 2 - 2);
    ctx.fillText(opts.format ? opts.format(d.value) : String(d.value), labelW + Math.max(4, bw) + 8, y0 + rowH / 2 - 2);
    ctx.fillStyle = C.accent;
    roundRect(ctx, labelW, y0 + 8, Math.max(4, bw), rowH - 20, 3);
  });
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

export const charts = { line, bars };
