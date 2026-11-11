// Arma la pestaña "Reto IA · Agro" de Node-RED (Retos 1, 2, 3 y Bonus).
// Todos los nodos llevan el prefijo agro_ y viven en su propia pestaña: no tocan
// el panel IoT ni las pestañas de los integrantes. Tópicos MQTT propios: agro/...
//
// Claves (nunca en el repositorio): variables de entorno de Node-RED
//   GEMINI_API_KEY      API key de Google AI Studio
//   TELEGRAM_BOT_TOKEN  token del bot (@BotFather)          — Reto 2
//   TELEGRAM_CHAT_ID    chat autorizado (opcional: /start lo registra)
const fs = require('fs');
const path = require('path');

const leer = (archivo) => fs.readFileSync(path.join(__dirname, archivo), 'utf8');
const conEstilo = (html) => html.replace('/*ESTILO*/', leer('estilo-web.css'));

const Z = 'agro_tab';

// ---------------------------------------------------------------- funciones
const FN = {};

FN.validar = `// RETO 1 · Recibe el JSON del ESP32 (gowayki/agro/datos) y valida los 4 campos
let d = msg.payload;
if (typeof d === 'string') {
    try { d = JSON.parse(d); } catch (e) { node.warn('JSON inválido: ' + d); return null; }
}
if (!d || typeof d !== 'object') return null;
const datos = {
    temperatura: Number(d.temperatura),
    humedad_ambiental: Number(d.humedad_ambiental),
    humedad_suelo: Number(d.humedad_suelo),
    cultivo: String(d.cultivo || '').trim().slice(0, 40),
    dispositivo: String(d.dispositivo || 'esp32').slice(0, 30),
    recibido: new Date().toISOString()
};
const enRango = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
if (!enRango(datos.temperatura, -40, 80) || !enRango(datos.humedad_ambiental, 0, 100)
    || !enRango(datos.humedad_suelo, 0, 100) || !datos.cultivo) {
    node.status({ fill: 'red', shape: 'ring', text: 'datos fuera de rango' });
    node.warn({ error: 'Datos inválidos', recibido: d });
    return null;
}
flow.set('datos', datos);
const h = flow.get('historial') || [];
h.push({ t: Date.now(), temperatura: datos.temperatura, humedad_ambiental: datos.humedad_ambiental, humedad_suelo: datos.humedad_suelo });
while (h.length > 60) h.shift();
flow.set('historial', h);
node.status({ fill: 'green', shape: 'dot', text: datos.cultivo + ' · ' + datos.temperatura + '°C · suelo ' + datos.humedad_suelo + '%' });
// Salida 1: al prompt de Gemini · Salida 2: al estado del dashboard
return [{ payload: datos }, { topic: 'datos', payload: datos }];`;

FN.prompt = `// RETO 1 · Estructura el prompt agronómico y el HTTP POST hacia Gemini
const d = msg.payload;
const prompt = [
    'Eres un ingeniero agrónomo experto en riego y manejo de cultivos andinos y costeros del Perú.',
    'Analiza estas lecturas actuales de un nodo IoT (ESP32) en un cultivo de ' + d.cultivo + ':',
    '- Temperatura del aire: ' + d.temperatura + ' °C',
    '- Humedad ambiental: ' + d.humedad_ambiental + ' %',
    '- Humedad del suelo: ' + d.humedad_suelo + ' %',
    '',
    'Tareas:',
    '1. Diagnostica en 2 o 3 frases el estado hídrico y térmico del cultivo.',
    '2. Da de 2 a 4 recomendaciones prácticas y concretas para el agricultor.',
    '3. Decide si se debe ACTIVAR EL RIEGO ahora (servomotor de la válvula) y si conviene ENCENDER LA VENTILACIÓN.',
    '   Usa los rangos óptimos de humedad de suelo y temperatura propios de ' + d.cultivo + '.',
    '4. Clasifica el riesgo para el cultivo como bajo, medio o alto.',
    '',
    'Responde solo con un objeto JSON, en español, con esta forma exacta:',
    '{"diagnostico": "...", "recomendaciones": ["...", "..."], "riesgo": "bajo|medio|alto",',
    ' "activar_servo": true|false, "activar_ventilacion": true|false, "razon": "una frase que justifique la decisión de riego"}'
].join('\\n');

const cuerpo = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
        temperature: 0.4,
        responseMimeType: 'application/json',
        responseSchema: {
            type: 'OBJECT',
            properties: {
                diagnostico: { type: 'STRING' },
                recomendaciones: { type: 'ARRAY', items: { type: 'STRING' } },
                riesgo: { type: 'STRING', enum: ['bajo', 'medio', 'alto'] },
                activar_servo: { type: 'BOOLEAN' },
                activar_ventilacion: { type: 'BOOLEAN' },
                razon: { type: 'STRING' }
            },
            required: ['diagnostico', 'recomendaciones', 'riesgo', 'activar_servo', 'activar_ventilacion', 'razon']
        }
    }
};
// gemini-3-flash-preview (gemini-2.5-flash ya no está disponible para keys nuevas). Si algún día falla,
// "Interpretar respuesta IA" reintenta una vez con el respaldo (GEMINI_MODELO_RESPALDO, por defecto gemini-flash-lite-latest).
const base = env.get('GEMINI_URL') || 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent';
flow.set('prompt', { texto: prompt, datos: d, cuerpo, url: base + '?key=TU_API_KEY', modelo: null, generado: new Date().toISOString() });

const key = env.get('GEMINI_API_KEY');
if (!key) {
    node.status({ fill: 'red', shape: 'ring', text: 'falta GEMINI_API_KEY' });
    msg.error_ia = 'Falta la variable GEMINI_API_KEY en el servidor de Node-RED.';
    return [null, msg];   // salida 2: directo a "Interpretar respuesta IA" con el error
}
node.status({ fill: 'blue', shape: 'dot', text: 'consultando Gemini…' });
msg.method = 'POST';
msg.url = base + '?key=' + encodeURIComponent(key);
msg.headers = { 'Content-Type': 'application/json' };
msg.payload = cuerpo;
const modeloBase = (String(base).split('/models/')[1] || '').split(':')[0] || 'gemini';
msg.gemini = { cuerpo, base, modelo: modeloBase, reintento: false };
return [msg, null];`;

