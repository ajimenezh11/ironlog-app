/**
 * escenas3d/barras.js
 * Gráfica de barras 3D: volumen por semana (eje X) y grupo muscular (eje Z).
 * La altura es el volumen; la semana actual va en lima y las demás en gris.
 * Barras con esquinas redondeadas (ExtrudeGeometry con bisel) y degradado vertical
 * hecho con un pequeño parche de shader.
 * Las etiquetas son sprites con texto dibujado en canvas.
 */
import { three } from './escenario.js';
import { ui } from '../utilidades/ui.js';

function labelSprite(text, color, size) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '650 46px Archivo, Arial, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 16;
  c.width = w; c.height = 64;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 8, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(size * w / 64, size, 1);
  s.userData.tex = tex;
  return s;
}

/** Prisma de base redondeada y altura 1 que crece desde el suelo (y de 0 a 1). */
function roundedBar(size) {
  const r = 0.06, h = size / 2 - 0.03;
  const shape = new THREE.Shape();
  shape.moveTo(-h + r, -h);
  shape.lineTo(h - r, -h); shape.quadraticCurveTo(h, -h, h, -h + r);
  shape.lineTo(h, h - r); shape.quadraticCurveTo(h, h, h - r, h);
  shape.lineTo(-h + r, h); shape.quadraticCurveTo(-h, h, -h, h - r);
  shape.lineTo(-h, -h + r); shape.quadraticCurveTo(-h, -h, -h + r, -h);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.94, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.03, 0);
  return geo;
}

/** Goma mate, más oscura en la base para que se lea la altura. */
function barMaterial(color) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0, roughness: 0.62, envMapIntensity: 0.4 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vH = position.y;');
    sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 1.0, vH));');
  };
  m.customProgramCacheKey = () => 'bar';
  return m;
}

/**
 * weeks: [{ label, byMuscle: { pecho: kg, ... } }] (de más antigua a más reciente)
 * muscles: claves en orden
 */
function mount(container, weeks, muscles) {
  const stage = three.create(container, { fov: 32, camPos: [6.4, 5.2, 7.6], lookAt: [0, 0.5, 0] });
  if (!stage) return () => {};
  const { scene } = stage;

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(4, 6, 3);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.4);
  fill.position.set(-4, 3, -3);
  scene.add(fill);

  const pivot = new THREE.Group();
  scene.add(pivot);

  const nx = weeks.length, nz = muscles.length;
  const text = container.clientWidth < 500 ? 1.6 : 1.15; // en el móvil la escena sale más pequeña: letra más grande
  const gap = 0.62, bw = 0.42;
  const maxV = Math.max(1, ...weeks.map(w => Math.max(0, ...muscles.map(m => w.byMuscle[m] || 0))));
  const H = 2.4;
  const ox = -(nx - 1) * gap / 2, oz = -(nz - 1) * gap / 2;

  // Plataforma de caucho, algo más clara en la semana actual
  const plane = (width, color, x, y) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, nz * gap + 0.5), new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, 0);
    pivot.add(mesh);
  };
  plane(nx * gap + 0.5, 0x232628, 0, 0);
  plane(gap, 0x3a4320, ox + (nx - 1) * gap, 0.004);

  const bars = [];
  const geo = roundedBar(bw);
  weeks.forEach((w, i) => {
    const current = i === nx - 1;
    muscles.forEach((m, j) => {
      const v = w.byMuscle[m] || 0;
      const h = Math.max(0.02, v / maxV * H);
      const t = v / maxV;
      const color = current ? new THREE.Color(0xb9e62e) : new THREE.Color(0x565c5e).lerp(new THREE.Color(0x8b918c), t);
      const mesh = new THREE.Mesh(geo, barMaterial(color));
      mesh.position.set(ox + i * gap, 0, oz + j * gap);
      mesh.scale.y = 0.001;
      mesh.userData.h = h;
      mesh.userData.delay = i * 0.08 + j * 0.04;
      pivot.add(mesh);
      bars.push(mesh);
    });
    const lbl = labelSprite(w.label, current ? '#C6F432' : '#A9AEA7', 0.16 * text);
    lbl.position.set(ox + i * gap, 0.05, oz + nz * gap - 0.05);
    pivot.add(lbl);
  });
  // Valor (en toneladas o kg) encima de cada barra de la semana actual
  const lastW = weeks[nx - 1];
  muscles.forEach((m, j) => {
    const v = lastW.byMuscle[m] || 0;
    if (!v) return;
    const txt = v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('es-ES') + ' t' : Math.round(v) + ' kg';
    const lbl = labelSprite(txt, '#ECEEE6', 0.15 * text);
    lbl.position.set(ox + (nx - 1) * gap, Math.max(0.02, v / maxV * H) + 0.14 * text, oz + j * gap);
    lbl.material.opacity = 0;
    lbl.userData.fadeIn = 1.2 + j * 0.05;
    pivot.add(lbl);
  });
  muscles.forEach((m, j) => {
    const lbl = labelSprite(ui.muscleLabel(m), '#ECEEE6', 0.16 * text);
    lbl.center.set(0, 0.5);
    lbl.position.set(ox + nx * gap - 0.15, 0.05, oz + j * gap);
    pivot.add(lbl);
  });

  let t0 = 0;
  stage.onFrame(dt => {
    t0 += dt;
    bars.forEach(b => {
      const k = Math.min(1, Math.max(0, (t0 - b.userData.delay) / 0.9));
      const e = 1 - Math.pow(1 - k, 3);
      b.scale.y = Math.max(0.001, b.userData.h * e);
    });
    pivot.children.forEach(o => { if (o.userData.fadeIn && o.material.opacity < 1) o.material.opacity = Math.min(1, Math.max(0, (t0 - o.userData.fadeIn) * 2)); });
  });
  three.dragRotate(stage, pivot, { autoRotate: 0.12, tilt: false });

  if (stage.reducedMotion) {
    bars.forEach(b => { b.scale.y = b.userData.h; });
    pivot.children.forEach(o => { if (o.userData.fadeIn) o.material.opacity = 1; });
    stage.render();
  }

  return () => {
    pivot.traverse(o => { if (o.userData.tex) o.userData.tex.dispose(); });
    stage.dispose();
  };
}

export const bars3d = { mount };
