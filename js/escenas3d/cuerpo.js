/**
 * escenas3d/cuerpo.js
 * Mapa muscular 3D: un cuerpo en el que cada grupo muscular se ilumina en lima
 * según las series que recibe. Se puede girar arrastrando y tocar un músculo.
 *
 * El cuerpo es una sola malla (cuerpo-malla.js, generada por scripts/build-cuerpo.js).
 * Cada vértice sabe a qué músculo pertenece, así que para colorear un músculo solo hay
 * que cambiar el color de sus vértices.
 * update() cambia los datos en marcha: el generador lo usa para encender cada músculo según se
 * le van añadiendo ejercicios.
 */
import { malla } from './cuerpo-malla.js';
import { three } from './escenario.js';

const SKIN = new THREE.Color(0x3b3f41);  // piel
const REST = new THREE.Color(0x5c6265);  // músculo sin trabajar
const SOME = new THREE.Color(0x64801c);  // trabajado un poco
const LIME = new THREE.Color(0xc6f432);  // el que más
const WHITE = new THREE.Color(0xffffff);
const FLOOR = -1.1;                      // altura del suelo en la escena

const SEEN_FROM_BEHIND = ['espalda', 'triceps', 'gemelos'];

const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;

/** Convierte los datos de cuerpo-malla.js en una geometría de Three.js. */
function buildGeometry() {
  const xyz = new Int16Array(bytes(malla.xyz));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(xyz, v => v / malla.scale), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(xyz.length), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(malla.index)), 1));
  geometry.computeVertexNormals();
  return geometry;
}

