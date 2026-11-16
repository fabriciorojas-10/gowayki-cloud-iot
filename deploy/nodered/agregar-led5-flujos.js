// Agrega el LED 5 (GPIO 18, casa/led5) a los flujos "Semana 11" de cada integrante:
//  - Reto 2: inyectores LED 5 ON/OFF y su nodo mqtt out
//  - Reto 3: estado guardado, GET /<usuario>/api/luces, /cambiar?led=5 y la página /<usuario>/luces
//  - Prueba HTTP: inyectores LED 5 ON/OFF (HTTP)
// No toca ningún otro nodo. Si ya tiene el LED 5, no hace nada (se puede correr dos veces).
//
// Uso en el servidor (Node-RED en vivo, guarda respaldo antes de desplegar):
//   node deploy/nodered/agregar-led5-flujos.js
// Uso sobre archivos del repositorio (los modifica en el lugar):
//   node deploy/nodered/agregar-led5-flujos.js --archivo semana11-nodered/flows-integrantes/flows-sebastian.json
const fs = require('fs');
const path = require('path');
const rl = require('readline');

const BASE = process.env.NR_BASE || 'http://127.0.0.1:1880/admin';
const INTEGRANTES = [
  ['sebastian', 'Sebastian'], ['sharon', 'Sharon'], ['nicolas', 'Nicolás'],
  ['leonardo', 'Leonardo'], ['avril', 'Avril']
];

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// [texto actual, texto nuevo] de cada nodo que se modifica (por nombre dentro de la pestaña)
const CAMBIOS = {
  'Guardar estado': [
    ["{ led1: 'OFF', led2: 'OFF', led3: 'OFF', led4: 'OFF', potenciometro",
      "{ led1: 'OFF', led2: 'OFF', led3: 'OFF', led4: 'OFF', led5: 'OFF', potenciometro"],
    ["    case 'casa/led4/estado': e.led4 = v; break;\n",
      "    case 'casa/led4/estado': e.led4 = v; break;\n    case 'casa/led5':\n    case 'casa/led5/estado': e.led5 = v; break;\n"],
    ['`LEDs ${e.led1}/${e.led2}/${e.led3}/${e.led4} ·', '`LEDs ${e.led1}/${e.led2}/${e.led3}/${e.led4}/${e.led5} ·']
  ],
  'Leer estado': [
    ["{ led1: 'OFF', led2: 'OFF', led3: 'OFF', led4: 'OFF', potenciometro",
      "{ led1: 'OFF', led2: 'OFF', led3: 'OFF', led4: 'OFF', led5: 'OFF', potenciometro"]
  ],
  'Validar orden': [
    ['// GET /api/luces/cambiar?led=1..4&estado=ON|OFF', '// GET /api/luces/cambiar?led=1..5&estado=ON|OFF'],
    ["'4': 'casa/led4' };", "'4': 'casa/led4', '5': 'casa/led5' };"],
    ["'Usa ?led=1|2|3|4&estado=ON|OFF'", "'Usa ?led=1|2|3|4|5&estado=ON|OFF'"]
  ],
  'Página HTML': [
    ['    <div class="card">\n      <h2>Potenciómetro</h2>',
      '    <div class="card" id="card-5">\n      <h2>LED 5</h2><div class="pin">GPIO 18 · casa/led5</div>\n' +
      '      <div class="bulb"></div>\n      <div class="estado">—</div>\n      <div class="btns">\n' +
      '        <button class="b-on" onclick="cambiar(5, \'ON\')">Encender</button>\n' +
      '        <button class="b-off" onclick="cambiar(5, \'OFF\')">Apagar</button>\n      </div>\n    </div>\n' +
      '    <div class="card">\n      <h2>Potenciómetro</h2>'],
    ['for (const n of [1, 2, 3, 4]) pintarLed', 'for (const n of [1, 2, 3, 4, 5]) pintarLed']
  ]
};
const CAMPO = { function: 'func', template: 'template' };

function pestañaDe(flows, usuario, nombre) {
  const panel = flows.find((n) => n.id === `gw_${usuario}_panel`);
  if (panel && panel.z) return panel.z;
  const tab = flows.find((n) => n.type === 'tab' && sinTildes(n.label) === sinTildes(`Semana 11 - ${nombre}`));
  return tab ? tab.id : null;
}

