/**
 * escenas3d/anillos.js
 * Anillos de nutrición en 3D: calorías (el grande) y proteína, hidratos y grasa.
 * Cada anillo es un tubo (TorusGeometry) sobre un carril del mismo tono, más claro. El arco crece
 * con una animación hasta su porcentaje. Los colores son los de la hoja de estilos (--c).
 * Los números no van en la escena: están en HTML, para que se lean siempre bien.
 */
import { three } from './escenario.js';

const TUBES = [[1.5, 0.13], [1.22, 0.085], [1.03, 0.085], [0.84, 0.085]]; // [radio, grosor] de fuera hacia dentro
const FULL = Math.PI * 2;
const TILT = -0.25; // un poco inclinados, para que se note el volumen

/** Valor de una variable CSS para una clase dentro del contenedor. */
function cssColor(container, cls, name) {
  const probe = container.appendChild(document.createElement('i'));
  probe.className = cls;
  const value = getComputedStyle(probe).getPropertyValue(name).trim();
  probe.remove();
  return new THREE.Color(value);
}

/** Arco que empieza arriba (las 12) y avanza en el sentido del reloj. */
function arcGeometry(radius, tube, ratio) {
  const geometry = new THREE.TorusGeometry(radius, tube, 20, Math.max(6, Math.round(110 * ratio)), FULL * ratio);
  // Three.js dibuja el arco desde las 3 y al revés que un reloj: se gira para que TERMINE a las 12
  geometry.rotateZ(Math.PI / 2 - FULL * ratio);
  return geometry;
}

/**
 * list: [{ ratio, cls }] de fuera hacia dentro.
 * Devuelve { update(list), dispose() } o null si no hay WebGL.
 */
function mount(container, list) {
  const surface = cssColor(container, '', '--surface');
  const colors = list.map(ring => cssColor(container, ring.cls, '--c'));
  const stage = three.create(container, { fov: 30, camPos: [0, 0, 6.5], exposure: 1, env: 'claro' });
  if (!stage) return null;

  stage.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 0.8);
  key.position.set(3, 4, 5);
  stage.scene.add(key);
  const pivot = new THREE.Group();
  pivot.rotation.x = TILT;
  stage.scene.add(pivot);

  const items = list.map((ring, i) => {
    const [radius, tube] = TUBES[i];
    const color = colors[i];
    const track = new THREE.Mesh(
      new THREE.TorusGeometry(radius, tube * 0.72, 16, 120),
      new THREE.MeshStandardMaterial({ color: color.clone().lerp(surface, 0.78), roughness: 0.9, envMapIntensity: 0.2, toneMapped: false }));
    // Sin «tone mapping»: cambia el tono de los colores y dejarían de coincidir con los de las barras
    const material = new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.2, roughness: 0.45, envMapIntensity: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.35, toneMapped: false });
    const arc = new THREE.Mesh(new THREE.BufferGeometry(), material);
    // Tapas redondas en los dos extremos del arco
    const cap = new THREE.SphereGeometry(tube, 20, 14);
    const start = new THREE.Mesh(cap, material), end = new THREE.Mesh(cap, material);
    pivot.add(track, arc, start, end);
    return { radius, tube, material, arc, start, end, shown: 0, target: 0, from: 0 };
  });

  /** Dibuja un anillo con una fracción de vuelta (0 a 1). */
  function draw(item, ratio) {
    item.shown = ratio;
    const visible = ratio > 0.001;
    [item.arc, item.start, item.end].forEach(mesh => { mesh.visible = visible; });
    if (!visible) return;
    item.arc.geometry.dispose();
    item.arc.geometry = arcGeometry(item.radius, item.tube, ratio);
    const angle = Math.PI / 2 - ratio * FULL;
    item.start.position.set(0, item.radius, 0);
    item.end.position.set(Math.cos(angle) * item.radius, Math.sin(angle) * item.radius, 0);
  }

  let clock = 0;      // segundos desde el último cambio
  let settled = false;
  function update(next) {
    items.forEach((item, i) => {
      item.from = item.shown;
      item.target = Math.min(1, Math.max(0, next[i].ratio));
    });
    clock = 0;
    settled = false;
    if (stage.reducedMotion) { items.forEach(item => draw(item, item.target)); stage.render(); }
  }

  stage.onFrame((dt, t) => {
    pivot.rotation.x = TILT + Math.sin(t * 0.5) * 0.05;
    if (settled) return;
    clock += dt;
    items.forEach((item, i) => {
      const k = Math.min(1, Math.max(0, (clock - i * 0.09) / 0.9));
      draw(item, item.from + (item.target - item.from) * (1 - Math.pow(1 - k, 3))); // frena al final
    });
    settled = clock > 1.4;
  });
  three.dragRotate(stage, pivot, { tilt: false, autoCenter: true });

  update(list);
  return { update, dispose: () => stage.dispose() };
}

export const rings3d = { mount };
