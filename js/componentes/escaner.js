/**
 * componentes/escaner.js
 * Lector de códigos de barras con la cámara, usando dos APIs del navegador:
 *  - navigator.mediaDevices.getUserMedia: vídeo de la cámara (pide permiso y solo
 *    existe en páginas https o en localhost);
 *  - BarcodeDetector: reconoce los códigos de una imagen. Está en Chrome para Android
 *    y en algunos ordenadores, pero no en todos los navegadores.
 * Si falta alguna, supported() devuelve false y la página no muestra el botón:
 * el código se puede escribir a mano.
 */
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'];
let stream = null;
let timer = null;

function supported() {
  return 'BarcodeDetector' in window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

/** Apaga la cámara. Se llama siempre al cerrar la ventana o salir de la página. */
function stop() {
  clearTimeout(timer);
  if (stream) stream.getTracks().forEach(track => track.stop());
  stream = null;
}

/**
 * Muestra la cámara en `container` y resuelve con el primer código que cumpla isValid.
 * Rechaza con un mensaje para el usuario si no hay cámara o no da permiso.
 */
async function scan(container, isValid) {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (err) {
    throw new Error(err.name === 'NotFoundError' ? 'No se ha encontrado ninguna cámara.' : 'No hay permiso para usar la cámara.');
  }
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  container.replaceChildren(video);
  container.insertAdjacentHTML('beforeend', '<span class="scan-line" aria-hidden="true"></span><p class="scan-help" role="status">Apunta al código de barras</p>');
  await video.play();

  const detector = new BarcodeDetector({ formats: FORMATS });
  return new Promise(resolve => {
    async function look() {
      if (!stream) return; // se ha cerrado la ventana
      const codes = await detector.detect(video).catch(() => []);
      const found = codes.map(c => c.rawValue).find(isValid);
      if (found) { stop(); resolve(found); return; }
      timer = setTimeout(look, 200); // cinco lecturas por segundo bastan y gastan poco
    }
    look();
  });
}

export const barcodeScanner = { supported, scan, stop };
