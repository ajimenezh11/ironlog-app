/**
 * start.js: sirve IronLog en tu ordenador.
 *
 *   npm start      http://localhost:3000  con las cuentas y los datos en este ordenador (nube-local.js)
 *   npm run web    http://localhost:5500  con tu proyecto de Supabase, tal como estará en internet
 *
 * Solo se sirven los archivos que se publican: nada de lo demás (node_modules, .git, los datos) se puede pedir.
 * Para abrirla desde el móvil en la misma wifi: en cmd, set HOST=0.0.0.0&& npm start
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PUBLIC = ['index.html', 'manifest.webmanifest', 'db.seed.json', 'css', 'js', 'vendor', 'icons'];
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};

/** Archivo que corresponde a una dirección, o null si no es de los que se publican. */
function publicFile(url) {
  let name;
  try { name = decodeURIComponent(new URL(url, 'http://x').pathname).slice(1) || 'index.html'; } catch (e) { return null; }
  const file = path.resolve(ROOT, name); // aquí ya están resueltos los «..», también con las barras de Windows
  const allowed = PUBLIC.map(x => path.join(ROOT, x)).some(x => file === x || file.startsWith(x + path.sep));
  return allowed && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

function serveFile(req, res) {
  const file = publicFile(req.url);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No existe');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

/** Arranca el servidor. cloud: la nube de nube-local.js, o null para servir solo los archivos. */
export function serve({ port, host, cloud = null }) {
  const server = http.createServer(async (req, res) => {
    if (!cloud || !(await cloud.handle(req, res))) serveFile(req, res);
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, () => resolve(server)); });
}

if (path.basename(process.argv[1] || '') === 'start.js') { // no al importarlo desde las pruebas o revisar.js
  const onlyFiles = process.argv.includes('--solo-web');
  const port = onlyFiles ? 5500 : 3000; // environment.js distingue los dos modos por el puerto
  const host = process.env.HOST || 'localhost';
  try {
    // Primero el puerto: si está ocupado, la otra ventana ya tiene abierta la misma base de datos
    let cloud = null;
    await serve({ port, host, cloud: onlyFiles ? null : { handle: async (...request) => (await cloud).handle(...request) } });
    if (!onlyFiles) cloud = import('./nube-local.js').then(m => m.createCloud({ folder: path.join(ROOT, '.nube-local') }));
    await cloud;
    console.log('\n  IronLog en marcha: http://localhost:' + port);
    if (cloud) console.log('  Correos de prueba: http://localhost:' + port + '/_correo\n  Las cuentas y los datos se quedan en la carpeta .nube-local');
    console.log('\n  Para pararlo: Ctrl + C\n');
  } catch (err) {
    console.error(err.code === 'EADDRINUSE' ? '\n  El puerto ' + port + ' ya está ocupado: cierra la otra ventana donde tengas IronLog.\n' : err);
    process.exit(1);
  }
}