/** Tarima redonda con la sombra de los pies y dos aros marcados en el suelo. */
function buildPlatform() {
  const p = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const shade = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
  shade.addColorStop(0, 'rgba(8,9,10,.95)');
  shade.addColorStop(0.35, 'rgba(8,9,10,.5)');
  shade.addColorStop(1, 'rgba(8,9,10,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.05, 64), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  shadow.userData.tex = tex;
  p.add(shadow);
  [[0.72, 0.012, 0.55], [1.04, 0.006, 0.3]].forEach(([r, w, opacity]) =>
    p.add(new THREE.Mesh(new THREE.RingGeometry(r - w, r, 128), new THREE.MeshBasicMaterial({ color: 0xeceee6, transparent: true, opacity }))));
  p.rotation.x = -Math.PI / 2;
  p.position.y = FLOOR;
  return p;
}

/**
 * Monta la escena.
 * data: { pecho: { sets } } (cuentan más los que más series tengan), { pecho: { share } } de 0 a 1 o
 *   { pecho: { color: '#F3B72E' } } para pintarlo de un color (el de su rango)
 * onSelect(muscleKey | null) · scanning: muestra el aro que recorre el cuerpo (mientras se diseña un plan)
 */
function mount(container, data, onSelect, { scanning = false } = {}) {
  const stage = three.create(container, { fov: 30, camPos: [0, 0.2, 5.1], lookAt: [0, 0.03, 0], exposure: 1.1 });
  if (!stage) return { dispose() {}, select() {}, update() {} };
  const { scene, camera } = stage;

  // Luz de gimnasio: un foco arriba a un lado, relleno suave y contraluz para recortar la silueta
  scene.add(new THREE.AmbientLight(0xffffff, 0.24));
  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.position.set(2.4, 3.4, 3.6);
  const back = new THREE.DirectionalLight(0xffffff, 1.1);
  back.position.set(-2.2, 2, -4);
  scene.add(key, back);

  const shared = { uTime: { value: 0 }, uScanY: { value: -99 } };
  // Sin «tone mapping»: aquí el color es el dato y tiene que coincidir con la leyenda
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.05, roughness: 0.5, envMapIntensity: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.35, toneMapped: false });
  three.holo(material, { rimColor: 0xeceee6, rimPower: 3.2, rimStrength: 0.16, scanStrength: 0.35 }, shared);
  const mesh = new THREE.Mesh(buildGeometry(), material);
  mesh.position.y = FLOOR;
  const pivot = new THREE.Group();
  pivot.add(mesh);
  const platform = buildPlatform();
  scene.add(pivot, platform);

  // Anillo del escáner que sube y baja recorriendo el cuerpo
  const glowTex = three.glowTexture('rgba(220,255,120,1)', 'rgba(198,244,50,.5)');
  const scan = new THREE.Group();
  const flat = extra => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, ...extra });
  scan.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.005, 6, 120), flat({ color: 0xd8ff6a, opacity: 0.9 })),
    new THREE.Mesh(new THREE.CircleGeometry(0.72, 64), flat({ map: glowTex, opacity: 0.12, side: THREE.DoubleSide })));
  scan.rotation.x = Math.PI / 2;
  scene.add(scan);

  // ---------- Color de los músculos ----------
  // La intensidad va por series (así cuentan también los ejercicios sin peso)
  function colorsFor(values) {
    const max = Math.max(1, ...Object.values(values).map(d => d.sets || 0));
    return malla.muscles.map(name => {
      const d = values[name] || {};
      if (d.color) return new THREE.Color(d.color);
      const share = d.share != null ? Math.min(1, d.share) : (d.sets || 0) / max;
      return share <= 0 ? REST : SOME.clone().lerp(LIME, Math.pow(share, 1.6)); // la potencia separa mejor los tonos
    });
  }
  let from = malla.muscles.map(() => REST);
  let target = colorsFor(data);
  const extra = new Uint8Array(bytes(malla.extra)); // por vértice: [músculo, cuánto pertenece a él, luz]
  const colors = mesh.geometry.getAttribute('color');
  const tint = target.map(() => REST.clone());
  let selected = null;
  const painted = Object.values(data).some(d => d.color); // colores de rango, no de trabajo

  /** Pinta los vértices. reveal (0 a 1) pasa de los colores anteriores a los nuevos; pulse (0 a 1) hace latir el elegido. */
  function paint(reveal, pulse) {
    malla.muscles.forEach((name, i) => {
      tint[i].lerpColors(from[i], target[i], reveal);
      if (name === selected && painted) tint[i].lerp(WHITE, 0.12 + 0.3 * pulse);
      else if (name === selected) tint[i].lerp(LIME, 0.6 + 0.4 * pulse).multiplyScalar(1 + 0.25 * pulse);
      else if (selected) tint[i].lerp(SKIN, 0.7);
    });
    for (let i = 0, q = 0; q < extra.length; i++, q += 3) {
      const c = tint[extra[q]], w = extra[q + 1] / 255, light = 0.25 + 0.75 * extra[q + 2] / 255;
      colors.setXYZ(i, (SKIN.r + (c.r - SKIN.r) * w) * light, (SKIN.g + (c.g - SKIN.g) * w) * light, (SKIN.b + (c.b - SKIN.b) * w) * light);
    }
    colors.needsUpdate = true;
  }

  // ---------- Girar y tocar ----------
  const drag = three.dragRotate(stage, pivot, { autoRotate: 0.25, tilt: false });
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(e) {
    const r = stage.el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return null;
    const q = hit.face.a * 3;
    return extra[q + 1] > 100 ? malla.muscles[extra[q]] : null;
  }
  const onUp = e => { if (!drag.wasDrag()) select(pick(e)); };
  const onHover = e => { if (!e.buttons) stage.el.style.cursor = pick(e) ? 'pointer' : 'grab'; };
  stage.el.addEventListener('pointerup', onUp);
  stage.el.addEventListener('pointermove', onHover);

  function select(name) {
    selected = malla.muscles.includes(name) ? name : null;
    drag.turnTo(!selected ? null : SEEN_FROM_BEHIND.includes(selected) ? Math.PI + 0.35 : 0.3); // que se vea lo elegido
    if (stage.reducedMotion) { paint(1, 1); stage.render(); }
    else dirty = true;
    if (onSelect) onSelect(selected);
  }

  /** Cambia los datos: los músculos pasan del color que tenían al nuevo. */
  function update(values) {
    from = tint.map(c => c.clone());
    target = colorsFor(values);
    if (stage.reducedMotion) { paint(1, 0); stage.render(); }
    else { reveal = 0; dirty = true; }
  }

  let reveal = 0, dirty = true;
  stage.onFrame((dt, t) => {
    // Solo se repintan los vértices si algo cambia: al aparecer o mientras hay un músculo elegido
    if (reveal < 1) { reveal = Math.min(1, reveal + dt * 2.2); dirty = true; }
    if (dirty || selected) { paint(reveal, 0.5 + 0.5 * Math.sin(t * 5)); dirty = false; }
    if (scanning) { // sube y baja de los pies a la cabeza
      scan.position.y = FLOOR + (0.5 - 0.5 * Math.cos(t * 1.6)) * 2.35;
      shared.uScanY.value = scan.position.y;
    }
    shared.uTime.value = t;
  });
  scan.visible = scanning && !stage.reducedMotion;
  if (stage.reducedMotion) { paint(1, 0); stage.render(); }

  return {
    select, update,
    dispose() {
      stage.el.removeEventListener('pointerup', onUp);
      stage.el.removeEventListener('pointermove', onHover);
      glowTex.dispose();
      platform.traverse(o => { if (o.userData.tex) o.userData.tex.dispose(); });
      stage.dispose();
    }
  };
}

export const body = { mount };