FN.respuesta = `// Extrae el JSON de la respuesta de Gemini y lo reparte (dashboard, bonus, Telegram, web)
// Respaldo: si el modelo de la consigna ya no está disponible para la key (404/400/403), reintenta con otro modelo
const g = msg.gemini;
if (g && !g.reintento && [403, 404, 429, 500, 503].includes(Number(msg.statusCode)) && env.get('GEMINI_API_KEY')) {
    const alt = env.get('GEMINI_MODELO_RESPALDO') || 'gemini-flash-lite-latest';
    const motivo = msg.payload && msg.payload.error ? String(msg.payload.error.message).slice(0, 120) : 'HTTP ' + msg.statusCode;
    node.status({ fill: 'yellow', shape: 'ring', text: g.modelo + ' no disponible → ' + alt });
    node.warn(g.modelo + ' rechazado (' + motivo + '). Reintentando con ' + alt);
    const baseAlt = String(g.base || '').replace('/models/' + g.modelo + ':', '/models/' + alt + ':');
    msg.gemini = { cuerpo: g.cuerpo, base: baseAlt, modelo: alt, reintento: true, original: g.modelo, motivo };
    msg.method = 'POST';
    msg.url = baseAlt + '?key=' + encodeURIComponent(env.get('GEMINI_API_KEY'));
    msg.headers = { 'Content-Type': 'application/json' };
    msg.payload = g.cuerpo;
    delete msg.statusCode;
    return [null, null, null, null, msg];
}
let ia;
if (msg.error_ia) {
    ia = { ok: false, error: msg.error_ia };
} else if (msg.statusCode && msg.statusCode !== 200) {
    const detalle = msg.payload && msg.payload.error ? ': ' + msg.payload.error.message : '';
    ia = { ok: false, error: 'Gemini respondió HTTP ' + msg.statusCode + detalle };
} else {
    try {
        const cand = ((msg.payload || {}).candidates || [])[0] || {};
        const texto = ((cand.content || {}).parts || []).map((p) => p.text || '').join('').trim();
        const j = JSON.parse(texto.replace(/^\`\`\`(?:json)?\\s*/i, '').replace(/\`\`\`\\s*$/, ''));
        ia = {
            ok: true,
            diagnostico: String(j.diagnostico || ''),
            recomendaciones: Array.isArray(j.recomendaciones) ? j.recomendaciones.map(String).slice(0, 6) : [],
            riesgo: ['bajo', 'medio', 'alto'].includes(j.riesgo) ? j.riesgo : 'medio',
            activar_servo: j.activar_servo === true,
            activar_ventilacion: j.activar_ventilacion === true,
            razon: String(j.razon || '')
        };
    } catch (e) {
        ia = { ok: false, error: 'No se pudo leer la respuesta de Gemini (' + e.message + ')' };
    }
}
ia.datos = (flow.get('prompt') || {}).datos || null;
ia.generado = new Date().toISOString();
ia.modelo = g ? g.modelo : null;
ia.respaldo = g && g.reintento ? g.original + ' no disponible para esta key → se usó ' + g.modelo : null;
flow.set('ia', ia);
const pr = flow.get('prompt');
if (pr) { pr.modelo = ia.modelo; pr.respaldo = ia.respaldo; flow.set('prompt', pr); }
node.status(ia.ok
    ? { fill: 'green', shape: 'dot', text: 'riesgo ' + ia.riesgo + ' · riego ' + (ia.activar_servo ? 'SÍ' : 'NO') }
    : { fill: 'red', shape: 'ring', text: ia.error.slice(0, 45) });

const aDashboard = { topic: 'ia', payload: ia };
const aBonus = ia.ok ? { payload: ia } : null;
const aTelegram = ia.ok ? { payload: ia } : null;
const aWeb = msg.res
    ? { req: msg.req, res: msg.res, statusCode: ia.ok ? 200 : 502, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, payload: ia }
    : null;
return [aDashboard, aBonus, aTelegram, aWeb, null];`;

