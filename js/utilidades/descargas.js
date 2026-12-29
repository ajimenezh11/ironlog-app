/**
 * utilidades/descargas.js
 * Descarga un texto como archivo: un enlace invisible a un Blob, que se pulsa por código.
 */
export async function downloadFile(name, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000); // libera la memoria del Blob
}
