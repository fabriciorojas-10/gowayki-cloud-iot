// Pruebas del flujo de Node-RED del Laboratorio 13 (lab13-agro-iot-ia/flows/flows-lab13-sebastian.json).
// Ejecuta el código de cada nodo function como lo hace Node-RED (msg, flow, env, node), sin Node-RED,
// sin ESP32, sin Gemini y sin Telegram.   npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const FLUJO = require(path.join(__dirname, '..', 'lab13-agro-iot-ia', 'flows', 'flows-lab13-sebastian.json'));
const porNombre = (nombre) => {
  const n = FLUJO.find((x) => x.type === 'function' && x.name === nombre);
  assert.ok(n, `no existe el nodo function "${nombre}"`);
  return n;
};

// Ejecuta un nodo function con un contexto de flujo compartido (Map) y variables de entorno
function ejecutar(nombre, msg, { flow = new Map(), env = {} } = {}) {
  const n = porNombre(nombre);
  const estados = [];
  const node = { status: (s) => estados.push(s), warn: () => {}, error: () => {} };
  const ctx = { get: (k) => flow.get(k), set: (k, v) => flow.set(k, v) };
  const envApi = { get: (k) => env[k] };
  // eslint-disable-next-line no-new-func
  const f = new Function('msg', 'flow', 'env', 'node', 'context', n.func);
  const salida = f(msg, ctx, envApi, node, ctx);
  return { salida, estados, flow };
}

test('el flujo es JSON válido, todos los cables apuntan a nodos existentes y no trae claves', () => {
  const ids = new Set(FLUJO.map((n) => n.id));
  for (const n of FLUJO) for (const w of n.wires || []) for (const t of w) assert.ok(ids.has(t), `${n.id} -> ${t}`);
  const tab = FLUJO.find((n) => n.type === 'tab');
  for (const e of tab.env) if (e.type === 'cred') assert.equal(e.value, '', `${e.name} no debe venir con valor`);
  assert.ok(!JSON.stringify(FLUJO).match(/AIza[0-9A-Za-z_-]{20,}|\d{8,10}:[A-Za-z0-9_-]{30,}/), 'hay algo con forma de clave');
});

test('existen los endpoints que pide la consigna', () => {
  const rutas = FLUJO.filter((n) => n.type === 'http in').map((n) => `${n.method.toUpperCase()} ${n.url}`);
  for (const r of ['GET /prompt', 'GET /agro', 'GET /api/agro/estado', 'POST /api/agro/recomendacion', 'POST /api/agro/servo'])
    assert.ok(rutas.includes(r), `falta ${r}`);
});

test('Validar lectura: acepta el JSON del ESP32 y lo reparte a gauges, texto y Gemini', () => {
  const { salida, flow } = ejecutar('Validar lectura', { payload: { temp: 28, hum_amb: 65, hum_suelo: 30, cultivo: 'Tomate' } });
  assert.equal(salida.length, 5);
  assert.deepEqual(salida.slice(0, 3).map((m) => m.payload), [28, 65, 30]);
  assert.equal(flow.get('lectura').cultivo, 'Tomate');
  assert.equal(salida[4].lectura.hum_suelo, 30);
});

test('Validar lectura: también entiende la línea "JSON:{...}" del camino Serie', () => {
  const { salida } = ejecutar('Validar lectura', { payload: 'JSON:{"temp":19.5,"hum_amb":88,"hum_suelo":74,"cultivo":"Palta"}' });
  assert.equal(salida[0].payload, 19.5);
});

test('Validar lectura: descarta valores fuera de rango o sin cultivo', () => {
  assert.equal(ejecutar('Validar lectura', { payload: { temp: 99, hum_amb: 65, hum_suelo: 30, cultivo: 'Tomate' } }).salida, null);
  assert.equal(ejecutar('Validar lectura', { payload: { temp: 20, hum_amb: 65, hum_suelo: 130, cultivo: 'Tomate' } }).salida, null);
  assert.equal(ejecutar('Validar lectura', { payload: { temp: 20, hum_amb: 65, hum_suelo: 30, cultivo: '' } }).salida, null);
  assert.equal(ejecutar('Validar lectura', { payload: 'hola' }).salida, null);
});

