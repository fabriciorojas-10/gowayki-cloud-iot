// Actualiza el dashboard GoWayki de /ui/ (node-red-dashboard) de los 5 integrantes:
// 5 LEDs con brillo, escenas (pares, impares, ambiente, secuencia, perilla, fiesta),
// gráficos de 5 minutos, alarma de gas (en el panel y en el ESP32) y señal Wi-Fi / IP del ESP32.
// Solo reemplaza 3 nodos por integrante (gw_<usuario>_panel, _estado y _guard);
// no toca los demás flujos. Guarda un respaldo antes de desplegar.
//
// Uso en el servidor:  node deploy/nodered/actualizar-dashboard-ui.js
const fs = require('fs');
const path = require('path');
const rl = require('readline');

const BASE = process.env.NR_BASE || 'http://127.0.0.1:1880/admin';
const USUARIOS = ['sebastian', 'sharon', 'nicolas', 'leonardo', 'avril'];
const PLANTILLA = fs.readFileSync(path.join(__dirname, 'dashboard-ui.html'), 'utf8');

// Junta en un solo objeto lo que publica el ESP32 y lo envía al template
const FUNC_ESTADO = `const VACIO = { pot: 0, humo: 0, esp: '—', alumno: '—', version: '—', ts: 'Sin datos', wifi: '—', rssi: null, ip: '—',
    leds: {}, brillo: {}, brilloOk: {}, escena: 'off', perilla: 'off', gasAuto: { on: false, umbral: null }, gasAlarma: 'OFF' };
const s = Object.assign({}, VACIO, context.get('s') || {});
s.leds = Object.assign({ 1: 'OFF', 2: 'OFF', 3: 'OFF', 4: 'OFF', 5: 'OFF' }, s.leds);
s.brillo = Object.assign({}, s.brillo);
s.brilloOk = Object.assign({}, s.brilloOk);
const t = msg.topic;
const v = String(msg.payload).trim();
const led = /^casa\\/led([2345])?\\/estado$/.exec(t);
const brillo = /^casa\\/led([2345])?\\/brillo(\\/estado)?$/.exec(t);
const gas = /^on:(\\d{2,4})$/.exec(v);
if (t === 'casa/potenciometro') {
    const n = Number(v); if (!Number.isFinite(n)) return null;
    s.pot = Math.max(0, Math.min(100, Math.round(n)));
} else if (t === 'casa/humo') {
    const n = Number(v); if (!Number.isFinite(n)) return null;
    s.humo = Math.max(0, Math.min(4095, Math.round(n)));
} else if (t === 'casa/status') {
    s.esp = v.toUpperCase().slice(0, 12);
} else if (t === 'casa/alumno') {
    s.alumno = v.slice(0, 40);
} else if (t === 'casa/version') {
    s.version = v.slice(0, 20);
} else if (t === 'casa/wifi') {
    s.wifi = v.slice(0, 32);
} else if (t === 'casa/wifi/rssi') {
    const n = Number(v); if (!Number.isFinite(n)) return null;
    s.rssi = Math.round(n);
} else if (t === 'casa/ip') {
    s.ip = v.slice(0, 45);
} else if (led) {
    const st = v.toUpperCase(); if (st !== 'ON' && st !== 'OFF') return null;
    s.leds[led[1] || '1'] = st;
} else if (brillo) {
    const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 100) return null;
    s.brillo[brillo[1] || '1'] = n;
    s.brilloOk[brillo[1] || '1'] = !!brillo[2];
} else if (t === 'casa/escena/estado') {
    s.escena = v === 'fiesta' ? 'fiesta' : 'off';
} else if (t === 'casa/perilla/estado') {
    s.perilla = v === 'on' ? 'on' : 'off';
} else if (t === 'casa/gas/auto/estado') {
    s.gasAuto = gas ? { on: true, umbral: Number(gas[1]) } : { on: false, umbral: s.gasAuto.umbral };
} else if (t === 'casa/gas/alarma') {
    s.gasAlarma = v === 'ON' ? 'ON' : 'OFF';
} else {
    return null;
}
s.ts = new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' });
context.set('s', s);
node.status({ fill: 'green', shape: 'dot', text: t + ' = ' + v.slice(0, 12) });
return { topic: 'estado', payload: JSON.parse(JSON.stringify(s)) };`;

// Solo deja pasar órdenes válidas hacia el ESP32
const FUNC_GUARD = `// Solo deja pasar órdenes válidas hacia el ESP32
const t = String(msg.topic || '');
const v = String(msg.payload);
const orden = (retener) => ({ topic: t, payload: v, qos: 1, retain: retener });
if (/^casa\\/led[2345]?$/.test(t)) return v === 'ON' || v === 'OFF' ? orden(true) : null;
if (/^casa\\/led[2345]?\\/brillo$/.test(t)) return /^\\d{1,3}$/.test(v) && Number(v) <= 100 ? orden(true) : null;
if (t === 'casa/escena') return v === 'fiesta' || v === 'off' ? orden(false) : null;
if (t === 'casa/perilla') return v === 'on' || v === 'off' ? orden(false) : null;
if (t === 'casa/gas/auto') {
    const m = /^on:(\\d{2,4})$/.exec(v);
    return v === 'off' || (m && Number(m[1]) >= 50 && Number(m[1]) <= 4095) ? orden(false) : null;
}
return null;`;

function preguntar(texto, oculto) {
  return new Promise((ok) => {
    const r = rl.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) r._writeToOutput = (s) => { if (s.includes(texto)) r.output.write(s); };
    r.question(texto, (a) => { r.close(); if (oculto) console.log(); ok(a); });
  });
}

(async () => {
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
  const bak = path.join(dir, 'flows-antes-dashboard-ui-' + Date.now() + '.json');
  fs.writeFileSync(bak, JSON.stringify(cur, null, 2));
  console.log('Respaldo:', bak);

  const esperado = { panel: ['ui_template', 'format'], estado: ['function', 'func'], guard: ['function', 'func'] };
  let cambiados = 0;
  for (const u of USUARIOS) {
    const nuevo = { panel: PLANTILLA.split('__USUARIO__').join(u), estado: FUNC_ESTADO, guard: FUNC_GUARD };
    for (const [parte, [tipo, campo]] of Object.entries(esperado)) {
      const id = `gw_${u}_${parte}`;
      const n = cur.flows.find((x) => x.id === id);
      if (!n) throw new Error(`No existe el nodo ${id}. No cambio nada.`);
      if (n.type !== tipo) throw new Error(`${id} es ${n.type}, esperaba ${tipo}. No cambio nada.`);
      if (n[campo] === nuevo[parte]) continue;
      n[campo] = nuevo[parte];
      cambiados++;
    }
  }
  if (!cambiados) return console.log('Nada que cambiar: los 5 dashboards ya están al día.');

  // Despliegue "flows": reinicia solo las pestañas modificadas; sus nodos MQTT vuelven a
  // suscribirse y reciben los valores retenidos (estado del ESP32, firmware, Wi-Fi, LEDs).
  const r = await fetch(BASE + '/flows', {
    method: 'POST', headers: Object.assign({ 'Node-RED-Deployment-Type': 'flows' }, H),
    body: JSON.stringify({ rev: cur.rev, flows: cur.flows })
  });
  if (!r.ok) throw new Error('Deploy falló: HTTP ' + r.status + ' ' + (await r.text()));
  console.log(`Listo: ${cambiados} nodos actualizados en los 5 dashboards. Recarga /ui/ con Ctrl+F5.`);
})().catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
