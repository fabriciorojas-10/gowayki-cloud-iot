// Pruebas de paradero-panel.js: las rutas /api/pd/* del panel que consultan a Django.
// Se levanta un Django falso en un puerto libre; no hace falta Mosquitto ni el Paradero real.
//   npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

// Django falso: guarda cada petición y responde lo que diga la prueba en `respuestas`
function djangoFalso() {
  const pedidos = [];
  const respuestas = {};
  const servidor = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => { cuerpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method, ruta: req.url, token: req.headers['x-panel-token'], cuerpo: cuerpo ? JSON.parse(cuerpo) : null });
      const [estado, datos] = respuestas[`${req.method} ${req.url}`] || [200, {}];
      res.writeHead(estado, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(datos));
    });
  });
  return new Promise((ok) => servidor.listen(0, '127.0.0.1', () => ok({ servidor, pedidos, respuestas, url: `http://127.0.0.1:${servidor.address().port}` })));
}

// Panel con solo este módulo; `conSesion` imita al requireAuth del panel
async function panel({ djangoUrl, token = 'token-panel', conSesion = true }) {
  process.env.DJANGO_URL = djangoUrl;
  process.env.PANEL_IOT_TOKEN = token;
  delete require.cache[require.resolve('../paradero-panel')];
  const app = express();
  app.use(express.json());
  const requireAuth = (req, res, next) => (conSesion ? next() : res.status(401).json({ error: 'Sesión expirada' }));
  require('../paradero-panel')({ app, requireAuth });
  const servidor = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const pedir = async (metodo, ruta, cuerpo) => {
    const r = await fetch(base + ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo && metodo !== 'GET' ? JSON.stringify(cuerpo) : undefined });
    return { estado: r.status, datos: await r.json() };
  };
  return { servidor, pedir };
}

test('estado: junta Raspberry, paraderos y mapa de pines, con el token del panel', async (t) => {
  const dj = await djangoFalso();
  dj.respuestas['GET /api/dispositivos/?tipo=raspberry'] = [200, { results: [{ id: 1, nombre: 'Pi' }] }];
  dj.respuestas['GET /api/paraderos/?con_pantalla=true'] = [200, [{ id: 2313 }]];
  dj.respuestas['GET /api/dispositivos/mapa-pines/'] = [200, [{ pin_fisico: 11, gpio_bcm: 17 }]];
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/estado');
  assert.equal(r.estado, 200);
  assert.deepEqual(r.datos.raspberries, [{ id: 1, nombre: 'Pi' }]);
  assert.deepEqual(r.datos.paraderos, [{ id: 2313 }]);
  assert.equal(r.datos.mapa[0].gpio_bcm, 17);
  assert.ok(dj.pedidos.every((x) => x.token === 'token-panel'), 'Django siempre recibe X-Panel-Token');
});

test('automatización: solo pasa los campos permitidos a Django', async (t) => {
  const dj = await djangoFalso();
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/dispositivos/5/automatizacion', { modo: 'ahorro', brillo_ahorro: 20, tipo: 'kiosco', paradero: 99 });
  assert.equal(r.estado, 200);
  assert.equal(dj.pedidos[0].ruta, '/api/dispositivos/5/automatizacion/');
  assert.deepEqual(dj.pedidos[0].cuerpo, { modo: 'ahorro', brillo_ahorro: 20 });
});

test('los errores de validación de Django llegan con su código y su mensaje', async (t) => {
  const dj = await djangoFalso();
  dj.respuestas['POST /api/dispositivos/5/automatizacion/'] = [400, { brillo_ahorro: ['El brillo de ahorro no puede ser mayor que el de presencia.'] }];
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/dispositivos/5/automatizacion', { brillo_ahorro: 90 });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /no puede ser mayor/);
});

test('si Django no responde, el panel avisa con 503', async (t) => {
  const dj = await djangoFalso();
  const url = dj.url;
  await new Promise((ok) => dj.servidor.close(ok));  // Django apagado
  const p = await panel({ djangoUrl: url });
  t.after(() => p.servidor.close());

  const r = await p.pedir('GET', '/api/pd/estado');
  assert.equal(r.estado, 503);
  assert.match(r.datos.error, /no responde/);
});

test('sin PANEL_IOT_TOKEN no consulta a Django y explica qué falta', async (t) => {
  const dj = await djangoFalso();
  const p = await panel({ djangoUrl: dj.url, token: '' });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/estado');
  assert.equal(r.estado, 503);
  assert.match(r.datos.error, /PANEL_IOT_TOKEN/);
  assert.equal(dj.pedidos.length, 0);
});

