/**
 * tests/cuentas.test.js
 * Las cuentas de principio a fin: la librería de Supabase (vendor/supabase.js) y el código de la app contra
 * scripts/nube-local.js, que usa PostgreSQL de verdad con supabase/esquema.sql.
 * Uso: npm test
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createCloud } from '../scripts/nube-local.js';
import { serve } from '../scripts/start.js';

const root = new URL('../', import.meta.url);
const read = file => fs.readFileSync(new URL(file, root), 'utf8');

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (err) { failed++; console.error('  ✗ ' + name + '\n    ' + String(err.stack).slice(0, 700)); }
}

// ---------- Lo mínimo de un navegador ----------
const cloud = await createCloud();
const server = await serve({ port: 0, host: '127.0.0.1', cloud });
const origin = 'http://127.0.0.1:' + server.address().port;
const saved = new Map();
globalThis.localStorage = { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)), removeItem: k => saved.delete(k) };
globalThis.location = { port: '3000', origin, href: origin + '/index.html', pathname: '/index.html', search: '', hash: '' };
globalThis.history = { replaceState(state, title, url) { location.hash = ''; location.lastHash = url; } };
const realFetch = globalThis.fetch;
globalThis.fetch = (url, options) => realFetch(String(url).startsWith('http') ? url : origin + '/' + url, options);
vm.runInThisContext(read('vendor/supabase.js')); // crea la variable global supabase, como en index.html

/** La app recién abierta: cada una tiene su propia copia del módulo de cuentas, como dos navegadores. */
let copies = 0;
async function openApp(hash = '') {
  location.hash = hash;
  const { account } = await import('../js/servicios/cuenta.js?copia=' + (++copies));
  return { account, link: await account.start() };
}
const hashOf = url => '#' + url.split('#')[1];
/** Lo que queda detrás de la almohadilla al abrir el último correo, si es el que trae Supabase de serie. */
async function followPlain(mail = cloud.mails[0]) {
  return hashOf((await fetch(mail.plain, { redirect: 'manual' })).headers.get('location'));
}
/** Abre el último correo de los de supabase/correos y pulsa el botón. */
async function openMail(mail = cloud.mails[0]) {
  const app = await openApp(hashOf(mail.link));
  assert.equal(app.link, 'confirmar');
  await app.account.confirm();
  return app.account;
}
const fails = (promise, code) => assert.rejects(promise, err => { assert.equal(err.code, code, err.message); assert.ok(!/undefined|\[object/.test(err.message)); return true; });

const { startApi } = await import('../js/servicios/api-local.js');
const { cloudStorage } = await import('../js/servicios/almacen-nube.js');
const { browserStorage } = await import('../js/servicios/almacen-navegador.js');
const { isSecretKey } = await import('../js/servicios/cuenta.js');
const { http } = await import('../js/servicios/http.js');
const { isStale, leaderboard } = await import('../js/servicios/clasificacion.js');
const { RANKED, rankOf } = await import('../js/logica/rangos.js');

const ANA = 'ana@ejemplo.com', BLAS = 'blas@ejemplo.com', KEY = 'barra de 20 kilos';
let ana, blas;

console.log('Reglas de la base de datos');
await test('Nadie puede ver ni tocar lo de otra persona (supabase/pruebas/reglas.sql)', async () => {
  const other = await createCloud();
  await other.db.exec(read('supabase/pruebas/reglas.sql'));
  await other.close();
});
await test('El esquema se puede ejecutar dos veces', () => cloud.db.exec(read('supabase/esquema.sql')));

console.log('Crear cuenta y entrar');
await test('Al crear la cuenta llega un correo y no se puede entrar sin activarla', async () => {
  ({ account: ana } = await openApp());
  assert.equal(ana.who, null);
  assert.equal(await ana.register(ANA, KEY), 'correo');
  assert.equal(cloud.mails[0].to, ANA);
  await fails(ana.enter(ANA, KEY), 'email_not_confirmed');
});
await test('Abrir el enlace no lo gasta: activa la cuenta al pulsar el botón, y solo una vez', async () => {
  const [mail] = cloud.mails;
  const scanner = await openApp(hashOf(mail.link)); // un programa de correo que lo abre para revisarlo
  assert.deepEqual([scanner.link, scanner.account.pending, scanner.account.user], ['confirmar', 'email', null]);
  assert.equal(location.hash, '', 'el código no se queda en la dirección');
  ana = await openMail(mail);
  assert.equal(ana.user.email, ANA);
  assert.equal(ana.recovering, false);
  const again = await openApp(hashOf(mail.link));
  await fails(again.account.confirm(), 'otp_expired');
});
await test('También vale el correo que trae Supabase de serie', async () => {
  const { account } = await openApp();
  await account.register('serie@ejemplo.com', KEY);
  const app = await openApp(await followPlain());
  assert.equal(app.link, 'activada');
  assert.equal(app.account.user.email, 'serie@ejemplo.com');
  assert.equal(location.hash, '');
  const again = await openApp(await followPlain());
  assert.deepEqual([again.link, again.account.user], ['caducado', null]);
});
await test('Una página de la app no se confunde con un enlace', () => {
  ['', '#/', '#/rutina/access_token', '#/generador/plan'].forEach(hash => assert.equal(ana.isLink(hash), false, hash));
});
await test('El permiso queda apuntado con su fecha', async () => {
  const { rows: [user] } = await cloud.db.query('select raw_user_meta_data as data, encrypted_password as password from auth.users where email = $1', [ANA]);
  assert.ok(Date.now() - Date.parse(user.data.consent_at) < 60000);
  assert.match(user.data.privacy_version, /^\d{4}-\d\d-\d\d$/);
  assert.ok(!user.password.includes(KEY));
});
await test('Contraseña equivocada, corta o correo que ya existe', async () => {
  const { account } = await openApp();
  await fails(account.enter(ANA, 'otra cosa'), 'invalid_credentials');
  await fails(account.enter('nadie@ejemplo.com', KEY), 'invalid_credentials');
  await fails(account.register('corta@ejemplo.com', '1234567'), 'weak_password');
  const before = cloud.mails.length;
  assert.equal(await account.register(ANA, 'otra contraseña'), 'correo', 'no dice que el correo ya tiene cuenta');
  assert.equal(cloud.mails.length, before);
});
await test('Con «Confirm email» apagado se entra al crear la cuenta, sin ningún correo', async () => {
  const session = [...saved], before = cloud.mails.length;
  saved.clear();
  cloud.confirmEmail = false;
  try {
    const { account } = await openApp();
    assert.equal(await account.register('directa@ejemplo.com', KEY), 'dentro');
    assert.equal(account.user.email, 'directa@ejemplo.com');
    assert.equal(cloud.mails.length, before);
    await account.leave();
    const again = await openApp();
    await fails(again.account.register('directa@ejemplo.com', KEY), 'user_already_exists');
    await again.account.enter('directa@ejemplo.com', KEY);
    assert.equal(again.account.user.email, 'directa@ejemplo.com');
  } finally {
    cloud.confirmEmail = true;
    saved.clear();
    session.forEach(([key, value]) => saved.set(key, value));
  }
});

console.log('Guardar en la nube');
await test('Una cuenta nueva empieza con los catálogos y nada apuntado', async () => {
  const storage = cloudStorage(ana);
  await startApi(storage);
  assert.equal(storage.empty, true);
  const { data } = await http.get('db');
  assert.ok(data.exercises.length > 100 && data.foods.length > 200);
  assert.ok(data.foods.every(f => !f.favorite));
  ['routines', 'programs', 'sessions', 'meals', 'weights'].forEach(list => assert.deepEqual(data[list], []));
});
await test('Lo que se apunta sigue ahí al abrirla en otro dispositivo, en el mismo orden', async () => {
  const { data: routine } = await http.post('routines', { name: 'Pierna', items: [{ exId: 'prensa', sets: 3, reps: 10 }] });
  for (const name of ['Primero', 'Segundo', 'Tercero']) await http.post('programs', { name, routines: [routine.id] });
  await http.put('nutritionGoal', { kcal: 2400 });
  await http.put('settings', { increment: 5 });
  await http.patch('foods/arroz-blanco-cocido', { favorite: true });
  await http.del('foods/' + (await http.get('foods')).data[1].id);
  const { data: before } = await http.get('db');
  const { account } = await openApp();
  await account.enter(ANA, KEY);
  const storage = cloudStorage(account);
  await startApi(storage);
  assert.equal(storage.empty, false);
  const { data: after } = await http.get('db');
  assert.deepEqual(after, before);
  assert.deepEqual(after.programs.map(p => p.name), ['Primero', 'Segundo', 'Tercero']);
});
await test('Cambiar y borrar', async () => {
  const { data: [routine] } = await http.get('routines');
  await http.put('routines/' + routine.id, { ...routine, name: 'Pierna y glúteo' });
  const { data: [first] } = await http.get('programs');
  await http.del('programs/' + first.id);
  await startApi(cloudStorage(ana));
  assert.equal((await http.get('routines')).data[0].name, 'Pierna y glúteo');
  assert.deepEqual((await http.get('programs')).data.map(p => p.name), ['Segundo', 'Tercero']);
});
await test('Con más de mil registros no se pierde ninguno', async () => {
  await cloudStorage(ana).saveAll(Array.from({ length: 2350 }, (x, i) => ({ list: 'meals', id: 'm' + i, item: { id: 'm' + i, date: '2026-12-01', grams: i } })));
  await startApi(cloudStorage(ana));
  const { data } = await http.get('meals');
  assert.equal(data.length, 2350);
  assert.deepEqual(data.map(m => m.grams), Array.from({ length: 2350 }, (x, i) => i));
});
await test('Otra persona no ve nada de lo anterior, ni pidiéndolo a mano', async () => {
  const { account } = await openApp();
  await account.register(BLAS, 'press de banca');
  blas = await openMail();
  await startApi(cloudStorage(blas));
  assert.deepEqual((await http.get('routines')).data, []);
  const all = await blas.client.from('records').select('*');
  assert.deepEqual(all.data, []);
  const stolen = await blas.client.from('records').select('*').eq('user_id', ana.user.id);
  assert.deepEqual(stolen.data, []);
  const forged = await blas.client.from('records').upsert({ user_id: ana.user.id, list: 'weights', id: 'x', data: { kg: 1 } });
  assert.equal(forged.error.code, '42501');
  await blas.client.from('records').delete().eq('user_id', ana.user.id);
  await startApi(cloudStorage(ana));
  assert.equal((await http.get('meals')).data.length, 2350);
});
await test('Sin haber entrado no se lee nada', async () => {
  const { account } = await openApp();
  const { data, error } = await account.client.from('records').select('*');
  assert.equal(data, null);
  assert.equal(error.code, '42501');
});
await test('Si se corta la conexión, avisa y no da el cambio por bueno', async () => {
  await startApi(cloudStorage(blas));
  const online = globalThis.fetch, log = console.error;
  globalThis.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  console.error = () => {};
  await assert.rejects(http.post('weights', { kg: 80 }), err => err.status === 503);
  await fails(blas.enter(BLAS, 'press de banca'), 'offline');
  globalThis.fetch = online;
  console.error = log;
  assert.deepEqual((await http.get('weights')).data, []);
});

console.log('Clasificación');
/** Los rangos de una persona, como los da logica/rangos.js: puntos del global y de los músculos medidos. */
const ranked = (global, muscles = {}) => ({ global: rankOf(global), muscles: Object.fromEntries(RANKED.map(m => [m, muscles[m] ? rankOf(muscles[m]) : null])) });
await test('Solo sale quien se apunta, con su apodo y sus puntos', async () => {
  const mine = leaderboard(ana), other = leaderboard(blas);
  assert.equal(mine.open, true);
  assert.equal(await mine.mine(), null);
  assert.deepEqual(await mine.top('global'), []);
  await mine.join('Ana 90', ranked(250, { pecho: 410 }));
  assert.equal(await other.mine(), null);
  assert.deepEqual(await other.top('global'), [{ place: 1, alias: 'Ana 90', points: 250, mine: false, people: 1 }], 'ni el correo, ni el peso, ni de quién es');
  await other.join('Blas', ranked(300));
  assert.deepEqual((await mine.top('global')).map(r => [r.place, r.alias, r.mine]), [[1, 'Blas', false], [2, 'Ana 90', true]]);
  assert.deepEqual((await other.top('pecho')).map(r => r.alias), ['Ana 90'], 'sin medir un músculo no se sale en él');
});
await test('Dos personas no pueden tener el mismo apodo, y un correo no vale', async () => {
  await assert.rejects(leaderboard(blas).join('ANA 90', ranked(1)), /ya lo tiene otra persona/);
  await assert.rejects(leaderboard(blas).join(BLAS, ranked(1)), /no vale/);
  await leaderboard(blas).join('Blas el fuerte', ranked(300));
  assert.equal((await leaderboard(blas).mine()).alias, 'Blas el fuerte');
});
await test('Los puntos se ponen al día sin apuntar a quien no quiere salir', async () => {
  const mine = leaderboard(ana), now = ranked(320, { pecho: 430 });
  assert.equal(isStale(await mine.mine(), now), true);
  await mine.sync(now);
  assert.equal(isStale(await mine.mine(), now), false);
  assert.deepEqual((await mine.top('global')).map(r => r.alias), ['Ana 90', 'Blas el fuerte']);
  await leaderboard(blas).leave();
  await leaderboard(blas).sync(ranked(700));
  assert.equal(await leaderboard(blas).mine(), null);
  assert.deepEqual((await mine.top('global')).map(r => r.alias), ['Ana 90']);
});
await test('Nadie lee ni cambia la fila de otra persona, ni sin cuenta', async () => {
  assert.deepEqual((await blas.client.from('ranking').select('alias')).data, []);
  await blas.client.from('ranking').update({ global: 0 }).eq('user_id', ana.user.id);
  await blas.client.from('ranking').delete().eq('user_id', ana.user.id);
  assert.equal((await leaderboard(ana).mine()).global, 320);
  assert.equal((await blas.client.from('ranking').upsert({ user_id: ana.user.id, alias: 'Falsa', global: 1 })).error.code, '42501');
  const { account } = await openApp();
  await account.client.auth.signOut({ scope: 'local' });
  assert.equal((await account.client.rpc('leaderboard', { list: 'global' })).error.code, '42501');
  assert.equal(leaderboard({ client: account.client, user: null }).open, false);
});

console.log('Probar sin cuenta');
await test('La prueba empieza con datos de ejemplo y se queda en el navegador', async () => {
  const { account } = await openApp();
  account.startTrial();
  assert.equal(account.who, 'prueba');
  await startApi(browserStorage);
  assert.ok((await http.get('sessions')).data.length > 10);
  assert.deepEqual(await browserStorage.created(), []);
  await http.post('routines', { id: 'mia', name: 'Mi rutina', items: [] });
  await http.patch('routines/pecho', { name: 'Pecho a mi manera' });
  await http.post('sessions', { id: 's-mia', date: '2026-12-29T10:00:00.000Z', routineId: 'mia', entries: [] });
  assert.equal((await openApp()).account.who, 'prueba', 'sigue en la prueba al volver a abrirla');
});
await test('Lo creado en la prueba se puede pasar a una cuenta nueva, sin los datos de ejemplo', async () => {
  const items = await browserStorage.created();
  assert.deepEqual(items.map(x => x.list + '/' + x.id).sort(), ['routines/mia', 'routines/pecho', 'sessions/s-mia']);
  await cloudStorage(blas).saveAll(items);
  await startApi(cloudStorage(blas));
  assert.deepEqual((await http.get('routines')).data.map(r => r.name).sort(), ['Mi rutina', 'Pecho a mi manera']);
  assert.equal((await http.get('sessions')).data.length, 1);
  browserStorage.clear();
  assert.deepEqual(await browserStorage.created(), []);
});
await test('Entrar en una cuenta termina la prueba', async () => {
  const { account } = await openApp();
  assert.equal(account.trial, true);
  let changes = 0;
  account.onChange(() => changes++);
  await account.enter(BLAS, 'press de banca');
  assert.equal(account.trial, false);
  assert.equal(account.who, blas.user.id);
  assert.equal(changes, 1);
});

console.log('Contraseña y cierre');
await test('He olvidado la contraseña: el enlace deja poner otra y la vieja ya no vale', async () => {
  const { account } = await openApp();
  const before = cloud.mails.length;
  await account.recover('nadie@ejemplo.com'); // no da error: así no se sabe quién tiene cuenta
  assert.equal(cloud.mails.length, before);
  await account.recover(ANA);
  ana = await openMail();
  assert.equal(ana.recovering, true);
  assert.equal(location.lastHash, '#/nueva-clave');
  await fails(ana.changePassword(KEY), 'same_password');
  await ana.changePassword('sentadilla profunda');
  assert.equal(ana.recovering, false);
  await fails(account.enter(ANA, KEY), 'invalid_credentials');
  await account.enter(ANA, 'sentadilla profunda');
  await account.recover(ANA);
  assert.equal((await openApp(await followPlain())).link, 'clave', 'con el correo de serie también');
});
await test('Al cambiarla se cierra la sesión en los demás dispositivos', async () => {
  const phone = (await openApp()).account, laptop = (await openApp()).account;
  await phone.enter(ANA, 'sentadilla profunda');
  await laptop.enter(ANA, 'sentadilla profunda');
  await fails(laptop.check('otra'), 'invalid_credentials');
  await laptop.changePassword('peso muerto rumano');
  const { error } = await phone.client.auth.refreshSession();
  assert.equal(error.code, 'refresh_token_not_found');
  assert.equal(laptop.user.email, ANA);
  ana = laptop;
});
await test('Cerrar sesión', async () => {
  await blas.leave();
  assert.equal(blas.who, null);
  assert.equal(blas.leaving, true);
});
await test('Borrar la cuenta borra también todo lo guardado', async () => {
  const id = ana.user.id;
  await ana.remove();
  assert.equal(ana.who, null);
  for (const table of ['records', 'ranking']) {
    const { rows: [{ n }] } = await cloud.db.query(`select count(*)::int as n from public.${table} where user_id = $1`, [id]);
    assert.equal(n, 0, table);
  }
  const { account } = await openApp();
  await fails(account.enter(ANA, 'peso muerto rumano'), 'invalid_credentials');
});

console.log('Antes de publicar');
await test('Distingue una clave secreta de una pública', () => {
  const jwt = role => 'x.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.y';
  assert.equal(isSecretKey('sb_publishable_abc'), false);
  assert.equal(isSecretKey('sb_secret_abc'), true);
  assert.equal(isSecretKey(jwt('anon')), false);
  assert.equal(isSecretKey(jwt('service_role')), true);
});
await test('El servidor local solo da los archivos de la web', async () => {
  for (const path of ['/package.json', '/.git/config', '/.nube-local/clave', '/js/../package.json', '/js/%2e%2e/package.json', '/js/..%2fpackage.json', '/js/..%5cpackage.json', '/js%5c..%5cpackage.json', '/js', '/node_modules/', '/%']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  assert.equal((await fetch(origin + '/')).status, 200);
});

server.close();
await cloud.close();
console.log('\n' + passed + ' pruebas correctas' + (failed ? ', ' + failed + ' con fallos' : ''));
process.exit(failed ? 1 : 0);
