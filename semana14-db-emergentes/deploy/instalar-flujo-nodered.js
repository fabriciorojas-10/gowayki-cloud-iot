// Parte en Node.js de instalar-flujo-nodered.sh (no ejecutar directo).
// Usa la API de administración de Node-RED: https://nodered.org/docs/api/admin/
'use strict';
const fs = require('fs');
const readline = require('readline');
const { execFileSync } = require('child_process');

const { U, FLUJO, NR_URL, NR_USER, NR_PASS, DB_NAME, DB_USER, DB_PASS } = process.env;
const BROKER = `broker_${U}`, DB = `db_${U}`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

if (typeof fetch !== 'function') {
  console.error('Se necesita Node.js 18 o más nuevo (node --version).');
  process.exit(1);
}

function preguntarOculto(texto) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let mudo = false, respondido = false;
    rl._writeToOutput = (s) => { if (!mudo) process.stdout.write(s); };
    rl.on('close', () => { if (!respondido) { process.stdout.write('\n'); resolve(''); } });
    rl.question(texto, (r) => { respondido = true; rl.close(); process.stdout.write('\n'); resolve(r); });
    mudo = true;
  });
}

let token = null;
async function api(metodo, ruta, cuerpo, extra = {}) {
  const headers = { 'Node-RED-API-Version': 'v2', ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(NR_URL + ruta, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta} → HTTP ${r.status} ${texto.slice(0, 200)}`);
  try { return JSON.parse(texto); } catch { return texto; }
}

function contar(sql) {
  const out = execFileSync('mysql', ['-N', '-u', DB_USER, DB_NAME, '-e', sql],
    { env: { ...process.env, MYSQL_PWD: DB_PASS }, encoding: 'utf8' });
  return parseInt(out.trim(), 10);
}

async function esperarCambio(sql, antes, ms = 8000) {
  for (let t = 0; t < ms; t += 400) {
    const ahora = contar(sql);
    if (ahora !== antes) return ahora;
    await espera(400);
  }
  return contar(sql);
}

(async () => {
  // Login en el editor (si tiene adminAuth)
  if (NR_USER) {
    const r = await api('POST', '/auth/token', {
      client_id: 'node-red-admin', grant_type: 'password', scope: '*', username: NR_USER, password: NR_PASS,
    }).catch(() => null);
    if (!r || !r.access_token) { console.error('Usuario o clave del editor de Node-RED incorrectos.'); process.exit(1); }
    token = r.access_token;
    console.log('  ✔ Sesión en Node-RED');
  }

  const tipos = await api('GET', '/nodes', undefined, { Accept: 'application/json' });
  if (!JSON.stringify(tipos).includes('"MySQLdatabase"')) {
    console.error('Este Node-RED aún no tiene cargado node-red-node-mysql. Reinícialo (pm2 restart ...) y repite.');
    process.exit(1);
  }

  const nuevos = JSON.parse(fs.readFileSync(FLUJO, 'utf8'));
  const idsNuevos = new Set(nuevos.map((n) => n.id));
  const { rev, flows: actuales } = await api('GET', '/flows');

  // Quita una versión anterior de estas pestañas (re-ejecución), pero conserva el bróker si ya existía
  const brokerExistente = actuales.find((n) => n.id === BROKER);
  const tabsS14 = new Set(nuevos.filter((n) => n.type === 'tab').map((n) => n.id));
  const quedan = actuales.filter((n) => !idsNuevos.has(n.id) && !tabsS14.has(n.z) || n.id === BROKER);

  const agregar = [];
  for (const n of nuevos) {
    if (n.id === BROKER && brokerExistente) continue;
    const copia = { ...n };
    if (n.id === DB) copia.credentials = { user: DB_USER, password: DB_PASS };
    if (n.id === BROKER) {
      console.log(`No había bróker "${BROKER}" en este Node-RED: se crea uno nuevo.`);
      const clave = await preguntarOculto(`Clave MQTT del usuario "${U}": `);
      if (clave) copia.credentials = { user: U, password: clave };
      else console.log('  ! Sin clave MQTT: ponla luego en el editor (doble clic en el bróker → Security).');
    }
    agregar.push(copia);
  }
  if (brokerExistente) console.log(`  ✔ Se reutiliza el bróker "${brokerExistente.name || BROKER}" (con su usuario y clave)`);

  await api('POST', '/flows', { rev, flows: [...quedan, ...agregar] }, { 'Node-RED-Deployment-Type': 'flows' });
  console.log('  ✔ Flujo importado y desplegado (pestañas "S14 Reto 2" y "S14 Reto 3")');

  // Prueba real usando los inject del propio flujo
  await espera(3000);  // conexión a MQTT y MySQL
  const pre = `s14${U}_`;
  let ok = true;

  const r0 = contar('SELECT COUNT(*) FROM registros');
  await api('POST', `/inject/${pre}r2_inj0`);                          // Simular CREATE
  const r1 = await esperarCambio('SELECT COUNT(*) FROM registros', r0);
  console.log(r1 === r0 + 1 ? `  ✔ Reto 2 CREATE: registros ${r0} → ${r1}` : (ok = false, `  ✘ Reto 2 CREATE no insertó (registros sigue en ${r1})`));
  if (r1 === r0 + 1) {
    await api('POST', `/inject/${pre}r2_inj3`);                        // Simular DELETE (limpia la prueba)
    const r2 = await esperarCambio('SELECT COUNT(*) FROM registros', r1);
    console.log(r2 === r0 ? `  ✔ Reto 2 DELETE: registros ${r1} → ${r2} (prueba borrada)` : (ok = false, `  ✘ Reto 2 DELETE no borró`));
  }

  const a0 = contar("SELECT COUNT(*) FROM accesos WHERE resultado = 'PERMITIDO'");
  await api('POST', `/inject/${pre}r3_inj0`);                          // Correcto admin
  const a1 = await esperarCambio("SELECT COUNT(*) FROM accesos WHERE resultado = 'PERMITIDO'", a0);
  console.log(a1 === a0 + 1 ? '  ✔ Reto 3: acceso de prueba PERMITIDO y registrado en accesos' : (ok = false, '  ✘ Reto 3 no registró el acceso'));

  console.log(ok
    ? `\nListo. Abre el editor de Node-RED (panel Debug) y tu phpMyAdmin (db-${U}) para verlo.\nEl ESP32/Wokwi debe usar MQTT_USER "${U}".`
    : '\nEl flujo quedó desplegado pero una prueba falló: abre el editor y mira los nodos en rojo y el panel Debug.');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
