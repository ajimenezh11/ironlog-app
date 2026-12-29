/**
 * escenas3d/disco.js
 * El rango global hecho disco: el mismo disco de la barra, fundido en el metal que toca. Entra girando y
 * se puede mover con el dedo. Va sobre la pizarra clara.
 */
import { contactShadow, faceTexture, plateFace, plateProfile } from './barra.js';
import { three } from './escenario.js';

const R = 1, W = 0.3, BORE = 0.24;
/** Brillo en abanico del metal torneado, de una vuelta completa (1 = todo el color). */
const FAN = [1, 0.74, 0.92, 0.7, 1, 0.74, 0.92, 0.7, 1].map(k => 'rgb(' + [k, k, k].map(v => Math.round(v * 255)) + ')');
/** Cómo es cada metal. fan: colores del abanico · cut: tallado en caras, como una piedra · dark: letra oscura. */
const METALS = {
  hierro: { color: 0x7d8a94, metalness: 0.85, roughness: 0.5 },
  bronce: { color: 0xd98244, metalness: 1, roughness: 0.28 },
  plata: { color: 0xf2f6f8, metalness: 1, roughness: 0.2, dark: true },
  oro: { color: 0xffc638, metalness: 1, roughness: 0.2, dark: true },
  platino: { color: 0x74e6d2, metalness: 1, roughness: 0.16, dark: true },
  diamante: { color: 0x8cbcff, metalness: 0.75, roughness: 0.05, cut: true, dark: true },
  iridio: { color: 0xffffff, metalness: 1, roughness: 0.18, dark: true, fan: ['#C783FF', '#7DE3E1', '#C9B6FF', '#FF9BD2', '#C783FF', '#7DE3E1', '#C9B6FF', '#FF9BD2', '#C783FF'] }
};

/** Metal torneado: el brillo se abre en abanico alrededor del centro, con los surcos finos del torno. */
function turnedTexture(fan) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d'), sweep = ctx.createLinearGradient(0, 0, c.width, 0);
  fan.forEach((color, i) => sweep.addColorStop(i / (fan.length - 1), color));
  ctx.fillStyle = sweep;
  ctx.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    ctx.fillStyle = 'rgba(0,0,0,' + (0.11 * Math.abs(Math.sin(y * 12.9898) * 43758.5453 % 1)).toFixed(3) + ')';
    ctx.fillRect(0, y, c.width, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** El cuerpo del disco. Tallado: pocas caras y cada aro girado medio paso, para que salgan triángulos. */
function plateGeometry(cut) {
  const steps = cut ? 16 : 128, profile = plateProfile(R, W, BORE);
  const geometry = new THREE.LatheGeometry(profile, steps);
  if (!cut) return geometry;
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    if (i % profile.length % 2) continue;
    const x = pos.getX(i), z = pos.getZ(i), a = Math.PI / steps;
    pos.setX(i, x * Math.cos(a) - z * Math.sin(a));
    pos.setZ(i, x * Math.sin(a) + z * Math.cos(a));
  }
  return geometry;
}

/** Monta el disco de un rango (logica/rangos.js). Devuelve la función que lo apaga, o null sin WebGL. */
function mount(container, rank) {
  const stage = three.create(container, { fov: 24, camPos: [0, 0.35, 5.7], lookAt: [0, -0.03, 0], exposure: 0.95, env: 'metal' });
  if (!stage) return null;
  const { scene } = stage;
  const key = new THREE.DirectionalLight(0xffffff, 1.1);
  key.position.set(2.4, 4, 5);
  scene.add(key);

  const { cut = false, dark = false, fan = FAN, ...metal } = METALS[rank.tier];
  const turned = cut ? null : turnedTexture(fan);
  const material = new THREE.MeshPhysicalMaterial({ ...metal, map: turned, flatShading: cut });
  const steel = new THREE.MeshStandardMaterial({ color: 0xd5d9db, metalness: 1, roughness: 0.22 });
  const plate = new THREE.Group();
  plate.add(new THREE.Mesh(plateGeometry(cut), material));
  const e = W * 0.46, hub = [[0.1, -e], [BORE - 0.01, -e], [BORE + 0.02, -e + 0.03], [BORE + 0.02, e - 0.03], [BORE - 0.01, e], [0.1, e], [0.1, -e]];
  plate.add(new THREE.Mesh(new THREE.LatheGeometry(hub.map(([x, y]) => new THREE.Vector2(x, y)), 64), steel));
  const draw = () => faceTexture(rank.label.split(' ')[0].toUpperCase(), rank.division || 'IRONLOG', dark);
  const tex = draw();
  [1, -1].forEach(side => { // la misma cara por delante y por detrás
    const face = plateFace(R, tex);
    face.rotation.set(-Math.PI / 2 * side, 0, side > 0 ? 0 : Math.PI);
    face.position.y = side * (W / 2 * 0.62 + 0.004);
    plate.add(face);
  });
  plate.rotation.x = Math.PI / 2; // de frente
  const pivot = new THREE.Group(), spin = new THREE.Group();
  pivot.add(plate);
  spin.add(pivot);
  scene.add(spin);

  const shadowTex = contactShadow();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.62), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.03;
  scene.add(shadow);

  const REST = -0.42; // un poco de lado, para que se vea el canto
  let seconds = 0;
  spin.rotation.y = REST;
  if (stage.reducedMotion) stage.render();
  else {
    three.dragRotate(stage, pivot, { autoCenter: true, maxTilt: 0.35 });
    stage.onFrame(dt => {
      seconds += dt;
      const k = Math.min(1, seconds / 1.1), eased = 1 - Math.pow(1 - k, 3);
      spin.rotation.y = REST - (1 - eased) * Math.PI * 2 + Math.sin(seconds * 0.7) * 0.16 * eased;
      spin.scale.setScalar(0.7 + 0.3 * eased);
      if (turned) turned.offset.x = (spin.rotation.y + pivot.rotation.y) * 0.3; // al girar, el brillo da la vuelta
    });
  }
  document.fonts.load('900 78px Archivo').then(() => { // la letra puede llegar después que la escena
    const fresh = draw();
    tex.image = fresh.image;
    tex.needsUpdate = true;
    fresh.dispose();
    if (stage.reducedMotion) stage.render();
  }).catch(() => { /* queda la del sistema */ });

  return () => { tex.dispose(); shadowTex.dispose(); if (turned) turned.dispose(); stage.dispose(); };
}

export const rankPlate = { mount };
