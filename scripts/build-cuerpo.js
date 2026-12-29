/**
 * scripts/build-cuerpo.js
 * Modela el cuerpo del mapa muscular 3D y lo guarda como malla en js/escenas3d/cuerpo-malla.js.
 * Uso: npm run modelo   (solo hace falta si se cambia la forma de algún músculo)
 *
 * Cómo funciona:
 *  1. El cuerpo se describe con formas simples (elipsoides y cápsulas) y una función que dice,
 *     para cada punto del espacio, a qué distancia queda la superficie («signed distance function»).
 *  2. Las formas se funden entre sí con un mínimo suave, para que no parezcan globos pegados.
 *  3. Se recorre una rejilla y donde la distancia cambia de signo se crea la malla («surface nets»).
 *  4. A cada vértice se le apunta su músculo y lo hundido que está (los surcos salen más oscuros).
 * Medidas: el suelo es y = 0 y la altura total, unas 8 cabezas (2,3 unidades).
 */
import { statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CELL = 0.0175;                                   // tamaño de la rejilla: menos = más detalle y más peso
const BOX = { x: [-0.62, 0.62], y: [-0.04, 2.36], z: [-0.26, 0.28] };
const MUSCLES = ['pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'abdominales', 'pierna', 'gemelos'];

/* ---------- Formas básicas ---------- */

/** Elipsoide con centro c, radios r y giros rx, ry y rz (en radianes). */
function ellipsoid(c, r, rx = 0, ry = 0, rz = 0) {
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(rx), Math.cos(rx), Math.sin(ry), Math.cos(ry), Math.sin(rz), Math.cos(rz)];
  return (px, py, pz) => {
    let x = px - c[0], y = py - c[1], z = pz - c[2], t;
    // Se deshacen los giros del elipsoide: primero x, luego y, luego z
    t = y * cx + z * sx; z = -y * sx + z * cx; y = t;
    t = x * cy - z * sy; z = x * sy + z * cy; x = t;
    t = x * cz + y * sz; y = -x * sz + y * cz; x = t;
    const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]);
    const k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
    return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
  };
}

/** Cápsula de a hasta b que pasa del radio r1 al r2. */
function limb(a, b, r1, r2) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  return (x, y, z) => {
    const u = Math.min(1, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / len2));
    return Math.hypot(x - a[0] - d[0] * u, y - a[1] - d[1] * u, z - a[2] - d[2] * u) - (r1 + (r2 - r1) * u);
  };
}

/** Mínimo suave: une dos formas redondeando la junta (k es el tamaño del redondeo). */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k / 4;
}
const blend = (shapes, k) => (x, y, z) => shapes.reduce((d, f) => smin(d, f(x, y, z), k), 1e3);

/* ---------- Anatomía (solo el lado derecho: el otro sale por simetría) ---------- */
const ARM = 0.227; // inclinación del brazo respecto a la vertical

const skin = blend([
  // Tronco, pelvis y hombros
  ellipsoid([0, 1.61, 0], [0.222, 0.31, 0.142]),
  ellipsoid([0, 1.38, 0], [0.158, 0.26, 0.1]),
  ellipsoid([0, 1.16, -0.005], [0.188, 0.15, 0.118]),
  limb([0, 1.84, -0.015], [0.27, 1.82, -0.005], 0.068, 0.058),
  // Cuello y cabeza
  limb([0, 1.85, -0.02], [0, 2.03, 0.005], 0.076, 0.064),
  ellipsoid([0, 2.14, 0], [0.098, 0.13, 0.12]),
  ellipsoid([0, 2.055, 0.042], [0.07, 0.074, 0.074]),
  // Brazo, antebrazo y mano
  limb([0.31, 1.81, 0], [0.392, 1.44, -0.01], 0.06, 0.046),
  limb([0.392, 1.44, -0.01], [0.455, 1.1, 0.055], 0.046, 0.029),
  ellipsoid([0.405, 1.335, 0.008], [0.05, 0.118, 0.05], -0.16, 0, 0.18),
  ellipsoid([0.468, 1.025, 0.072], [0.025, 0.066, 0.046], -0.2, 0, 0.16),
  ...[0.052, 0.074, 0.096].map((z, i) => limb([0.476, 0.985, z], [0.482, 0.905 + (i === 0 ? 0.015 : 0), z + 0.012], 0.0165, 0.013)),
  limb([0.458, 1.05, 0.105], [0.446, 0.985, 0.14], 0.017, 0.013),
  // Pierna, rodilla y pie
  limb([0.108, 1.14, 0], [0.132, 0.62, 0.008], 0.108, 0.062),
  limb([0.132, 0.62, 0.005], [0.142, 0.1, -0.018], 0.056, 0.034),
  ellipsoid([0.133, 0.605, 0.04], [0.042, 0.052, 0.034]),
  ellipsoid([0.158, 0.4, 0.012], [0.034, 0.16, 0.038]),
  ellipsoid([0.158, 0.035, 0.055], [0.05, 0.036, 0.125], 0.05, 0.12, 0),
  ellipsoid([0.144, 0.045, -0.035], [0.038, 0.05, 0.046])
], 0.05);