test('sin sesión del panel no se puede tocar la Raspberry', async (t) => {
  const dj = await djangoFalso();
  const p = await panel({ djangoUrl: dj.url, conSesion: false });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  for (const [metodo, ruta] of [['GET', '/api/pd/estado'], ['POST', '/api/pd/pines/3/cambiar'], ['POST', '/api/pd/dispositivos/1/comando'],
    ['POST', '/api/pd/dispositivos/1/automatizacion'], ['DELETE', '/api/pd/pines/3']]) {
    const r = await p.pedir(metodo, ruta, { estado: 'ON' });
    assert.equal(r.estado, 401, `${metodo} ${ruta}`);
  }
  assert.equal(dj.pedidos.length, 0);
});

test('un id que no es número se rechaza sin llamar a Django', async (t) => {
  const dj = await djangoFalso();
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  for (const [metodo, ruta] of [['DELETE', '/api/pd/pines/abc'], ['POST', '/api/pd/pines/1.5/cambiar'],
    ['POST', '/api/pd/dispositivos/x/automatizacion'], ['GET', '/api/pd/paradero/-3']]) {
    const r = await p.pedir(metodo, ruta, { estado: 'ON' });
    assert.equal(r.estado, 400, `${metodo} ${ruta}`);
  }
  assert.equal(dj.pedidos.length, 0, 'no debe pedir /api/pines/NaN/ a Django');
});

test('cambiar un pin solo envía el estado', async (t) => {
  const dj = await djangoFalso();
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  await p.pedir('POST', '/api/pd/pines/7/cambiar', { estado: 'ON', modo: 'entrada' });
  assert.equal(dj.pedidos[0].ruta, '/api/pines/7/cambiar/');
  assert.deepEqual(dj.pedidos[0].cuerpo, { estado: 'ON' });
});

test('si Django corta una conexión reutilizada, una consulta (GET) se reintenta una vez', async (t) => {
  // Gunicorn cierra las conexiones inactivas a los 2 s; Node puede reutilizar una ya cerrada
  let cortadas = 0;
  const servidor = http.createServer((req, res) => {
    if (cortadas < 1) { cortadas++; req.socket.destroy(); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(req.url.includes('mapa-pines') ? [] : { results: [] }));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const p = await panel({ djangoUrl: `http://127.0.0.1:${servidor.address().port}` });
  t.after(() => { servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/estado');
  assert.equal(r.estado, 200, JSON.stringify(r.datos));
});

test('una orden (POST) cortada no se reintenta: podría ejecutarse dos veces', async (t) => {
  let llegadas = 0;
  const servidor = http.createServer((req) => { llegadas++; req.socket.destroy(); });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const p = await panel({ djangoUrl: `http://127.0.0.1:${servidor.address().port}` });
  t.after(() => { servidor.close(); p.servidor.close(); });

  const r = await p.pedir('POST', '/api/pd/pines/7/cambiar', { estado: 'ON' });
  assert.equal(r.estado, 503);
  assert.equal(llegadas, 1);
});

test('si una consulta falla por token y otra por red, se muestra el error del token', async (t) => {
  // Antes ganaba el primer error en llegar y el panel decía "no responde" aunque el problema era el token
  const servidor = http.createServer((req, res) => {
    if (req.url.includes('mapa-pines')) { req.socket.destroy(); return; }
    setTimeout(() => { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ detail: 'Token del panel inválido.' })); }, 50);
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  const p = await panel({ djangoUrl: `http://127.0.0.1:${servidor.address().port}` });
  t.after(() => { servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/estado');
  assert.equal(r.estado, 401);
  assert.match(r.datos.error, /Token del panel inválido/);
});

test('historial: pide a Django los eventos de PIR y luces, con un límite sano', async (t) => {
  const dj = await djangoFalso();
  dj.respuestas['GET /api/dispositivos/7/eventos/?limite=30'] = [200, [{ id: 1, tipo: 'presencia', gpio: 17, valor: 'movimiento' }]];
  const p = await panel({ djangoUrl: dj.url });
  t.after(() => { dj.servidor.close(); p.servidor.close(); });

  const r = await p.pedir('GET', '/api/pd/dispositivos/7/eventos?limite=30');
  assert.equal(r.estado, 200);
  assert.equal(r.datos[0].valor, 'movimiento');
  await p.pedir('GET', '/api/pd/dispositivos/7/eventos?limite=99999');
  assert.equal(dj.pedidos.at(-1).ruta, '/api/dispositivos/7/eventos/?limite=500');
  assert.equal((await p.pedir('GET', '/api/pd/dispositivos/abc/eventos')).estado, 400);
});
