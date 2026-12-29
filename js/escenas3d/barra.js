/**
 * escenas3d/barra.js
 * Barra 3D de Inicio y del final de cada sesión: cada entrenamiento de la semana carga un disco.
 *  - Discos de competición torneados (LatheGeometry): llanta, rebaje, buje de acero y su peso escrito.
 *  - Los que faltan se ven como un aro: es lo que queda de semana.
 *  - Al abrir, los discos entran por la manga uno detrás de otro. Se gira con el dedo y vuelve sola a su sitio.
 * Va sobre la pizarra clara, así que la luz es la de un estudio blanco.
 */
import { three } from './escenario.js';

/** Un disco por sesión, del más pesado al más ligero, con los colores de competición. */
export const SESSION_PLATES = [
  { kg: '25', color: 0xd23b2f, css: '--d25', r: 1, w: 0.27 }, { kg: '20', color: 0x2c63c4, css: '--d20', r: 1, w: 0.23 },
  { kg: '15', color: 0xedb519, css: '--d15', r: 0.88, w: 0.2 }, { kg: '10', color: 0x239b56, css: '--d10', r: 0.76, w: 0.18 },
  { kg: '5', color: 0xf3f4ee, css: '--d5', r: 0.56, w: 0.15 }, { kg: '2,5', color: 0x2a2e31, css: '--d2', r: 0.44, w: 0.13 },
  { kg: '1,25', color: 0xa9aeb1, css: '--d1', r: 0.35, w: 0.11 }
];
const HUB = 0.24, SLEEVE = 0.075, GAP = 0.02;

/** Cara del disco: dos textos en arco, uno arriba y otro abajo. */
export function faceTexture(top, bottom, dark) {
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S / 2);
  ctx.fillStyle = dark ? 'rgba(22,24,26,.86)' : 'rgba(255,255,255,.94)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  /** Texto en arco; way = -1 lo pone abajo sin dejarlo del revés. */
  const arc = (text, size, way) => {
    ctx.font = '900 ' + size + 'px Archivo, Arial, sans-serif';
    const radius = S * 0.355, widths = [...text].map(letter => ctx.measureText(letter).width + size * 0.06);
    let x = -widths.reduce((a, b) => a + b) / 2;
    [...text].forEach((letter, i) => {
      ctx.save();
      ctx.rotate(way * (x + widths[i] / 2) / radius);
      ctx.fillText(letter, 0, -way * radius);
      ctx.restore();
      x += widths[i];
    });
  };
  arc(top, top.length > 6 ? 66 : 82, 1);
  arc(bottom, 50, -1);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.anisotropy = 8;
  return t;
}

/** Perfil de un disco de radio r y ancho w, para tornearlo (LatheGeometry): llanta, rebaje y agujero del buje. */
export function plateProfile(r, w, bore) {
  const h = w / 2, b = 0.03;
  const side = [[bore, h * 0.86], [r * 0.4, h * 0.8], [r * 0.46, h * 0.62], [r * 0.82, h * 0.62], [r * 0.87, h * 0.94], [r - b, h], [r - b * 0.3, h - b * 0.35], [r, h - b * 1.1]];
  return side.concat(side.map(([x, y]) => [x, -y]).reverse()).map(([x, y]) => new THREE.Vector2(x, y));
}

/** Anillo plano con la textura de faceTexture ajustada a la zona rebajada. */
export function plateFace(r, tex) {
  const face = new THREE.Mesh(new THREE.RingGeometry(r * 0.44, r * 0.86, 96), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, depthWrite: false }));
  // RingGeometry reparte la textura por todo el cuadrado que la contiene
  const uv = face.geometry.getAttribute('uv'), pos = face.geometry.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (r * 1.76), 0.5 + pos.getY(i) / (r * 1.76));
  return face;
}

/** Disco macizo con el eje en X, formado al girar su perfil. */
function buildPlate({ kg, color, r, w }, steel) {
  const g = new THREE.Group();
  const h = w / 2, bore = Math.min(HUB, r * 0.4);
  const rubber = new THREE.MeshPhysicalMaterial({ color, roughness: 0.52, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.42 });
  const body = new THREE.Mesh(new THREE.LatheGeometry(plateProfile(r, w, bore), 96), rubber);
  // Buje de acero con el canto redondeado y la ranura donde entra la barra
  const e = w * 0.45, R = bore + 0.02;
  const hub = new THREE.Mesh(new THREE.LatheGeometry([[0.1, -e], [R - 0.03, -e], [R, -e + 0.03], [R, e - 0.03], [R - 0.03, e], [0.17, e], [0.155, e - 0.012], [0.14, e], [0.1, e]].map(([x, y]) => new THREE.Vector2(x, y)), 64), steel);
  const slot = new THREE.Mesh(new THREE.RingGeometry(SLEEVE, 0.102, 48), new THREE.MeshBasicMaterial({ color: 0x23272a }));
  slot.rotation.x = -Math.PI / 2;
  slot.position.y = e + 0.001;
  const tex = weightTexture({ kg, r });
  const face = plateFace(r, tex);
  face.rotation.set(-Math.PI / 2, 0, Math.PI / 2); // el peso, arriba
  face.position.y = h * 0.62 + 0.004;
  g.add(body, hub, slot, face);
  g.rotation.z = -Math.PI / 2; // el torno gira alrededor de Y y la barra va en X
  const turned = new THREE.Group();
  turned.add(g);
  turned.userData.tex = tex;
  return turned;
}