FN.bonus = `// BONUS · Bucle cerrado: la IA decide y se ejecuta sin que nadie pulse un botón
if (flow.get('auto') === false) {
    node.status({ fill: 'grey', shape: 'ring', text: 'modo manual (no aplica)' });
    return null;
}
const ia = msg.payload;
const servo = ia.activar_servo ? 'abrir' : 'cerrar';
const led = ia.activar_ventilacion ? 'ON' : 'OFF';
const evento = { t: new Date().toISOString(), origen: 'IA', servo, led, razon: ia.razon };
flow.set('ultima_auto', evento);
node.status({ fill: 'blue', shape: 'dot', text: 'IA → servo ' + servo + ' · LED ' + led });
return [[{ topic: 'gowayki/agro/servo', payload: servo }, { topic: 'gowayki/agro/led', payload: led }], { topic: 'auto', payload: evento }];`;

FN.guard = `// Solo deja pasar órdenes válidas hacia el ESP32 (retenidas: las recibe aunque se reconecte)
const t = String(msg.topic || '');
let v = String(msg.payload).trim();
if (t === 'gowayki/agro/led') {
    v = v.toUpperCase();
    if (v !== 'ON' && v !== 'OFF') return null;
} else if (t === 'gowayki/agro/servo') {
    v = v.toLowerCase();
    if (v !== 'abrir' && v !== 'cerrar' && !(/^\\d{1,3}$/.test(v) && Number(v) <= 180)) return null;
} else {
    return null;
}
node.status({ fill: 'green', shape: 'dot', text: t + ' = ' + v });
return { topic: t, payload: v, qos: 1, retain: true };`;

FN.estadoEsp = `// Confirmación del ESP32 (gowayki/agro/estado) y conexión (gowayki/agro/status)
if (msg.topic === 'gowayki/agro/status') {
    const s = String(msg.payload).trim().toUpperCase();
    flow.set('status', s);
    return { topic: 'status', payload: s };
}
let e = msg.payload;
if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) { return null; } }
if (!e || typeof e !== 'object') return null;
const estado = { led: e.led === 'ON' ? 'ON' : 'OFF', servo: e.servo === 'abierto' ? 'abierto' : 'cerrado', angulo: Number(e.angulo) || 0 };
flow.set('estado', estado);
return { topic: 'estado_esp', payload: estado };`;

FN.widgets = `// RETO 1 · Reparte la lectura del ESP32 a los widgets nativos (ui_gauge / ui_chart)
const d = msg.payload;
return [
    { payload: d.temperatura },
    { payload: d.humedad_ambiental },
    { payload: d.humedad_suelo },
    [
        { topic: 'Temperatura (°C)', payload: d.temperatura },
        { topic: 'Humedad ambiental (%)', payload: d.humedad_ambiental },
        { topic: 'Humedad de suelo (%)', payload: d.humedad_suelo }
    ],
    { payload: d.cultivo }
];`;

FN.widgetsEstado = `// Refleja en los widgets lo que confirma el ESP32 (gowayki/agro/estado)
if (msg.topic !== 'estado_esp') return null;
const e = msg.payload;
return [{ payload: e.led }, { payload: (e.servo === 'abierto' ? 'ABIERTO' : 'CERRADO') + ' · ' + e.angulo + '°' }];`;

FN.vista = `// Junta todo para el dashboard (una sola fuente de verdad: el contexto del flujo)
if (msg.topic === 'modo') flow.set('auto', msg.payload === true);
msg.topic = 'estado';
msg.payload = {
    status: flow.get('status') || null,
    datos: flow.get('datos') || null,
    ia: flow.get('ia') || null,
    estado: flow.get('estado') || {},
    historial: flow.get('historial') || [],
    auto: flow.get('auto') !== false,
    ultimaAuto: flow.get('ultima_auto') || null,
    telegram: !env.get('TELEGRAM_BOT_TOKEN') ? 'sin token' : ((env.get('TELEGRAM_CHAT_ID') || flow.get('tg_chat')) ? 'activo' : 'esperando /start')
};
return msg;`;

FN.accionDashboard = `// Botones del dashboard: órdenes al ESP32, modo autónomo o nueva consulta a la IA
if (msg.topic === 'gowayki/agro/led' || msg.topic === 'gowayki/agro/servo') return [msg, null, null];
if (msg.topic === 'modo') return [null, { topic: 'modo', payload: msg.payload === true }, null];
if (msg.topic === 'consultar') {
    const datos = flow.get('datos');
    if (!datos) return null;
    return [null, null, { payload: datos }];
}
return null;`;

FN.paginaPrompt = `// RETO 1 · Datos para la página del prompt (/agro/prompt)
const p = flow.get('prompt');
const hora = (iso) => new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', hour12: false });
msg.vista = p ? {
    hay: true,
    datos: p.datos,
    recibido: hora(p.datos.recibido),
    jsonDatos: JSON.stringify(p.datos, null, 2),
    texto: p.texto,
    url: p.url,
    modelo: p.modelo || 'gemini-3-flash-preview',
    respaldo: p.respaldo || '',
    cuerpo: JSON.stringify(p.cuerpo, null, 2),
    generado: hora(p.generado)
} : { hay: false, generado: hora(new Date().toISOString()) };
msg.headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
return msg;`;

