/**
 * utilidades/pantalla.js
 * Evita que el móvil apague la pantalla mientras entrenas (Screen Wake Lock API).
 * El navegador suelta el bloqueo al cambiar de pestaña: por eso se vuelve a pedir al regresar.
 * Si no se puede (navegador antiguo, batería baja, página incrustada), la app funciona igual.
 */
export function keepAwake() {
  let lock = null, active = true;
  async function request() {
    if (!active || document.hidden || !('wakeLock' in navigator)) return;
    try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; }
    if (!active && lock) lock.release();
  }
  document.addEventListener('visibilitychange', request);
  request();
  return () => {
    active = false;
    document.removeEventListener('visibilitychange', request);
    if (lock) lock.release().catch(() => {});
  };
}