const parts = {
  pecho: blend([
    ellipsoid([0.108, 1.7, 0.092], [0.118, 0.088, 0.06], 0, 0.36, 0.2),
    ellipsoid([0.125, 1.772, 0.072], [0.128, 0.052, 0.052], 0, 0.36, 0.12),
    limb([0.17, 1.72, 0.085], [0.262, 1.765, 0.04], 0.05, 0.036)
  ], 0.02),
  abdominales: blend([
    ...[1.572, 1.484, 1.396].map((y, i) => ellipsoid([0.047, y, 0.118 - i * 0.009], [0.05, 0.045, 0.036], 0, 0.22, 0)),
    ellipsoid([0.044, 1.262, 0.096], [0.047, 0.106, 0.034], 0, 0.2, 0),
    ellipsoid([0.126, 1.385, 0.052], [0.052, 0.165, 0.06], 0, 0.7, -0.1)
  ], 0.008),
  espalda: blend([
    ellipsoid([0.142, 1.6, -0.078], [0.098, 0.2, 0.062], 0, -0.4, 0.2),
    limb([0.15, 1.56, -0.08], [0.055, 1.32, -0.082], 0.056, 0.03),
    ellipsoid([0.05, 1.74, -0.102], [0.082, 0.19, 0.052], 0.1, -0.15, -0.22),
    limb([0.03, 1.985, -0.028], [0.235, 1.872, -0.022], 0.036, 0.034),
    ellipsoid([0.17, 1.735, -0.1], [0.088, 0.06, 0.048], 0, -0.4, 0.25),
    ellipsoid([0.04, 1.35, -0.088], [0.04, 0.18, 0.04])
  ], 0.012),
  hombro: blend([
    ellipsoid([0.332, 1.79, -0.002], [0.066, 0.118, 0.07], 0, 0, ARM),
    ellipsoid([0.296, 1.8, 0.045], [0.056, 0.102, 0.05], 0.12, 0, ARM * 0.6),
    ellipsoid([0.298, 1.8, -0.05], [0.056, 0.098, 0.05], -0.12, 0, ARM * 0.6)
  ], 0.012),
  biceps: blend([
    ellipsoid([0.342, 1.61, 0.038], [0.036, 0.118, 0.042], 0, 0, ARM),
    ellipsoid([0.372, 1.605, 0.03], [0.034, 0.115, 0.042], 0, 0, ARM)
  ], 0.012),
  triceps: blend([
    ellipsoid([0.386, 1.655, -0.03], [0.038, 0.13, 0.046], 0, 0, ARM),
    ellipsoid([0.334, 1.64, -0.044], [0.041, 0.135, 0.046], 0, 0, ARM)
  ], 0.012),
  pierna: blend([
    ellipsoid([0.1, 1.125, -0.082], [0.112, 0.112, 0.088], 0, -0.2, 0),
    ellipsoid([0.122, 0.89, 0.058], [0.052, 0.225, 0.052], 0.03, 0, 0.02),
    ellipsoid([0.178, 0.88, 0.02], [0.05, 0.225, 0.066], 0, 0, -0.03),
    ellipsoid([0.082, 0.745, 0.042], [0.045, 0.112, 0.052], 0, 0, 0.12),
    ellipsoid([0.058, 1.0, 0.004], [0.048, 0.14, 0.072], 0, 0, 0.1),
    ellipsoid([0.156, 0.85, -0.056], [0.046, 0.205, 0.054]),
    ellipsoid([0.092, 0.85, -0.056], [0.046, 0.205, 0.054])
  ], 0.012),
  gemelos: blend([
    ellipsoid([0.112, 0.405, -0.046], [0.044, 0.128, 0.05], 0.05, 0, -0.03),
    ellipsoid([0.165, 0.42, -0.04], [0.041, 0.115, 0.047], 0.05, 0, 0.03),
    ellipsoid([0.142, 0.25, -0.036], [0.03, 0.11, 0.028], 0.1, 0, 0)
  ], 0.01)
};
const list = MUSCLES.map(name => parts[name]);

/** Distancia a la superficie del cuerpo en un punto (negativa por dentro). */
function body(px, y, z) {
  const x = Math.abs(px);
  let d = skin(x, y, z);
  for (const f of list) d = smin(d, f(x, y, z), 0.016);
  return d;
}

/** Hacia dónde mira la superficie en un punto. */
function normal(x, y, z, e = 0.002) {
  const n = [body(x + e, y, z) - body(x - e, y, z), body(x, y + e, z) - body(x, y - e, z), body(x, y, z + e) - body(x, y, z - e)];
  const len = Math.hypot(...n) || 1;
  return n.map(v => v / len);
}

/* ---------- De la función a la malla (surface nets) ---------- */
const size = ['x', 'y', 'z'].map(a => Math.round((BOX[a][1] - BOX[a][0]) / CELL) + 1);
const at = (i, j, k) => i + size[0] * (j + size[1] * k);
// La rejilla se centra en x = 0 para que los dos lados salgan iguales
const pos = (i, j, k) => [(i - (size[0] - 1) / 2) * CELL, BOX.y[0] + j * CELL, BOX.z[0] + k * CELL];