FN.apiEstado = `// RETO 3 · GET /agro/api/estado
msg.headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
msg.payload = {
    status: flow.get('status') || null,
    datos: flow.get('datos') || null,
    ia: flow.get('ia') || null,
    estado: flow.get('estado') || null,
    auto: flow.get('auto') !== false
};
return msg;`;

FN.apiConsultar = `// RETO 3 · POST /agro/api/consultar: pide a Gemini un diagnóstico con la última lectura
const datos = flow.get('datos');
if (!datos) {
    msg.statusCode = 409;
    msg.headers = { 'Content-Type': 'application/json' };
    msg.payload = { ok: false, error: 'Todavía no hay lecturas del ESP32. Envía los datos desde el Monitor Serie.' };
    return [null, msg];
}
msg.payload = datos;
return [msg, null];`;

FN.apiServo = `// RETO 3 · POST /agro/api/servo  { "accion": "abrir" | "cerrar" }
const accion = String((msg.payload || {}).accion || '').toLowerCase();
msg.headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
if (accion !== 'abrir' && accion !== 'cerrar') {
    msg.statusCode = 400;
    msg.payload = { ok: false, error: 'accion debe ser "abrir" o "cerrar"' };
    return [null, msg];
}
const orden = { topic: 'gowayki/agro/servo', payload: accion };
msg.payload = { ok: true, accion };
return [orden, msg];`;

FN.tgEnviar = `// RETO 2 · Reenvía la recomendación de Gemini al chat de Telegram
const token = env.get('TELEGRAM_BOT_TOKEN');
const chat = env.get('TELEGRAM_CHAT_ID') || flow.get('tg_chat');
if (!token || !chat) {
    node.status({ fill: 'grey', shape: 'ring', text: !token ? 'falta TELEGRAM_BOT_TOKEN' : 'escribe /start al bot' });
    return null;
}
const ia = msg.payload;
const e = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const d = ia.datos || {};
const icono = { bajo: '🟢', medio: '🟡', alto: '🔴' }[ia.riesgo] || '⚪';
const texto = [
    '🌱 <b>Diagnóstico IA · ' + e(d.cultivo || 'cultivo') + '</b>',
    '🌡 ' + e(d.temperatura) + ' °C · 💧 aire ' + e(d.humedad_ambiental) + ' % · 🟫 suelo ' + e(d.humedad_suelo) + ' %',
    '',
    icono + ' Riesgo <b>' + e(ia.riesgo) + '</b>',
    e(ia.diagnostico),
    '',
    '<b>Recomendaciones</b>',
    ...(ia.recomendaciones || []).map((r) => '• ' + e(r)),
    '',
    '💧 Riego: <b>' + (ia.activar_servo ? 'ACTIVAR' : 'NO REGAR') + '</b> · 🌀 Ventilación: <b>' + (ia.activar_ventilacion ? 'ENCENDER' : 'APAGADA') + '</b>',
    '<i>' + e(ia.razon) + '</i>',
    '',
    flow.get('auto') !== false
        ? '🤖 <b>IA autónoma:</b> ya ejecutó → servo ' + (ia.activar_servo ? 'ABRIR' : 'CERRAR') + ' · LED ' + (ia.activar_ventilacion ? 'ON' : 'OFF')
        : '✋ Modo manual: la IA solo recomienda (/auto_on para activarla)',
    '',
    'Comandos: /abrir_servo · /cerrar_servo · /estado · /consultar · /auto_on · /auto_off'
].join('\\n');
node.status({ fill: 'green', shape: 'dot', text: 'enviado a ' + chat });
return {
    method: 'POST',
    url: (env.get('TELEGRAM_API') || 'https://api.telegram.org') + '/bot' + token + '/sendMessage',
    headers: { 'Content-Type': 'application/json' },
    payload: { chat_id: chat, text: texto, parse_mode: 'HTML' }
};`;

FN.tgLeer = `// RETO 2 · Pregunta a Telegram si hay mensajes nuevos (getUpdates)
const token = env.get('TELEGRAM_BOT_TOKEN');
if (!token) { node.status({ fill: 'grey', shape: 'ring', text: 'falta TELEGRAM_BOT_TOKEN' }); return null; }
const ocupado = flow.get('tg_ocupado');
if (ocupado && Date.now() - ocupado < 20000) return null;   // la consulta anterior sigue en curso
flow.set('tg_ocupado', Date.now());
node.status({ fill: 'green', shape: 'dot', text: 'token OK · consultando cada 3 s' });
const offset = flow.get('tg_offset') || 0;
return {
    method: 'GET',
    url: (env.get('TELEGRAM_API') || 'https://api.telegram.org') + '/bot' + token + '/getUpdates?timeout=0&offset=' + offset
};`;