/** Aro de un disco que todavía no se ha puesto. */
function buildGhost({ r, w }) {
  const g = new THREE.Group();
  const line = new THREE.MeshBasicMaterial({ color: 0x555a53, transparent: true, opacity: 0.5 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.009, 8, 96), line);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w * 0.8, 64), new THREE.MeshBasicMaterial({ color: 0x555a53, transparent: true, opacity: 0.07, depthWrite: false }));
  ring.rotation.y = Math.PI / 2;
  fill.rotation.z = Math.PI / 2;
  g.add(ring, fill);
  return g;
}

/** El peso del disco en su cara, con letra oscura en los colores claros. */
const weightTexture = ({ kg, r }) => faceTexture(kg + ' KG', 'IRONLOG', r < 0.7 ? kg === '5' || kg === '1,25' : kg === '15');

export function contactShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const grd = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(22,24,26,.5)');
  grd.addColorStop(1, 'rgba(22,24,26,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * Monta la escena. loaded: discos puestos · total: discos de la semana
 * onlyLast: los anteriores ya estaban y solo entra el último (al terminar una sesión).
 * Devuelve la función que la apaga.
 */
function mount(container, { loaded, total, onlyLast = false }) {
  const stage = three.create(container, { fov: 24, camPos: [4, 1.05, 4.5], lookAt: [0.42, -0.05, 0], exposure: 0.92, env: 'claro' });
  if (!stage) return null;
  const { scene } = stage;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f948a, 0.18));
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(3, 5, 4);
  scene.add(key);

  const steel = new THREE.MeshStandardMaterial({ color: 0xd5d9db, metalness: 1, roughness: 0.22 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x8b9195, metalness: 1, roughness: 0.4 });
  const pivot = new THREE.Group();
  scene.add(pivot);
  const rod = (radius, from, to, material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, to - from, 40), material);
    m.rotation.z = Math.PI / 2;
    m.position.x = (from + to) / 2;
    pivot.add(m);
  };
  const plates = SESSION_PLATES.slice(0, Math.max(1, Math.min(total, SESSION_PLATES.length)));
  const width = plates.reduce((sum, p) => sum + p.w + GAP, 0);
  const start = -width / 2 - 0.1; // los discos quedan centrados en la escena
  rod(SLEEVE * 0.6, start - 9, start, dark); // se sale de la escena por la izquierda
  rod(0.15, start - 0.09, start, steel);
  rod(SLEEVE, start, start + Math.max(2.35, width + 0.7), steel);

  let x = start + GAP;
  const moving = [];
  plates.forEach((p, i) => {
    const on = i < loaded;
    const disc = on ? buildPlate(p, steel) : buildGhost(p);
    const home = x + p.w / 2;
    disc.position.set(home, 0, 0);
    pivot.add(disc);
    if (on) moving.push({ disc, home, delay: onlyLast ? (i === loaded - 1 ? 0.35 : -9) : 0.15 + i * 0.16 });
    x += p.w + GAP;
  });
  const shadowTex = contactShadow();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.5 + 0.7, 1.15), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(start + width / 2, -1.02, 0);
  pivot.add(shadow);

  // Cada disco entra desde la punta de la manga y frena al llegar a su sitio
  const place = seconds => moving.forEach(({ disc, home, delay }) => {
    const k = Math.min(1, Math.max(0, (seconds - delay) / 0.42));
    const eased = 1 - Math.pow(1 - k, 3);
    disc.visible = k > 0;
    disc.position.x = home + (1 - eased) * 2.6;
    disc.rotation.x = (1 - eased) * 1.4;
  });

  if (!stage.reducedMotion) three.dragRotate(stage, pivot, { autoCenter: true, maxTilt: 0.25 });
  let seconds = 0;
  place(stage.reducedMotion ? 99 : 0);
  stage.onFrame(dt => { seconds += dt; if (seconds < 3) place(seconds); });
  if (stage.reducedMotion) stage.render();
  // La fuente de los números puede llegar después que la escena
  document.fonts.load('900 78px Archivo').then(() => moving.forEach(({ disc }, i) => redraw(disc, plates[i]))).catch(() => { /* queda la fuente del sistema */ });

  function redraw(disc, p) {
    const fresh = weightTexture(p);
    disc.userData.tex.image = fresh.image;
    disc.userData.tex.needsUpdate = true;
    fresh.dispose();
    if (stage.reducedMotion) stage.render();
  }

  return () => {
    moving.forEach(({ disc }) => disc.userData.tex.dispose());
    shadowTex.dispose();
    stage.dispose();
  };
}

export const weekBar = { mount };
