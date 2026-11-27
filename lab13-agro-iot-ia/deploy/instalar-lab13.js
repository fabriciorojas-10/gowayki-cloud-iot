// Instala el flujo del Laboratorio 13 en un Node-RED con la API de administración (https://nodered.org/docs/api/admin/).
// Uso (en la VM, sin sudo, desde ~/iot-dashboard):
//   node lab13-agro-iot-ia/deploy/instalar-lab13.js [usuario]          (por defecto: sebastian)
// Variables opcionales: NR_URL (por defecto http://127.0.0.1:1880/admin)
//
// - Pide el usuario y la clave del editor, la API key de Gemini, el token del bot y el chat_id de Telegram.
//   Las claves se guardan como variables de la pestaña de tipo credencial (cifradas en flows_cred.json).
// - Reemplaza solo la pestaña "Lab 13" (si ya existía) y no toca las demás pestañas.
// - Reutiliza el bróker MQTTS del integrante (broker_<usuario>) si ya existe, con su usuario y clave.
// - Se puede repetir: deja una sola copia del flujo. Si dejas una clave en blanco, conserva la anterior.
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const U = process.argv[2] || 'sebastian';
const NR_URL = (process.env.NR_URL || 'http://127.0.0.1:1880/admin').replace(/\/$/, '');
const FLUJO = path.join(__dirname, '..', 'flows', `flows-lab13-${U}.json`);
const TAB = `tab_lab13_${U}`;
const BROKER = `broker_${U}`;

if (!fs.existsSync(FLUJO)) {
  console.error(`No existe ${FLUJO}. Genéralo con: python3 lab13-agro-iot-ia/generar-flujo.py ${U} <Nombre>`);
  process.exit(1);
}

// Una sola interfaz de lectura (sirve con teclado y con entrada redirigida); oculta lo que se escribe en las claves
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let mudo = false;
rl._writeToOutput = (s) => { if (!mudo) process.stdout.write(s); };
const lineas = [];
let esperando = null;
rl.on('line', (l) => { if (esperando) { const r = esperando; esperando = null; r(l); } else lineas.push(l); });
rl.on('close', () => { if (esperando) esperando(''); });
function preguntar(texto, oculto = false) {
  process.stdout.write(texto);
  mudo = oculto;
  return new Promise((resolve) => {
    const fin = (r) => { mudo = false; if (oculto) process.stdout.write('\n'); resolve(String(r).trim()); };
    if (lineas.length) fin(lineas.shift()); else esperando = fin;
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

(async () => {
  console.log(`== Laboratorio 13 → Node-RED ${NR_URL} (usuario ${U})`);
  const ajustes = await api('GET', '/auth/login');
  if (ajustes && ajustes.type) {
    const usuario = await preguntar('Usuario del editor de Node-RED: ');
    const clave = await preguntar('Clave del editor: ', true);
    const r = await api('POST', '/auth/token', { client_id: 'node-red-admin', grant_type: 'password', scope: '*', username: usuario, password: clave })
      .catch(() => null);
    if (!r || !r.access_token) { console.error('Usuario o clave del editor incorrectos.'); process.exit(1); }
    token = r.access_token;
    console.log('  ✔ Sesión en Node-RED');
  }

  const tipos = JSON.stringify(await api('GET', '/nodes', undefined, { Accept: 'application/json' }));
  if (!tipos.includes('"ui_gauge"')) {
    console.error('Este Node-RED no tiene node-red-dashboard. Instálalo: cd ~/.node-red && npm i node-red-dashboard, y reinícialo.');
    process.exit(1);
  }

  console.log('\nClaves (Enter = dejar la guardada o usar la de PM2: GEMINI_API_KEY, TELEGRAM_BOT_TOKEN):');
  const gemini = await preguntar('  API key de Gemini (aistudio.google.com/apikey): ', true);
  const tgToken = await preguntar('  Token del bot de Telegram (de @BotFather): ', true);
  const tgChat = await preguntar('  chat_id de Telegram (vacío = el primer chat que escriba /start): ');

  const nuevos = JSON.parse(fs.readFileSync(FLUJO, 'utf8'));
  const { flows: actuales } = await api('GET', '/flows');
  const tabAnterior = actuales.find((n) => n.id === TAB);
  const brokerExiste = actuales.some((n) => n.id === BROKER);
  const hayUiBase = actuales.some((n) => n.type === 'ui_base');

  // Variables de la pestaña: las nuevas claves, o las que ya había (Node-RED devuelve "__PWRD__" para las credenciales)
  const tab = nuevos.find((n) => n.id === TAB);
  const valores = { GEMINI_API_KEY: gemini, TELEGRAM_TOKEN: tgToken, TELEGRAM_CHAT_ID: tgChat };
  const TIPOS = { GEMINI_API_KEY: 'cred', TELEGRAM_TOKEN: 'cred', TELEGRAM_CHAT_ID: 'str' };
  for (const [name, type] of Object.entries(TIPOS)) {
    const antes = tabAnterior && (tabAnterior.env || []).find((x) => x.name === name && x.value);
    const value = valores[name] || (antes && antes.value);
    if (value) tab.env.push({ name, value, type });  // vacío = usa la variable de PM2 (si existe)
  }

  const idsNuevos = new Set(nuevos.map((n) => n.id));
  const quedan = actuales.filter((n) => n.id !== TAB && n.z !== TAB && !idsNuevos.has(n.id) || n.id === BROKER);
  const agregar = nuevos.filter((n) => !(n.id === BROKER && brokerExiste));
  if (!hayUiBase) agregar.push({ id: 'ui_base_lab13', type: 'ui_base', theme: { name: 'theme-light' }, site: { name: 'Node-RED Dashboard', dateFormat: 'DD/MM/YYYY' } });

  await api('POST', '/flows', { flows: [...quedan, ...agregar] }, { 'Node-RED-Deployment-Type': 'full' });
  console.log(`  ✔ Flujo desplegado (${agregar.length} nodos, pestaña "${tab.label}")`);
  if (!brokerExiste) console.log(`  ! El bróker ${BROKER} es nuevo: abre un nodo MQTT → lápiz del bróker → Security → tu usuario y clave MQTT → Deploy.`);

  const base = NR_URL.replace(/\/admin$/, '');
  console.log('\nListo. Prueba:');
  console.log(`  Dashboard   ${base}/ui/   (pestaña "Lab 13 Agro-IoT")`);
  console.log(`  Prompt      ${base}/prompt`);
  console.log(`  Página web  ${base}/agro`);
  console.log('  Telegram    escribe /start a tu bot y luego /abrir_servo');
  rl.close();
})().catch((e) => { console.error('✘', e.message); process.exit(1); });