FN.tgComandos = `// RETO 2 · Atiende /abrir_servo, /cerrar_servo, /estado y /start
flow.set('tg_ocupado', 0);
const token = env.get('TELEGRAM_BOT_TOKEN');
const r = msg.payload;
if (!token || !r || r.ok !== true || !Array.isArray(r.result)) {
    if (r && r.description) node.status({ fill: 'red', shape: 'ring', text: String(r.description).slice(0, 40) });
    return null;
}
const api = (env.get('TELEGRAM_API') || 'https://api.telegram.org') + '/bot' + token + '/sendMessage';
const permitido = env.get('TELEGRAM_CHAT_ID');
const responder = (chat, texto) => ({ method: 'POST', url: api, headers: { 'Content-Type': 'application/json' }, payload: { chat_id: chat, text: texto } });
const ordenes = [];
const respuestas = [];
let consulta = null;
let modo = null;
let offset = flow.get('tg_offset') || 0;
for (const u of r.result) {
    offset = Math.max(offset, u.update_id + 1);
    const m = u.message || u.edited_message;
    if (!m || typeof m.text !== 'string') continue;
    const chat = String(m.chat.id);
    const cmd = m.text.trim().split(/\\s+/)[0].split('@')[0].toLowerCase();
    if (permitido && chat !== String(permitido)) {
        respuestas.push(responder(chat, '⛔ Este bot no está autorizado para este chat.'));
        continue;
    }
    if (cmd === '/start') {
        flow.set('tg_chat', chat);
        respuestas.push(responder(chat, '🌱 Bot de riego GoWayki listo. Tu chat id es ' + chat + '.\\nRecibirás aquí las recomendaciones de la IA.\\n' + 'Comandos: /abrir_servo · /cerrar_servo · /estado · /consultar · /auto_on · /auto_off'));
    } else if (cmd === '/abrir_servo' || cmd === '/cerrar_servo') {
        const accion = cmd === '/abrir_servo' ? 'abrir' : 'cerrar';
        ordenes.push({ topic: 'gowayki/agro/servo', payload: accion });
        respuestas.push(responder(chat, accion === 'abrir' ? '💧 Abriendo la válvula de riego (servomotor a 90°).' : '✋ Cerrando la válvula de riego (servomotor a 0°).'));
    } else if (cmd === '/estado') {
        const d = flow.get('datos');
        const e = flow.get('estado') || {};
        const ia = flow.get('ia');
        respuestas.push(responder(chat, [
            '📊 Estado del cultivo',
            d ? (d.cultivo + ': ' + d.temperatura + ' °C · aire ' + d.humedad_ambiental + ' % · suelo ' + d.humedad_suelo + ' %') : 'Sin lecturas todavía',
            'Riego: ' + (e.servo || '—') + ' · Ventilación: ' + (e.led || '—'),
            ia && ia.ok ? ('IA: riesgo ' + ia.riesgo + ' · ' + (ia.activar_servo ? 'recomienda regar' : 'no regar')) : 'IA: sin diagnóstico'
        ].join('\\n')));
    } else if (cmd === '/consultar') {
        const d = flow.get('datos');
        if (!d) respuestas.push(responder(chat, '⚠ Todavía no hay lecturas del ESP32 para analizar.'));
        else {
            consulta = { payload: d };
            respuestas.push(responder(chat, '🤖 Consultando a Gemini con la última lectura (' + d.cultivo + ')… te llega el diagnóstico en unos segundos.'));
        }
    } else if (cmd === '/auto_on' || cmd === '/auto_off') {
        const on = cmd === '/auto_on';
        flow.set('auto', on);
        modo = { topic: 'modo', payload: on };
        respuestas.push(responder(chat, on ? '🤖 Riego autónomo ACTIVADO: la IA moverá el servo y el LED sola con cada diagnóstico.' : '✋ Riego autónomo DESACTIVADO: solo control manual.'));
    } else {
        respuestas.push(responder(chat, 'Comandos: /abrir_servo · /cerrar_servo · /estado · /consultar · /auto_on · /auto_off'));
    }
}
flow.set('tg_offset', offset);
if (ordenes.length) node.status({ fill: 'green', shape: 'dot', text: 'orden: servo ' + ordenes[ordenes.length - 1].payload });
return [ordenes.length ? ordenes : null, respuestas.length ? respuestas : null, consulta, modo];`;