const field = new Float32Array(size[0] * size[1] * size[2]);
for (let k = 0; k < size[2]; k++) for (let j = 0; j < size[1]; j++) for (let i = 0; i < size[0]; i++) field[at(i, j, k)] = body(...pos(i, j, k));

const CORNERS = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const vertexOf = new Int32Array(field.length).fill(-1);
const vertices = [], triangles = [];

for (let k = 0; k < size[2] - 1; k++) for (let j = 0; j < size[1] - 1; j++) for (let i = 0; i < size[0] - 1; i++) {
  const d = CORNERS.map(c => field[at(i + c[0], j + c[1], k + c[2])]);
  const inside = d.filter(v => v < 0).length;
  if (inside === 0 || inside === 8) continue;
  // El vértice va en la media de los puntos donde la superficie corta las aristas de la celda
  const p = [0, 0, 0];
  let n = 0;
  EDGES.forEach(([a, b]) => {
    if ((d[a] < 0) === (d[b] < 0)) return;
    const t = d[a] / (d[a] - d[b]);
    for (let q = 0; q < 3; q++) p[q] += CORNERS[a][q] + (CORNERS[b][q] - CORNERS[a][q]) * t;
    n++;
  });
  const base = pos(i, j, k);
  let v = p.map((c, q) => base[q] + c / n * CELL);
  // Dos pasos hacia la superficie exacta
  for (let s = 0; s < 2; s++) { const dist = body(...v), m = normal(...v); v = v.map((c, q) => c - m[q] * dist); }
  vertexOf[at(i, j, k)] = vertices.push(v) - 1;
}

/** Dos triángulos por cada arista de la rejilla que cruza la superficie. */
function quad(a, b, c, d, flip) {
  const t = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
  triangles.push(...t);
}
for (let k = 1; k < size[2] - 1; k++) for (let j = 1; j < size[1] - 1; j++) for (let i = 1; i < size[0] - 1; i++) {
  const here = field[at(i, j, k)] < 0;
  const v = (a, b, c) => vertexOf[at(i - a, j - b, k - c)];
  if (here !== field[at(i + 1, j, k)] < 0) quad(v(0, 0, 0), v(0, 1, 0), v(0, 1, 1), v(0, 0, 1), !here);
  if (here !== field[at(i, j + 1, k)] < 0) quad(v(0, 0, 0), v(0, 0, 1), v(1, 0, 1), v(1, 0, 0), !here);
  if (here !== field[at(i, j, k + 1)] < 0) quad(v(0, 0, 0), v(1, 0, 0), v(1, 1, 0), v(0, 1, 0), !here);
}

/* ---------- Datos de cada vértice ---------- */
const clamp = v => Math.min(1, Math.max(0, v));
const SCALE = 13000; // las coordenadas se guardan como enteros de 16 bits
const xyz = new Int16Array(vertices.length * 3);
const extra = new Uint8Array(vertices.length * 3); // músculo, cuánto es músculo (0 a 255) y luz que le llega (0 a 255)
const count = {};
vertices.forEach((v, i) => {
  xyz.set(v.map(c => Math.round(c * SCALE)), i * 3);
  const x = Math.abs(v[0]);
  const dist = list.map(f => f(x, v[1], v[2]));
  const best = dist.indexOf(Math.min(...dist));
  const weight = clamp((skin(x, v[1], v[2]) - dist[best] + 0.007) / 0.014);
  const n = normal(...v);
  // Si al alejarse de la superficie el hueco crece menos de lo normal, el punto está en un surco
  const open = [0.018, 0.04, 0.08].map(h => clamp(body(v[0] + n[0] * h, v[1] + n[1] * h, v[2] + n[2] * h) / h));
  const light = clamp((open[0] + open[1] + open[2]) / 3);
  extra.set([best, Math.round(weight * 255), Math.round(light * light * 255)], i * 3);
  if (weight > 0.5) count[MUSCLES[best]] = (count[MUSCLES[best]] || 0) + 1;
});
if (vertices.length > 65535) throw new Error('Demasiados vértices para índices de 16 bits: sube CELL');

const b64 = typed => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
const out = fileURLToPath(new URL('../js/escenas3d/cuerpo-malla.js', import.meta.url));
writeFileSync(out, `/**
 * escenas3d/cuerpo-malla.js
 * Malla del cuerpo del mapa muscular. La genera scripts/build-cuerpo.js: no se edita a mano.
 * xyz: posiciones (enteros de 16 bits, divididos entre scale). extra: por vértice, número de
 * músculo, cuánto pertenece a él y luz que recibe. index: los triángulos.
 */
export const malla = {
  muscles: ${JSON.stringify(MUSCLES).replace(/"/g, "'").replace(/,/g, ', ')},
  scale: ${SCALE},
  xyz: '${b64(xyz)}',
  extra: '${b64(extra)}',
  index: '${b64(new Uint16Array(triangles))}'
};
`);
console.log(vertices.length + ' vértices, ' + triangles.length / 3 + ' triángulos, ' + Math.round(statSync(out).size / 1024) + ' KB');
console.log(count);
