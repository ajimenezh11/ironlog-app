/**
 * escenas3d/escenario.js
 * Base común para todas las escenas 3D (Three.js r149, incluido en /vendor).
 *
 *  - Crea el renderer y la cámara ajustados al contenedor.
 *  - Redimensiona con ResizeObserver.
 *  - Pausa el render cuando la escena no está en pantalla (IntersectionObserver)
 *    o la pestaña está oculta, para no gastar batería.
 *  - Genera un "entorno de estudio" para que los metales tengan reflejos.
 *  - Si el navegador no tiene WebGL, devuelve null y la vista muestra un aviso.
 *  - dispose() libera GPU, observers y eventos al salir de la vista.
 */
// Gestión de color correcta: los colores hex se interpretan en sRGB (como en CSS)
if (typeof THREE !== 'undefined' && THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function webglAvailable() {
  if (typeof THREE === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

/**
 * Mini estudio fotográfico: una caja con paneles de luz que se refleja en los metales.
 * claro: paredes blancas · metal: además, luces y franjas oscuras delante, que son las que dibujan el brillo.
 */
function studioEnvironment(renderer, kind) {
  const claro = kind === 'claro' || kind === 'metal';
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(10, 10, 10),
    new THREE.MeshBasicMaterial({ color: claro ? 0xb7bbb2 : 0x0b0d12, side: THREE.BackSide })
  );
  env.add(room);
  const panel = (color, intensity, w, h, x, y, z, ry) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    if (ry) m.rotateZ(ry);
    env.add(m);
  };
  panel(0xffffff, 1.6, 4, 1.2, 0, 4.5, 2);        // luz cenital
  panel(0xffffff, 0.9, 1.2, 4, -4.5, 0.5, 1);     // lateral izquierda
  if (claro) {
    panel(0x2a2e31, 1, 0.8, 6, 4.5, 0, 1.5);      // franja oscura: sin ella el cromo sale plano
    panel(0x4a5054, 1, 6, 0.7, 0, -3.5, 3);
    if (kind === 'metal') {
      panel(0xffffff, 2.6, 2.6, 8, -4, 0.6, 2.6);
      panel(0x3a3e40, 1, 1.1, 8, -1.9, 0, 4.4);
      panel(0xffffff, 1.9, 1.8, 8, 0.6, 0.6, 4.8);
      panel(0x3a3e40, 1, 9, 1.6, 0, -4, 1.5);
    }
  } else {
    panel(0xc6f432, 0.9, 1, 4, 4.5, 0, -1);       // acento lima derecha
    panel(0x8fa3ff, 0.5, 4, 1, 0, -2, -4.5);      // contraluz frío
  }
  const tex = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  room.geometry.dispose(); room.material.dispose();
  return tex;
}

/**
 * Crea una escena en `container`.
 * opts: { fov, camPos:[x,y,z], lookAt:[x,y,z], env: false (sin reflejos), 'claro' o 'metal', alpha: bool }
 * Devuelve { scene, camera, renderer, onFrame(fn), dispose(), el } o null sin WebGL.
 */
function create(container, opts) {
  opts = opts || {};
  if (!webglAvailable()) {
    container.classList.add('no3d');
    container.innerHTML = '<p class="muted small">Tu navegador no tiene WebGL activado, así que esta vista 3D no está disponible.</p>';
    return null;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: opts.alpha !== false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure || 1.05;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = 'stage-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  if (opts.env !== false) scene.environment = studioEnvironment(renderer, opts.env);

  const camera = new THREE.PerspectiveCamera(opts.fov || 35, 1, 0.1, 100);
  const cp = opts.camPos || [0, 0, 6];
  camera.position.set(cp[0], cp[1], cp[2]);
  const la = opts.lookAt || [0, 0, 0];
  camera.lookAt(la[0], la[1], la[2]);

  const callbacks = [];
  const clock = new THREE.Clock();
  let visible = true, running = false, raf = 0, disposed = false;

  function resize() {
    const w = container.clientWidth || 300;
    const h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderOnce();
  }

  function renderOnce() {
    if (!disposed) renderer.render(scene, camera);
  }

  function loop() {
    if (!running || disposed) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    callbacks.forEach(fn => fn(dt, t));
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || disposed || reducedMotion) { renderOnce(); return; }
    running = true;
    clock.getDelta();
    raf = requestAnimationFrame(loop);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  const io = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    visible && !document.hidden ? start() : stop();
  }, { threshold: 0.01 });
  io.observe(container);
  const onVis = () => { (!document.hidden && visible) ? start() : stop(); };
  document.addEventListener('visibilitychange', onVis);

  resize();
  start();

  function dispose() {
    disposed = true;
    stop();
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
    if (scene.environment) scene.environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss && renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  return {
    scene, camera, renderer, el: renderer.domElement, reducedMotion,
    onFrame(fn) { callbacks.push(fn); },
    render: renderOnce,
    dispose
  };
}

/**
 * Rotación arrastrando (ratón y táctil) con inercia, sin dependencias.
 * target: Object3D a girar. Devuelve una función para quitar los eventos.
 */
function dragRotate(stage, target, opts) {
  opts = opts || {};
  const el = stage.el;
  let dragging = false, lastX = 0, lastY = 0, vx = 0, vy = 0, moved = 0;
  let aim = null; // ángulo en el que hay que quedarse (turnTo)
  const maxTilt = opts.maxTilt != null ? opts.maxTilt : 0.5;
  el.style.touchAction = 'pan-y';
  el.style.cursor = 'grab';

  const down = e => {
    dragging = true; moved = 0; aim = null;
    lastX = e.clientX; lastY = e.clientY;
    el.setPointerCapture && el.setPointerCapture(e.pointerId);
    el.style.cursor = 'grabbing';
  };
  const move = e => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    vx = dx * 0.008; vy = dy * 0.006;
    target.rotation.y += vx;
    if (opts.tilt !== false) target.rotation.x = THREE.MathUtils.clamp(target.rotation.x + vy, -maxTilt, maxTilt);
  };
  const up = () => { dragging = false; el.style.cursor = 'grab'; };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);

  stage.onFrame(dt => {
    if (dragging) return;
    if (aim !== null) { // por el camino más corto
      const diff = THREE.MathUtils.euclideanModulo(aim - target.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
      target.rotation.y += diff * Math.min(1, dt * 5);
      vx = vy = 0;
      return;
    }
    // Inercia que se va frenando y luego giro automático suave
    vx *= 0.94; vy *= 0.9;
    target.rotation.y += vx + (opts.autoRotate ? opts.autoRotate * dt : 0);
    if (opts.autoCenter) target.rotation.y += (0 - target.rotation.y) * 0.05; // vuelve solo a mirar al frente
    if (opts.tilt !== false) target.rotation.x += (0 - target.rotation.x) * 0.02 + vy * 0.2;
  });

  /** Gira hasta un ángulo y se queda ahí hasta que se arrastre o se llame con null. */
  function turnTo(angle) {
    aim = angle;
    if (stage.reducedMotion && angle !== null) target.rotation.y = angle;
  }

  return { wasDrag: () => moved > 6, turnTo };
}

