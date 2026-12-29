/**
 * revisar.js: lo que hay que mirar antes de publicar (npm run revisar). Se pasa a mano antes de unir un
 * cambio a main, porque lo que entra en main se publica solo.
 *  - js/environment.js no lleva una clave secreta;
 *  - si las cuentas están conectadas, el aviso de privacidad dice quién responde de los datos;
 *  - en los archivos que se publican no hay nada con pinta de secreto.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC } from './start.js';

globalThis.location = { port: '', origin: '' };
const { env } = await import('../js/environment.js');
const { isSecretKey } = await import('../js/servicios/cuenta.js');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { URL: address, KEY } = env.CLOUD;
const problems = [], notes = [];

if (!address && !KEY) notes.push('Las cuentas no están conectadas: se publica solo con «Probar IronLog» (doc/poner-en-internet.md).');
else {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(address)) problems.push('La dirección de Supabase tiene que ser como https://xxxxxxxx.supabase.co, sin nada detrás.');
  if (isSecretKey(KEY)) problems.push('KEY es una clave SECRETA. Quítala, cámbiala en Supabase (ya no vale guardarla) y pon la publicable.');
  else if (!KEY) problems.push('Falta KEY, la clave publicable.');
  if (!env.OWNER.MAIL) notes.push('La app no tiene correo propio: «Confirm email» tiene que estar apagado en Supabase y nadie puede recuperar su contraseña.');
  Object.entries(env.OWNER).filter(([name, value]) => !value && name !== 'MAIL').forEach(([name]) => problems.push('Falta OWNER.' + name + ': sale en el aviso de privacidad.'));
}

const SECRET = /sb_secret_[\w-]{10,}|service_role["'\s:]+eyJ|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?:\/\/[^\s"']+:[^\s"']+@/;
function look(file) {
  if (fs.statSync(file).isDirectory()) { fs.readdirSync(file).forEach(name => look(path.join(file, name))); return; }
  if (/\.(png|woff2)$/.test(file) || file.includes('vendor')) return;
  if (SECRET.test(fs.readFileSync(file, 'utf8'))) problems.push('Parece que hay un secreto en ' + path.relative(root, file));
}
PUBLIC.forEach(name => look(path.join(root, name)));

notes.forEach(n => console.log('  · ' + n));
problems.forEach(p => console.error('  ✗ ' + p));
console.log(problems.length ? '\nNo la publiques todavía.' : '  ✓ Lista para publicar');
process.exit(problems.length ? 1 : 0);