// ---------------------------------------------------------------- nodos
function construir(opciones = {}) {
  const broker = {
    host: opciones.host || '172-214-154-175.sslip.io',
    port: String(opciones.port || 8883),
    tls: opciones.tls !== false
  };
  const fn = (id, name, func, outputs, x, y, wires) => ({
    id, type: 'function', z: Z, name, func, outputs, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x, y, wires
  });
  const comment = (id, name, x, y, info = '') => ({ id, type: 'comment', z: Z, name, info, x, y, wires: [] });
  const debug = (id, name, x, y) => ({ id, type: 'debug', z: Z, name, active: true, tosidebar: true, console: false, tostatus: false, complete: 'payload', targetType: 'msg', x, y, wires: [] });
  const httpIn = (id, method, url, x, y, wires) => ({ id, type: 'http in', z: Z, name: method.toUpperCase() + ' ' + url, url, method, upload: false, swaggerDoc: '', x, y, wires });
  const httpResp = (id, name, x, y) => ({ id, type: 'http response', z: Z, name, statusCode: '', headers: {}, x, y, wires: [] });
  const httpReq = (id, name, x, y, wires) => ({ id, type: 'http request', z: Z, name, method: 'use', ret: 'obj', paytoqs: 'ignore', url: '', tls: '', persist: false, proxy: '', insecureHTTPParser: false, authType: '', senderr: false, headers: [], x, y, wires });
  const gauge = (id, title, label, min, max, order, colors, seg1, seg2, x, y) => ({ id, type: 'ui_gauge', z: Z, name: title, group: 'agro_ui_group_w', order, width: 4, height: 4,
    gtype: 'gage', title, label, format: '{{value}}', min, max, colors, seg1, seg2, diff: false, className: '', x, y, wires: [] });
  const mqttIn = (id, name, topic, datatype, x, y, wires) => ({ id, type: 'mqtt in', z: Z, name, topic, qos: '1', datatype, broker: 'agro_broker', nl: false, rap: true, rh: 0, inputs: 0, x, y, wires });

  return [
    { id: Z, type: 'tab', label: 'Reto IA · Agro', disabled: false,
      info: 'Riego inteligente: ESP32 (Wokwi) → MQTTS gowayki/agro/datos → Gemini → dashboard /ui/ "Riego IA", web /agro/, prompt /agro/prompt y Telegram.\nClaves en variables de entorno: GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.' },
    { id: 'agro_broker', type: 'mqtt-broker', z: Z, name: 'Bróker MQTTS (Reto IA)', broker: broker.host, port: broker.port, clientid: '', autoConnect: true,
      usetls: broker.tls, protocolVersion: '4', keepalive: '60', cleansession: true, autoUnsubscribe: true,
      birthTopic: '', birthQos: '0', birthPayload: '', birthMsg: {}, closeTopic: '', closeQos: '0', closePayload: '', closeMsg: {},
      willTopic: '', willQos: '0', willPayload: '', willMsg: {}, userProps: '', sessionExpiry: '' },

    // ---------------- RETO 1 · ESP32 → JSON → prompt → Gemini
    comment('agro_c1', 'RETO 1 · ESP32 (gowayki/agro/datos) → validar JSON → prompt → POST a Gemini', 320, 40),
    mqttIn('agro_in_datos', 'gowayki/agro/datos (JSON del ESP32)', 'gowayki/agro/datos', 'auto-detect', 160, 100, [['agro_fn_validar', 'agro_dbg_json']]),
    debug('agro_dbg_json', 'JSON recibido', 390, 60),
    fn('agro_fn_validar', 'Validar datos', FN.validar, 2, 380, 100, [['agro_fn_prompt'], ['agro_fn_vista', 'agro_fn_widgets']]),
    fn('agro_fn_prompt', 'Construir prompt Gemini', FN.prompt, 2, 600, 100, [['agro_req_gemini', 'agro_dbg_prompt'], ['agro_fn_respuesta']]),
    debug('agro_dbg_prompt', 'Petición a Gemini', 830, 60),
    httpReq('agro_req_gemini', 'POST Gemini generateContent', 820, 100, [['agro_fn_respuesta']]),
    fn('agro_fn_respuesta', 'Interpretar respuesta IA', FN.respuesta, 5, 1050, 100,
      [['agro_fn_vista', 'agro_dbg_ia'], ['agro_fn_bonus'], ['agro_fn_tg_enviar'], ['agro_resp_consultar'], ['agro_req_gemini']]),
    debug('agro_dbg_ia', 'Recomendación IA', 1280, 60),

    comment('agro_c1b', 'RETO 1 · Endpoint con el prompt (http in + template)', 300, 180),
    httpIn('agro_http_prompt', 'get', '/agro/prompt', 150, 220, [['agro_fn_pagina_prompt']]),
    fn('agro_fn_pagina_prompt', 'Datos del prompt', FN.paginaPrompt, 1, 370, 220, [['agro_tpl_prompt']]),
    { id: 'agro_tpl_prompt', type: 'template', z: Z, name: 'Página del prompt', field: 'payload', fieldType: 'msg', format: 'html', syntax: 'mustache', template: conEstilo(leer('prompt.html')), output: 'str', x: 580, y: 220, wires: [['agro_resp_prompt']] },
    httpResp('agro_resp_prompt', 'HTML', 760, 220),

    // ---------------- RETO 1 · Dashboard y actuadores
    comment('agro_c1c', 'RETO 1 · Dashboard "Riego IA" + órdenes al ESP32 (gowayki/agro/led, gowayki/agro/servo)', 340, 300),
    mqttIn('agro_in_estado', 'gowayki/agro/estado + gowayki/agro/status', 'gowayki/agro/+', 'auto-detect', 170, 360, [['agro_switch_estado']]),
    { id: 'agro_switch_estado', type: 'switch', z: Z, name: 'estado / status', property: 'topic', propertyType: 'msg',
      rules: [{ t: 'eq', v: 'gowayki/agro/estado', vt: 'str' }, { t: 'eq', v: 'gowayki/agro/status', vt: 'str' }], checkall: 'true', repair: false, outputs: 2, x: 380, y: 360, wires: [['agro_fn_estado_esp'], ['agro_fn_estado_esp']] },
    fn('agro_fn_estado_esp', 'Confirmación del ESP32', FN.estadoEsp, 1, 590, 360, [['agro_fn_vista', 'agro_fn_w_estado']]),
    fn('agro_fn_vista', 'Estado del dashboard', FN.vista, 1, 830, 360, [['agro_ui_panel']]),
    { id: 'agro_ui_panel', type: 'ui_template', z: Z, group: 'agro_ui_group', name: 'Panel Riego IA', order: 1, width: 0, height: 0,
      format: leer('dashboard.html'), storeOutMessages: false, fwdInMessages: false, resendOnRefresh: true, templateScope: 'local', className: '', x: 1040, y: 360, wires: [['agro_fn_accion']] },
    fn('agro_fn_accion', 'Acción del dashboard', FN.accionDashboard, 3, 1260, 360, [['agro_fn_guard'], ['agro_fn_vista'], ['agro_fn_prompt']]),
    fn('agro_fn_guard', 'Validar orden ESP32', FN.guard, 1, 1040, 440, [['agro_out']]),
    { id: 'agro_out', type: 'mqtt out', z: Z, name: 'Órdenes al ESP32', topic: '', qos: '', retain: '', respTopic: '', contentType: '', userProps: '', correl: '', expiry: '', broker: 'agro_broker', x: 1250, y: 440, wires: [] },

    // ---------------- BONUS · bucle cerrado
    comment('agro_cb', 'BONUS · La IA decide: activar_servo / activar_ventilacion → ESP32 sin botones', 360, 520),
    fn('agro_fn_bonus', 'Autonomía IA → actuadores', FN.bonus, 2, 820, 560, [['agro_fn_guard'], ['agro_fn_vista']]),

    // ---------------- RETO 2 · Telegram
    comment('agro_c2', 'RETO 2 · Telegram: diagnóstico al chat + /abrir_servo /cerrar_servo /estado', 370, 640),
    fn('agro_fn_tg_enviar', 'Mensaje para Telegram', FN.tgEnviar, 1, 820, 680, [['agro_req_tg_enviar']]),
    httpReq('agro_req_tg_enviar', 'Telegram sendMessage', 1050, 680, [['agro_dbg_tg']]),
    debug('agro_dbg_tg', 'Respuesta Telegram', 1270, 680),
    { id: 'agro_inj_tg', type: 'inject', z: Z, name: 'cada 3 s', props: [], repeat: '3', crontab: '', once: true, onceDelay: '5', topic: '', x: 150, y: 740, wires: [['agro_fn_tg_leer']] },
    fn('agro_fn_tg_leer', 'Leer Telegram (getUpdates)', FN.tgLeer, 1, 370, 740, [['agro_req_tg_leer']]),
    httpReq('agro_req_tg_leer', 'Telegram getUpdates', 600, 740, [['agro_fn_tg_cmd']]),
    fn('agro_fn_tg_cmd', 'Comandos Telegram', FN.tgComandos, 4, 820, 740, [['agro_fn_guard'], ['agro_req_tg_enviar'], ['agro_fn_prompt'], ['agro_fn_vista']]),

    // ---------------- RETO 3 · Página web + API
    comment('agro_c3', 'RETO 3 · Página /agro/ (template) + API: estado, consultar IA, servo', 340, 820),
    httpIn('agro_http_web', 'get', '/agro/', 140, 860, [['agro_tpl_web']]),
    { id: 'agro_tpl_web', type: 'template', z: Z, name: 'Página web Riego IA', field: 'payload', fieldType: 'msg', format: 'html', syntax: 'plain', template: conEstilo(leer('web.html')), output: 'str', x: 380, y: 860, wires: [['agro_resp_web']] },
    httpResp('agro_resp_web', 'HTML', 580, 860),
    httpIn('agro_http_estado', 'get', '/agro/api/estado', 170, 920, [['agro_fn_api_estado']]),
    fn('agro_fn_api_estado', 'Estado (JSON)', FN.apiEstado, 1, 400, 920, [['agro_resp_estado']]),
    httpResp('agro_resp_estado', 'JSON', 580, 920),
    httpIn('agro_http_consultar', 'post', '/agro/api/consultar', 180, 980, [['agro_fn_api_consultar']]),
    fn('agro_fn_api_consultar', 'Consultar IA (web)', FN.apiConsultar, 2, 410, 980, [['agro_fn_prompt'], ['agro_resp_consultar']]),
    httpResp('agro_resp_consultar', 'JSON', 1270, 140),
    httpIn('agro_http_servo', 'post', '/agro/api/servo', 170, 1040, [['agro_fn_api_servo']]),
    fn('agro_fn_api_servo', 'Activar servomotor (web)', FN.apiServo, 2, 410, 1040, [['agro_fn_guard'], ['agro_resp_servo']]),
    httpResp('agro_resp_servo', 'JSON', 620, 1060),

    // ---------------- Dashboard: pestaña y grupo en /ui/
    // ---------------- RETO 1 · Widgets nativos de Node-RED Dashboard (ui_gauge, ui_chart, ui_switch, ui_button)
    comment('agro_c1w', 'RETO 1 · Widgets nativos: ui_gauge + ui_chart + ui_switch (LED) + ui_button (servo) · pestaña "Riego IA · Widgets"', 340, 1180),
    fn('agro_fn_widgets', 'Datos → widgets', FN.widgets, 5, 380, 1240, [['agro_w_g_temp'], ['agro_w_g_hamb'], ['agro_w_g_hsue'], ['agro_w_chart'], ['agro_w_cultivo']]),
    gauge('agro_w_g_temp', 'Temperatura', '°C', 0, 50, 1, ['#38bdf8', '#10b981', '#ef4444'], 10, 35, 640, 1200),
    gauge('agro_w_g_hamb', 'Humedad ambiental', '%', 0, 100, 2, ['#fbbf24', '#10b981', '#38bdf8'], 30, 75, 640, 1240),
    gauge('agro_w_g_hsue', 'Humedad de suelo', '%', 0, 100, 3, ['#ef4444', '#10b981', '#38bdf8'], 30, 70, 640, 1280),
    { id: 'agro_w_chart', type: 'ui_chart', z: Z, name: 'Tendencias', group: 'agro_ui_group_w', order: 4, width: 12, height: 6, label: 'Tendencias (temperatura y humedades)',
      chartType: 'line', legend: 'true', xformat: 'HH:mm:ss', interpolate: 'linear', nodata: 'Esperando lecturas del ESP32', dot: true, ymin: '0', ymax: '100',
      removeOlder: 1, removeOlderPoints: '60', removeOlderUnit: '3600', cutout: 0, useOneColor: false, useUTC: false,
      colors: ['#ff6b00', '#38bdf8', '#10b981', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], outputs: 1, useDifferentColor: false, className: '', x: 640, y: 1320, wires: [[]] },
    { id: 'agro_w_cultivo', type: 'ui_text', z: Z, group: 'agro_ui_group_w', order: 5, width: 3, height: 1, name: 'Cultivo', label: '🌱 Cultivo', format: '{{msg.payload}}', layout: 'row-spread', className: '', style: false, font: '', fontSize: '', color: '#000000', x: 630, y: 1360, wires: [] },
    { id: 'agro_w_led', type: 'ui_switch', z: Z, name: 'LED ventilación', label: '🌀 LED', tooltip: '', group: 'agro_ui_group_w', order: 6, width: 3, height: 1, passthru: false, decouple: 'false',
      topic: 'gowayki/agro/led', topicType: 'str', style: '', onvalue: 'ON', onvalueType: 'str', onicon: '', oncolor: '', offvalue: 'OFF', offvalueType: 'str', officon: '', offcolor: '', animate: false, className: '', x: 880, y: 1240, wires: [['agro_fn_guard']] },
    { id: 'agro_w_servo_on', type: 'ui_button', z: Z, name: 'Activar servomotor', group: 'agro_ui_group_w', order: 7, width: 3, height: 1, passthru: false, label: '💧 Activar riego', tooltip: 'Servomotor a 90°',
      color: '#ffffff', bgcolor: '#0284c7', className: '', icon: '', payload: 'abrir', payloadType: 'str', topic: 'gowayki/agro/servo', topicType: 'str', x: 890, y: 1280, wires: [['agro_fn_guard']] },
    { id: 'agro_w_servo_off', type: 'ui_button', z: Z, name: 'Cerrar servomotor', group: 'agro_ui_group_w', order: 8, width: 3, height: 1, passthru: false, label: 'Cerrar', tooltip: 'Servomotor a 0°',
      color: '#ffffff', bgcolor: '#dc2626', className: '', icon: '', payload: 'cerrar', payloadType: 'str', topic: 'gowayki/agro/servo', topicType: 'str', x: 890, y: 1320, wires: [['agro_fn_guard']] },
    fn('agro_fn_w_estado', 'Estado ESP32 → widgets', FN.widgetsEstado, 2, 620, 1420, [['agro_w_led'], ['agro_w_servo_txt']]),
    { id: 'agro_w_servo_txt', type: 'ui_text', z: Z, group: 'agro_ui_group_w', order: 9, width: 4, height: 1, name: 'Estado servo', label: '💧 Servo', format: '{{msg.payload}}', layout: 'row-spread', className: '', style: false, font: '', fontSize: '', color: '#000000', x: 880, y: 1420, wires: [] },
    { id: 'agro_ui_tab', type: 'ui_tab', name: 'Riego IA', icon: 'dashboard', order: 10, disabled: false, hidden: false },
    { id: 'agro_ui_group', type: 'ui_group', name: 'Riego IA', tab: 'agro_ui_tab', order: 1, disp: false, width: '24', collapse: false, className: '' },
    { id: 'agro_ui_tab_w', type: 'ui_tab', name: 'Riego IA · Widgets', icon: 'fa-leaf', order: 11, disabled: false, hidden: false },
    { id: 'agro_ui_group_w', type: 'ui_group', name: 'Reto 1 · Widgets nativos (ESP32 → Node-RED)', tab: 'agro_ui_tab_w', order: 1, disp: true, width: '12', collapse: false, className: '' }
  ];
}

module.exports = { construir, FN };