test('Construir petición Gemini: POST a generateContent con el prompt y la clave en cabecera', () => {
  const flow = new Map([['lectura', { temp: 31, hum_amb: 58, hum_suelo: 22, cultivo: 'Tomate', hora: 'x' }]]);
  const { salida } = ejecutar('Construir petición Gemini', {}, { flow, env: { GEMINI_API_KEY: 'k-prueba' } });
  const [pet, err] = salida;
  assert.equal(err, null);
  assert.equal(pet.method, 'POST');
  assert.equal(pet.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(pet.headers['x-goog-api-key'], 'k-prueba');
  const texto = pet.payload.contents[0].parts[0].text;
  assert.match(texto, /Cultivo: Tomate/);
  assert.match(texto, /Humedad de suelo: 22 %/);
  assert.equal(flow.get('prompt').texto, texto, '/prompt muestra exactamente lo que se envía');
});

test('Construir petición Gemini: sin clave guarda el prompt pero responde 503 a la web', () => {
  const flow = new Map([['lectura', { temp: 31, hum_amb: 58, hum_suelo: 22, cultivo: 'Tomate' }]]);
  const { salida } = ejecutar('Construir petición Gemini', { res: {} }, { flow });
  assert.equal(salida[0], null);
  assert.equal(salida[1].statusCode, 503);
  assert.ok(flow.get('prompt'));
});

test('Construir petición Gemini: sin lecturas responde 409', () => {
  const { salida } = ejecutar('Construir petición Gemini', { res: {} }, { env: { GEMINI_API_KEY: 'k' } });
  assert.equal(salida[1].statusCode, 409);
});

test('Extraer recomendación: reparte el texto al dashboard, Telegram, ESP32 y la web', () => {
  const r = { candidates: [{ content: { parts: [{ text: 'Diagnóstico: **estrés hídrico**.\nRiego (servomotor): ACTIVAR' }] } }] };
  const lectura = { temp: 31, hum_amb: 58, hum_suelo: 22, cultivo: 'Tomate' };
  const { salida, flow } = ejecutar('Extraer recomendación', { statusCode: 200, payload: r, lectura, res: {}, headers: { 'content-encoding': 'gzip' } });
  const [ui, tg, esp, web] = salida;
  assert.match(ui.payload, /estrés hídrico/);
  assert.ok(!ui.payload.includes('**'), 'quita el markdown');
  assert.match(tg.telegram.text, /Tomate/);
  assert.ok(!esp.payload.includes('\n'), 'al ESP32 va en una sola línea');
  assert.equal(web.statusCode, 200);
  assert.deepEqual(web.headers, {}, 'no reenvía las cabeceras de Google al navegador');
  assert.ok(flow.get('recomendacion').texto);
});

test('Extraer recomendación: un error de la API llega a la web como 502 y no a Telegram', () => {
  const { salida } = ejecutar('Extraer recomendación', { statusCode: 400, payload: { error: { message: 'API key not valid' } }, res: {} });
  assert.equal(salida[1], null);
  assert.equal(salida[3].statusCode, 502);
  assert.match(salida[3].payload.error, /API key/);
});

test('Telegram: /abrir_servo y /cerrar_servo publican la orden al servo del ESP32', () => {
  const flow = new Map();
  const updates = { ok: true, result: [
    { update_id: 10, message: { chat: { id: 555 }, from: { first_name: 'Seba' }, text: '/abrir_servo' } },
    { update_id: 11, message: { chat: { id: 555 }, from: { first_name: 'Seba' }, text: '/cerrar_servo@AgroBot' } },
  ] };
  const { salida } = ejecutar('Interpretar comandos', { payload: updates }, { flow });
  const [mqtt, chat, ia] = salida;
  assert.deepEqual(mqtt.map((m) => [m.topic, m.payload]), [['agro/sebastian/servo', 'ABRIR'], ['agro/sebastian/servo', 'CERRAR']]);
  assert.equal(chat.length, 2);
  assert.equal(ia.length, 0);
  assert.equal(flow.get('tgOffset'), 12, 'no vuelve a leer los mismos mensajes');
  assert.equal(flow.get('tgChat'), '555', 'recuerda el chat para enviar la recomendación');
});

test('Telegram: con TELEGRAM_CHAT_ID solo obedece a ese chat', () => {
  const updates = { ok: true, result: [{ update_id: 1, message: { chat: { id: 999 }, text: '/abrir_servo' } }] };
  const { salida } = ejecutar('Interpretar comandos', { payload: updates }, { env: { TELEGRAM_CHAT_ID: '555' } });
  assert.equal(salida[0].length, 0);
  assert.match(salida[1][0].telegram.text, /autorizado/);
});

test('Telegram: /recomendacion pide a Gemini y sendMessage arma el POST al chat', () => {
  const flow = new Map();
  const { salida } = ejecutar('Interpretar comandos', { payload: { ok: true, result: [{ update_id: 3, message: { chat: { id: 7 }, text: '/recomendacion' } }] } }, { flow });
  assert.equal(salida[2].length, 1);
  const env = { TELEGRAM_TOKEN: '123:abc' };
  const { salida: envio } = ejecutar('sendMessage', { telegram: { text: 'hola' } }, { flow, env });
  assert.equal(envio.url, 'https://api.telegram.org/bot123:abc/sendMessage');
  assert.deepEqual(envio.payload, { chat_id: '7', text: 'hola', disable_web_page_preview: true });
});

test('Web: POST /api/agro/servo valida la acción y publica la orden', () => {
  const ok = ejecutar('Orden desde la web', { req: { path: '/api/agro/servo' }, payload: { accion: 'abrir' } }).salida;
  assert.deepEqual([ok[0].topic, ok[0].payload, ok[1].statusCode], ['agro/sebastian/servo', 'ABRIR', 202]);
  const mal = ejecutar('Orden desde la web', { req: { path: '/api/agro/servo' }, payload: { accion: 'volar' } }).salida;
  assert.equal(mal[0], null);
  assert.equal(mal[1].statusCode, 400);
  const led = ejecutar('Orden desde la web', { req: { path: '/api/agro/ventilacion' }, payload: { accion: 'on' } }).salida;
  assert.deepEqual([led[0].topic, led[0].payload], ['agro/sebastian/led', 'ON']);
});
