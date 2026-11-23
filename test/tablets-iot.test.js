// Pruebas de tablets-iot.js: las tablets del servicio /iot (gowayki-iot, de Jenn) dentro del panel IoT.
// Se levantan un /iot falso y un Django falso en puertos libres.
//   npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

// Servidor falso: guarda cada petición y responde lo que diga la prueba en `respuestas`
function falso() {
  const pedidos = [];
  const respuestas = {};
  const servidor = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method, ruta: req.url, admin: req.headers['x-admin-token'], cuerpo: cuerpo ? JSON.parse(cuerpo) : null });
      const [estado, datos] = respuestas[`${req.method} ${req.url}`] || [200, {}];
      res.writeHead(estado, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(datos));
    });
  });
  return new Promise((ok) => servidor.listen(0, '127.0.0.1', () => ok({ servidor, pedidos, respuestas, url: `http://127.0.0.1:${servidor.address().port}` })));
}

async function panel({ iotUrl, djangoUrl = 'http://127.0.0.1:9', token = 'token-iot', conSesion = true }) {
  process.env.IOT_URL = iotUrl;
  process.env.IOT_ADMIN_TOKEN = token;
  process.env.IOT_PUBLIC_URL = 'http://paradero.ejemplo/iot';
  process.env.DJANGO_URL = djangoUrl;
  process.env.PANEL_IOT_TOKEN = 'token-panel';
  delete require.cache[require.resolve('../tablets-iot')];
  const app = express();
  app.use(express.json());
  const requireAuth = (req, res, next) => (conSesion ? next() : res.status(401).json({ error: 'Sesión expirada' }));
  require('../tablets-iot')({ app, requireAuth });
  const servidor = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const pedir = async (metodo, ruta, cuerpo) => {
    const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo && metodo !== 'GET' ? JSON.stringify(cuerpo) : undefined });
    return { estado: r.status, datos: await r.json() };
  };
  return { servidor, pedir };
}

const TABLET = {
  id: 'k_SKGR06B86X7r-8Mm', name: 'TABLET TEC', device_type: 'kiosk', stop_id: null, django_paradero_id: null,
  online: true, paired: true, last_heartbeat_at: 1795405820, last_app_version: '1.0.0', last_page_ok: 1,
  last_battery_level: 81, last_battery_charging: true, pending_command: null,
  pair_code: '024229', token_hash: null, display_url: 'http://x/iot/paradero/k_SKGR06B86X7r-8Mm',
};
const PI_DE_IOT = { ...TABLET, id: 'p_abc', name: 'Pi de /iot', device_type: 'pi' };

test('lista solo las tablets, con los datos que muestra el panel y sin el código de vinculación', async (t) => {
  const iot = await falso();
  iot.respuestas['GET /api/admin/devices'] = [200, [TABLET, PI_DE_IOT]];
  const p = await panel({ iotUrl: iot.url });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/tablets');
  assert.equal(r.estado, 200);
  assert.equal(r.datos.tablets.length, 1, 'la Raspberry de /iot no es una tablet');
  const tab = r.datos.tablets[0];
  assert.equal(tab.id, 'k_SKGR06B86X7r-8Mm');
  assert.equal(tab.nombre, 'TABLET TEC');
  assert.equal(tab.en_linea, true);
  assert.equal(tab.bateria, 81);
  assert.equal(tab.cargando, true);
  assert.equal(tab.version_app, '1.0.0');
  assert.equal(tab.ultimo_latido, new Date(1795405820 * 1000).toISOString());
  assert.equal(tab.paradero_id, null);
  assert.ok(!JSON.stringify(r.datos).includes('024229'), 'el código de vinculación no sale del servidor');
  assert.equal(r.datos.admin_url, 'http://paradero.ejemplo/iot/admin');
  assert.equal(iot.pedidos[0].admin, 'token-iot', '/iot recibe X-Admin-Token');
});

