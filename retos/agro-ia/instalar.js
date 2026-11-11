// Instala o actualiza la pestaña "Reto IA · Agro" en el Node-RED del servidor.
// Reemplaza solo los nodos agro_* (su pestaña, su bróker y su grupo de /ui/); no toca
// ningún otro flujo. Guarda un respaldo antes de desplegar.
//
// Uso en el servidor:
//   node retos/agro-ia/instalar.js                       instala en Node-RED (127.0.0.1:1880)
//   node retos/agro-ia/instalar.js --exportar flujo.json  solo genera el JSON para importarlo a mano
const fs = require('fs');
const path = require('path');
const rl = require('readline');
const { construir } = require('./nodered/flujo');

const BASE = process.env.NR_BASE || 'http://127.0.0.1:1880/admin';

function preguntar(texto, oculto) {
  return new Promise((ok) => {
    const r = rl.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) r._writeToOutput = (s) => { if (s.includes(texto)) r.output.write(s); };
    r.question(texto, (a) => { r.close(); if (oculto) console.log(); ok(a.trim()); });
  });
}

async function instalar() {
  const opciones = {};
  if (process.env.AGRO_MQTT_HOST) opciones.host = process.env.AGRO_MQTT_HOST;
  if (process.env.AGRO_MQTT_PORT) opciones.port = process.env.AGRO_MQTT_PORT;
  if (process.env.AGRO_MQTT_TLS === 'false') opciones.tls = false;
  const nuevos = construir(opciones);

  const H = { 'Node-RED-API-Version': 'v2', 'Content-Type': 'application/json' };
  if (!process.env.NR_SIN_LOGIN) {
    const username = await preguntar('Usuario Node-RED: ');
    const password = await preguntar('Clave Node-RED: ', true);
    const t = await fetch(BASE + '/auth/token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: 'node-red-admin', grant_type: 'password', scope: '*', username, password })
    });
    if (!t.ok) throw new Error('Login falló: HTTP ' + t.status);
    H.Authorization = 'Bearer ' + (await t.json()).access_token;
  }

  const cur = await (await fetch(BASE + '/flows', { headers: H })).json();
  if (!Array.isArray(cur.flows)) throw new Error('Respuesta inesperada de Node-RED.');
  const yaExistia = cur.flows.some((n) => n.id === 'agro_broker');

  // Credenciales del bróker de esta pestaña (Node-RED las guarda cifradas)
  const usuario = process.env.AGRO_MQTT_USER ?? await preguntar(
    yaExistia ? 'Usuario MQTT para el Reto IA (Enter = conservar el actual): ' : 'Usuario MQTT para el Reto IA (ej. sebastian): ');
  let clave = process.env.AGRO_MQTT_PASS ?? '';
  if (usuario && process.env.AGRO_MQTT_PASS === undefined) clave = await preguntar('Clave MQTT de ' + usuario + ': ', true);
  if (!usuario && !yaExistia) throw new Error('Hace falta un usuario MQTT la primera vez.');
  if (usuario) nuevos.find((n) => n.id === 'agro_broker').credentials = { user: usuario, password: clave };

  const dir = path.join(process.env.HOME || '.', 'lab-backups');
  fs.mkdirSync(dir, { recursive: true });
  const bak = path.join(dir, 'flows-antes-reto-agro-' + Date.now() + '.json');
  fs.writeFileSync(bak, JSON.stringify(cur, null, 2));
  console.log('Respaldo:', bak);

  const otros = cur.flows.filter((n) => !String(n.id).startsWith('agro_'));
  const quitados = cur.flows.length - otros.length;
  const r = await fetch(BASE + '/flows', {
    method: 'POST',
    // "flows": reinicia solo la pestaña del reto; el resto de Node-RED sigue igual
    headers: Object.assign({ 'Node-RED-Deployment-Type': 'flows' }, H),
    body: JSON.stringify({ rev: cur.rev, flows: otros.concat(nuevos) })
  });
  if (!r.ok) throw new Error('Deploy falló: HTTP ' + r.status + ' ' + (await r.text()));
  console.log(`Listo: pestaña "Reto IA · Agro" ${quitados ? 'actualizada' : 'instalada'} (${nuevos.length} nodos).`);
  console.log('  Dashboard: /ui/ → pestaña "Riego IA"   ·   Web: /agro/   ·   Prompt: /agro/prompt');
}

function exportar(archivo) {
  fs.writeFileSync(archivo, JSON.stringify(construir(), null, 2) + '\n');
  console.log('Generado', archivo, '(Node-RED → ☰ → Import). Luego completa el usuario y la clave del bróker "Bróker MQTTS (Reto IA)".');
}

const i = process.argv.indexOf('--exportar');
(i > 0 ? Promise.resolve().then(() => exportar(process.argv[i + 1] || 'reto-agro-flujo.json')) : instalar())
  .catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