// Modifica "flows" en el lugar. Devuelve cuántos nodos cambió o agregó.
function agregarLed5(flows, usuario, nombre) {
  const z = pestañaDe(flows, usuario, nombre);
  if (!z) throw new Error(`No encontré la pestaña "Semana 11 - ${nombre}".`);
  const enTab = flows.filter((n) => n.z === z);
  const porNombre = (tipo, nom) => enTab.find((n) => n.type === tipo && n.name === nom);
  let cambios = 0;

  // 1) Funciones y página
  for (const [nom, pares] of Object.entries(CAMBIOS)) {
    const n = enTab.find((x) => x.name === nom && CAMPO[x.type]);
    if (!n) throw new Error(`${nombre}: falta el nodo "${nom}".`);
    const campo = CAMPO[n.type];
    if (/led5|led=1\.\.5|card-5|'5': 'casa\/led5'/.test(n[campo])) continue; // ya tiene el LED 5
    for (const [viejo, nuevo] of pares) {
      if (!n[campo].includes(viejo)) throw new Error(`${nombre} / ${nom}: no encontré "${viejo.slice(0, 45)}".`);
      n[campo] = n[campo].split(viejo).join(nuevo);
    }
    cambios++;
  }

  // 2) Reto 2: inyectores y mqtt out del LED 5, a la derecha del LED 4
  const out4 = enTab.find((n) => n.type === 'mqtt out' && n.topic === 'casa/led4');
  const on4 = porNombre('inject', 'LED 4 ON');
  const off4 = porNombre('inject', 'LED 4 OFF');
  if (!out4 || !on4 || !off4) throw new Error(`${nombre}: faltan los nodos del LED 4 (Reto 2).`);
  if (!enTab.some((n) => n.type === 'mqtt out' && n.topic === 'casa/led5')) {
    const dx = 620;
    const idOut = `${usuario}_out_led5`;
    flows.push(
      { ...on4, id: `${usuario}_inj_led_5_on`, name: 'LED 5 ON', x: on4.x + dx, wires: [[idOut]] },
      { ...off4, id: `${usuario}_inj_led_5_off`, name: 'LED 5 OFF', x: off4.x + dx, wires: [[idOut]] },
      { ...out4, id: idOut, name: 'casa/led5 (GPIO 18)', topic: 'casa/led5', x: out4.x + dx, wires: [] }
    );
    cambios += 3;
  }

  // 3) Prueba HTTP: LED 5 ON/OFF debajo de los del LED 4
  const h4on = porNombre('inject', 'LED 4 ON (HTTP)');
  const h4off = porNombre('inject', 'LED 4 OFF (HTTP)');
  if (h4on && h4off && !porNombre('inject', 'LED 5 ON (HTTP)')) {
    const conUrl = (base, estado) => base.props.map((p) => (p.p === 'url'
      ? { ...p, v: String(p.v).replace(/led=4/, 'led=5').replace(/estado=(ON|OFF)/, `estado=${estado}`) }
      : p));
    const paso = Math.abs(h4off.y - h4on.y) || 40;
    const yBase = Math.max(h4on.y, h4off.y);
    flows.push(
      { ...h4on, id: `${usuario}_inj_h5on`, name: 'LED 5 ON (HTTP)', y: yBase + paso, props: conUrl(h4on, 'ON') },
      { ...h4off, id: `${usuario}_inj_h5off`, name: 'LED 5 OFF (HTTP)', y: yBase + paso * 2, props: conUrl(h4off, 'OFF') }
    );
    cambios += 2;
  }

  // Ningún id nuevo puede chocar con uno existente
  const ids = flows.map((n) => n.id);
  if (new Set(ids).size !== ids.length) throw new Error(`${nombre}: hay ids repetidos; no aplico cambios.`);
  return cambios;
}

function preguntar(texto, oculto) {
  return new Promise((ok) => {
    const r = rl.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) r._writeToOutput = (s) => { if (s.includes(texto)) r.output.write(s); };
    r.question(texto, (a) => { r.close(); if (oculto) console.log(); ok(a); });
  });
}

async function enVivo() {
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
  const dir = path.join(process.env.HOME || '.', 'lab-backups');
  fs.mkdirSync(dir, { recursive: true });
  const bak = path.join(dir, 'flows-antes-led5-flujos-' + Date.now() + '.json');
  fs.writeFileSync(bak, JSON.stringify(cur, null, 2));
  console.log('Respaldo:', bak);

  let total = 0;
  for (const [u, nombre] of INTEGRANTES) {
    const c = agregarLed5(cur.flows, u, nombre);
    console.log(`${nombre}: ${c ? c + ' nodos agregados o actualizados' : 'ya tenía el LED 5'}`);
    total += c;
  }
  if (!total) return console.log('Nada que cambiar.');
  // Despliegue "flows": reinicia solo las pestañas modificadas; sus nodos MQTT vuelven a
  // suscribirse y reciben los valores retenidos (estado del ESP32, firmware, Wi-Fi, LEDs).
  const r = await fetch(BASE + '/flows', {
    method: 'POST', headers: Object.assign({ 'Node-RED-Deployment-Type': 'flows' }, H),
    body: JSON.stringify({ rev: cur.rev, flows: cur.flows })
  });
  if (!r.ok) throw new Error('Deploy falló: HTTP ' + r.status + ' ' + (await r.text()));
  console.log(`Listo: LED 5 agregado en los flujos de los 5 integrantes (${total} nodos).`);
}

function enArchivo(archivo) {
  const flows = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  const tab = flows.find((n) => n.type === 'tab');
  const par = INTEGRANTES.find(([, nombre]) => tab && sinTildes(tab.label) === sinTildes(`Semana 11 - ${nombre}`));
  if (!par) throw new Error(`${archivo}: no es el flujo de un integrante.`);
  const c = agregarLed5(flows, par[0], par[1]);
  if (c) fs.writeFileSync(archivo, JSON.stringify(flows, null, 2) + '\n');
  console.log(`${archivo}: ${c ? c + ' nodos agregados o actualizados' : 'ya tenía el LED 5'}`);
}

const i = process.argv.indexOf('--archivo');
(i > 0 ? Promise.resolve().then(() => process.argv.slice(i + 1).forEach(enArchivo)) : enVivo())
  .catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