test('recargar manda la orden reload a /iot', async (t) => {
  const iot = await falso();
  const p = await panel({ iotUrl: iot.url });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/tablets/k_SKGR06B86X7r-8Mm/recargar', { command: 'reboot' });
  assert.equal(r.estado, 200);
  assert.equal(iot.pedidos[0].ruta, '/api/admin/devices/k_SKGR06B86X7r-8Mm/command');
  assert.deepEqual(iot.pedidos[0].cuerpo, { command: 'reload' }, 'solo reload, nunca lo que mande el navegador');
});

test('asignar paradero: toma su parada GTFS de Django y la guarda en la tablet', async (t) => {
  const iot = await falso();
  const dj = await falso();
  dj.respuestas['GET /api/paraderos/?con_pantalla=true'] = [200, [{ id: 2313, nombre: 'Av. Goyeneche y Av. La Salle', gtfs_id: '1264336700' }]];
  const p = await panel({ iotUrl: iot.url, djangoUrl: dj.url });
  t.after(() => { iot.servidor.close(); dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/tablets/k_SKGR06B86X7r-8Mm/paradero', { paradero_id: 2313 });
  assert.equal(r.estado, 200);
  const patch = iot.pedidos.find((x) => x.metodo === 'PATCH');
  assert.equal(patch.ruta, '/api/admin/devices/k_SKGR06B86X7r-8Mm');
  assert.deepEqual(patch.cuerpo, { django_paradero_id: 2313, stop_id: '1264336700' });
});

test('un paradero que no existe en Django no se asigna', async (t) => {
  const iot = await falso();
  const dj = await falso();
  dj.respuestas['GET /api/paraderos/?con_pantalla=true'] = [200, [{ id: 2313, gtfs_id: '1264336700' }]];
  const p = await panel({ iotUrl: iot.url, djangoUrl: dj.url });
  t.after(() => { iot.servidor.close(); dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/tablets/k_SKGR06B86X7r-8Mm/paradero', { paradero_id: 999 });
  assert.equal(r.estado, 400);
  assert.equal(iot.pedidos.length, 0);
});

test('un id de tablet raro se rechaza sin llamar a /iot', async (t) => {
  const iot = await falso();
  const p = await panel({ iotUrl: iot.url });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  for (const id of ['..%2F..%2Fsettings', 'a b', 'x'.repeat(80)]) {
    const r = await p.pedir('POST', `/api/pd/tablets/${id}/recargar`);
    assert.equal(r.estado, 400, id);
  }
  assert.equal(iot.pedidos.length, 0);
});

test('sin IOT_ADMIN_TOKEN explica qué falta y no llama a /iot', async (t) => {
  const iot = await falso();
  const p = await panel({ iotUrl: iot.url, token: '' });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/tablets');
  assert.equal(r.estado, 503);
  assert.match(r.datos.error, /IOT_ADMIN_TOKEN/);
  assert.equal(iot.pedidos.length, 0);
});

test('si /iot rechaza el token, lo dice (no "no responde")', async (t) => {
  const iot = await falso();
  iot.respuestas['GET /api/admin/devices'] = [401, { detail: 'Unauthorized' }];
  const p = await panel({ iotUrl: iot.url });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/tablets');
  assert.equal(r.estado, 502);
  assert.match(r.datos.error, /IOT_ADMIN_TOKEN/);
});

test('sin sesión del panel no se tocan las tablets', async (t) => {
  const iot = await falso();
  const p = await panel({ iotUrl: iot.url, conSesion: false });
  t.after(() => { iot.servidor.close(); p.servidor.close(); });

  for (const [m, ruta] of [['GET', '/api/pd/tablets'], ['POST', '/api/pd/tablets/k_1/recargar'], ['POST', '/api/pd/tablets/k_1/paradero']]) {
    assert.equal((await p.pedir(m, ruta, { paradero_id: 1 })).estado, 401, ruta);
  }
  assert.equal(iot.pedidos.length, 0);
});