/**
 * Efecto holográfico para MeshStandardMaterial / MeshPhysicalMaterial (onBeforeCompile):
 *  - borde luminoso tipo Fresnel (más brillo donde la superficie se ve de canto)
 *  - "barrido de escáner": una franja horizontal que recorre el modelo
 * shared: uniforms compartidos entre materiales ({ uTime, uScanY }).
 */
function holo(material, opts, shared) {
  opts = opts || {};
  const own = {
    uRimColor: { value: new THREE.Color(opts.rimColor != null ? opts.rimColor : 0xc6f432) },
    uRimPower: { value: opts.rimPower || 2.4 },
    uRimStrength: { value: opts.rimStrength != null ? opts.rimStrength : 0.8 },
    uScanStrength: { value: opts.scanStrength != null ? opts.scanStrength : 0 }
  };
  const u = Object.assign(own, shared || { uTime: { value: 0 }, uScanY: { value: -99 } });
  material.userData.holo = u;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = 'varying float vHoloY;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vHoloY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = [
      'uniform vec3 uRimColor; uniform float uRimPower; uniform float uRimStrength;',
      'uniform float uScanY; uniform float uScanStrength; uniform float uTime;',
      'varying float vHoloY;'
    ].join('\n') + '\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      [
        '#include <emissivemap_fragment>',
        'float holoRim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), uRimPower);',
        'float holoScan = exp(-pow((vHoloY - uScanY) * 14.0, 2.0)) * uScanStrength;',
        'float holoLines = (0.6 + 0.4 * step(0.5, fract(vHoloY * 60.0 - uTime * 0.6))) * holoRim;',
        'totalEmissiveRadiance += uRimColor * (holoLines * uRimStrength + holoScan);'
      ].join('\n'));
  };
  material.customProgramCacheKey = () => 'holo';
  return u;
}

/** Textura de brillo radial (para halos y partículas con mezcla aditiva). */
function glowTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner || 'rgba(255,255,255,1)');
  g.addColorStop(0.25, outer || 'rgba(198,244,50,.55)');
  g.addColorStop(1, 'rgba(198,244,50,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

export const three = { create, dragRotate, webglAvailable, reducedMotion, holo, glowTexture };
