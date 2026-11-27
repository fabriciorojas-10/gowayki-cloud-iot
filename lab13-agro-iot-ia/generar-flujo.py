#!/usr/bin/env python3
"""Genera el flujo de Node-RED del Laboratorio 13 (Agro-IoT + Gemini IA + Telegram).

Uso:  python3 generar-flujo.py [usuario] [nombre]      (por defecto: sebastian Sebastian)
      escribe flows/flows-lab13-<usuario>.json

El código de cada nodo function está aquí para poder revisarlo y versionarlo.
Las claves (Gemini y Telegram) NO van en el archivo: son variables de entorno de la pestaña
(tipo credencial, se guardan cifradas en flows_cred.json) o del proceso de Node-RED (PM2).
"""
import json
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
U = sys.argv[1] if len(sys.argv) > 1 else "sebastian"
NOMBRE = sys.argv[2] if len(sys.argv) > 2 else U.capitalize()
TAB = f"tab_lab13_{U}"
BROKER = f"broker_{U}"            # el mismo bróker MQTTS de las semanas 11 y 14 (ya tiene usuario y clave)
T = f"agro/{U}"                   # tópicos del ESP32 de este integrante
UI_TAB, G_SENS, G_CTRL, G_IA = f"l13_uitab_{U}", f"l13_gsens_{U}", f"l13_gctrl_{U}", f"l13_gia_{U}"

nodes = []


def add(**n):
    n.setdefault("z", TAB)
    nodes.append(n)
    return n


def fn(id, name, code, x, y, wires, info=""):
    return add(id=id, type="function", name=name, func=code.strip() + "\n", outputs=len(wires),
               timeout=0, noerr=0, initialize="", finalize="", libs=[], x=x, y=y, wires=wires, info=info)


def mqtt_in(id, name, topic, datatype, x, y, wires):
    return add(id=id, type="mqtt in", name=name, topic=topic, qos="1", datatype=datatype,
               broker=BROKER, nl=False, rap=True, rh=0, inputs=0, x=x, y=y, wires=wires)


def mqtt_out(id, name, x, y, topic="", retain="false"):
    return add(id=id, type="mqtt out", name=name, topic=topic, qos="1", retain=retain, respTopic="",
               contentType="", userProps="", correl="", expiry="", broker=BROKER, x=x, y=y, wires=[])


def debug(id, name, x, y, prop="payload", active=True):
    return add(id=id, type="debug", name=name, active=active, tosidebar=True, console=False,
               tostatus=True, complete=prop, targetType="msg", statusVal=prop, statusType="auto",
               x=x, y=y, wires=[])


def http_in(id, name, url, method, x, y, wires):
    return add(id=id, type="http in", name=name, url=url, method=method, upload=False,
               swaggerDoc="", x=x, y=y, wires=wires)


def http_resp(id, name, x, y, headers=None):
    return add(id=id, type="http response", name=name, statusCode="", headers=headers or {},
               x=x, y=y, wires=[])


def http_req(id, name, x, y, wires, method="use", ret="obj"):
    return add(id=id, type="http request", name=name, method=method, ret=ret, paytoqs="ignore",
               url="", tls="", persist=False, proxy="", insecureHTTPParser=False, authType="",
               senderr=False, headers=[], x=x, y=y, wires=wires)


def template(id, name, html, x, y, wires, fmt="html", syntax="mustache"):
    return add(id=id, type="template", name=name, field="payload", fieldType="msg", format=fmt,
               syntax=syntax, template=html, output="str", x=x, y=y, wires=wires)


def inject(id, name, x, y, wires, payload="", ptype="date", repeat="", once=False, topic=""):
    return add(id=id, type="inject", name=name,
               props=[{"p": "payload"}, {"p": "topic", "vt": "str"}],
               repeat=repeat, crontab="", once=once, onceDelay="3", topic=topic,
               payload=payload, payloadType=ptype, x=x, y=y, wires=wires)


def comment(id, name, info, x, y):
    return add(id=id, type="comment", name=name, info=info, x=x, y=y, wires=[])


def link_in(id, name, x, y, wires):
    return add(id=id, type="link in", name=name, l=True, links=[], x=x, y=y, wires=wires)


def link_out(id, name, target, x, y):
    n = add(id=id, type="link out", name=name, l=True, mode="link", links=[target], x=x, y=y, wires=[])
    for m in nodes:
        if m["id"] == target:
            m["links"].append(id)
    return n


# ----------------------------------------------------------------------------------------------
# Código de los nodos function
# ----------------------------------------------------------------------------------------------

F_VALIDAR = r"""
// Recibe el JSON del ESP32 (MQTT o Serie): {"temp":28,"hum_amb":65,"hum_suelo":30,"cultivo":"Tomate"}
// Valida rangos, guarda la última lectura en el contexto del flujo y reparte los valores al dashboard.
let d = msg.payload;
if (typeof d === 'string') {
    const i = d.indexOf('{');                 // camino Serie: línea "JSON:{...}"
    try { d = JSON.parse(d.slice(i)); } catch (e) { d = null; }
}
if (!d || typeof d !== 'object') {
    node.status({ fill: 'red', shape: 'ring', text: 'no es JSON' });
    return null;
}
const num = (v, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : null;
};
const lectura = {
    temp: num(d.temp, -10, 60),
    hum_amb: num(d.hum_amb, 0, 100),
    hum_suelo: num(d.hum_suelo, 0, 100),
    cultivo: String(d.cultivo || '').trim().slice(0, 40),
};
if (lectura.temp === null || lectura.hum_amb === null || lectura.hum_suelo === null || !lectura.cultivo) {
    node.status({ fill: 'red', shape: 'ring', text: 'lectura fuera de rango' });
    node.warn('Lectura inválida: ' + JSON.stringify(d));
    return null;
}
lectura.hora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
flow.set('lectura', lectura);
node.status({ fill: 'green', shape: 'dot',
    text: `${lectura.cultivo}: ${lectura.temp}°C, ${lectura.hum_amb}% amb, ${lectura.hum_suelo}% suelo` });

return [
    { topic: 'Temperatura °C', payload: lectura.temp },
    { topic: 'Humedad ambiental %', payload: lectura.hum_amb },
    { topic: 'Humedad de suelo %', payload: lectura.hum_suelo },
    { payload: `${lectura.cultivo}  ·  ${lectura.hora}` },
    { payload: lectura, lectura, origen: 'esp32' },
];
"""

F_GEMINI = r"""
// Construye la petición HTTP POST a la API de Gemini (generateContent) con la última lectura.
// Entra desde: el ESP32 (nueva lectura), el dashboard, la página web /agro o el comando /recomendacion.
const l = msg.lectura || flow.get('lectura');
if (!l) {
    node.status({ fill: 'yellow', shape: 'ring', text: 'sin lecturas aún' });
    msg.statusCode = 409;
    msg.payload = { ok: false, error: 'Aún no hay lecturas del ESP32. Ingresa los datos en el Monitor Serie.' };
    return [null, msg];
}
const modelo = env.get('GEMINI_MODEL') || 'gemini-2.5-flash';

const prompt =
`Eres un ingeniero agrónomo experto en cultivos de la costa del Perú.
Un nodo IoT (ESP32) acaba de medir estos datos del cultivo:
- Cultivo: ${l.cultivo}
- Temperatura ambiente: ${l.temp} °C
- Humedad ambiental: ${l.hum_amb} %
- Humedad de suelo: ${l.hum_suelo} %

Responde en español, en texto plano sin markdown ni asteriscos, en máximo 90 palabras y con este formato:
Diagnóstico: <estado del cultivo con estos valores>
Riego (servomotor): <ACTIVAR o NO ACTIVAR> - <motivo corto>
Ventilación (LED): <ACTIVAR o NO ACTIVAR> - <motivo corto>
Consejo: <una acción concreta para hoy>`;

const generado = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
flow.set('prompt', { texto: prompt, lectura: l, generado, modelo });

const clave = env.get('GEMINI_API_KEY');
if (!clave) {
    node.status({ fill: 'red', shape: 'ring', text: 'falta GEMINI_API_KEY' });
    msg.statusCode = 503;
    msg.payload = { ok: false, error: 'Falta la variable GEMINI_API_KEY (propiedades de la pestaña Lab 13).' };
    return [null, msg];
}

// Endpoint de la consigna: .../models/gemini-2.5-flash:generateContent?key=TU_API_KEY
// La clave se envía en la cabecera x-goog-api-key (equivalente a ?key=, pero no queda en la URL ni en logs).
msg.url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
msg.method = 'POST';
msg.headers = { 'Content-Type': 'application/json', 'x-goog-api-key': clave };
msg.payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.4, maxOutputTokens: 512, thinkingConfig: { thinkingBudget: 0 } },
};
msg.lectura = l;
msg.prompt = prompt;
msg.t0 = Date.now();
node.status({ fill: 'blue', shape: 'dot', text: `consultando ${modelo}…` });
return [msg, null];
"""

F_EXTRAER = r"""
// Lee la respuesta de Gemini y la reparte: dashboard, Telegram, ESP32 (Monitor Serie) y la web.
const r = msg.payload || {};
const partes = (((r.candidates || [])[0] || {}).content || {}).parts || [];
const texto = partes.map(p => p.text || '').join('').replace(/\*\*/g, '').trim();
const ms = Date.now() - (msg.t0 || Date.now());
const l = msg.lectura || {};
const hora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });

if (msg.statusCode !== 200 || !texto) {
    const error = (r.error && r.error.message) || `HTTP ${msg.statusCode}: respuesta sin texto`;
    node.status({ fill: 'red', shape: 'ring', text: error.slice(0, 60) });
    node.warn('Gemini: ' + error);
    const web = msg.res ? Object.assign({}, msg, { statusCode: 502, headers: {}, payload: { ok: false, error } }) : null;
    return [{ payload: 'Error de Gemini: ' + error }, null, null, web];
}

const reco = { texto, lectura: l, hora, ms, modelo: (flow.get('prompt') || {}).modelo };
flow.set('recomendacion', reco);
node.status({ fill: 'green', shape: 'dot', text: `OK en ${ms} ms (${texto.length} car.)` });

const aTelegram = {
    telegram: { text: `🌱 Recomendación Gemini IA — ${l.cultivo}\n` +
        `🌡 ${l.temp} °C · 💨 ${l.hum_amb} % amb · 🟫 ${l.hum_suelo} % suelo\n\n${texto}\n\n` +
        `Comandos: /abrir_servo /cerrar_servo /estado` },
};
const aEsp32 = { payload: texto.replace(/\s+/g, ' ').slice(0, 900) };
// headers: {} -> no reenviar al navegador las cabeceras de la respuesta de Google
const web = msg.res ? Object.assign({}, msg, { statusCode: 200, headers: {}, payload: { ok: true, ...reco } }) : null;
return [{ payload: `${texto}\n\n(${hora} · ${ms} ms)` }, aTelegram, aEsp32, web];
"""

F_PROMPT = r"""
// GET /prompt: entrega al template el texto exacto del último prompt enviado a Gemini.
const p = flow.get('prompt');
msg.payload = p ? {
    hay: true, texto: p.texto, generado: p.generado, modelo: p.modelo,
    l: p.lectura,
} : { hay: false };
return msg;
"""

F_ESTADO_ACT = r"""
// Confirmación del ESP32: {"led":"ON","servo":90} en agro/<usuario>/estado (y ONLINE/OFFLINE en status)
const a = Object.assign({ led: '—', servo: null, esp32: '—' }, flow.get('actuadores') || {});
if (msg.topic.endsWith('/status')) a.esp32 = String(msg.payload).toUpperCase();
else if (msg.payload && typeof msg.payload === 'object') {
    if (msg.payload.led) a.led = String(msg.payload.led).toUpperCase();
    if (msg.payload.servo !== undefined) a.servo = Number(msg.payload.servo);
}
a.hora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
flow.set('actuadores', a);
const riego = a.servo === null ? '—' : (a.servo >= 90 ? `ABIERTO (${a.servo}°)` : `CERRADO (${a.servo}°)`);
node.status({ fill: a.esp32 === 'ONLINE' ? 'green' : 'grey', shape: 'dot', text: `LED ${a.led} · servo ${riego}` });
return { payload: `ESP32 ${a.esp32} · Ventilación ${a.led} · Riego ${riego}` };
"""

F_BOTON = r"""
// Botones del dashboard: msg.topic = 'led' | 'servo', payload TOGGLE -> orden al ESP32 por MQTT
msg.topic = `TOPICO_BASE/${msg.topic}`;
msg.payload = String(msg.payload || 'TOGGLE').toUpperCase();
node.status({ fill: 'blue', shape: 'dot', text: `${msg.topic} ← ${msg.payload}` });
return msg;
""".replace("TOPICO_BASE", T)

F_TG_SEND = r"""
// Arma la llamada POST https://api.telegram.org/bot<TOKEN>/sendMessage
// Entrada: msg.telegram = { text, chat_id? }  (sin chat_id usa TELEGRAM_CHAT_ID o el último chat que escribió)
const token = (env.get('TELEGRAM_TOKEN') || env.get('TELEGRAM_BOT_TOKEN'));
const chat = (msg.telegram && msg.telegram.chat_id) || env.get('TELEGRAM_CHAT_ID') || flow.get('tgChat');
if (!token || !chat) {
    node.status({ fill: 'yellow', shape: 'ring', text: !token ? 'falta TELEGRAM_TOKEN' : 'escribe /start al bot' });
    return null;
}
msg.url = `https://api.telegram.org/bot${token}/sendMessage`;
msg.method = 'POST';
msg.headers = { 'Content-Type': 'application/json' };
msg.payload = { chat_id: chat, text: String(msg.telegram.text).slice(0, 4000), disable_web_page_preview: true };
delete msg.res; delete msg.req;
node.status({ fill: 'blue', shape: 'dot', text: `→ chat ${chat}` });
return msg;
"""

F_TG_RESULT = r"""
const ok = msg.payload && msg.payload.ok;
node.status(ok ? { fill: 'green', shape: 'dot', text: 'enviado ' + new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' }) }
               : { fill: 'red', shape: 'ring', text: (msg.payload && msg.payload.description) || ('HTTP ' + msg.statusCode) });
return msg;
"""

F_TG_POLL = r"""
// Cada 2 s consulta getUpdates (long polling corto) para leer los comandos que llegan al bot.
const token = (env.get('TELEGRAM_TOKEN') || env.get('TELEGRAM_BOT_TOKEN'));
if (!token) { node.status({ fill: 'yellow', shape: 'ring', text: 'falta TELEGRAM_TOKEN' }); return null; }
if (flow.get('tgOcupado') && Date.now() - flow.get('tgOcupado') < 20000) return null;  // una consulta a la vez
flow.set('tgOcupado', Date.now());
const offset = flow.get('tgOffset') || 0;
msg.url = `https://api.telegram.org/bot${token}/getUpdates?timeout=10&offset=${offset}` +
          '&allowed_updates=' + encodeURIComponent('["message"]');
msg.method = 'GET';
msg.requestTimeout = 15000;
return msg;
"""

F_TG_CMD = r"""
// Interpreta los mensajes del chat. Salidas: 1) orden MQTT al ESP32  2) respuesta al chat  3) pedir recomendación a Gemini
flow.set('tgOcupado', 0);
const r = msg.payload;
if (!r || !r.ok) {
    node.status({ fill: 'red', shape: 'ring', text: (r && r.description) || ('HTTP ' + msg.statusCode) });
    return null;
}
const permitido = String(env.get('TELEGRAM_CHAT_ID') || '');
const base = 'TOPICO_BASE';
const salidaMqtt = [], salidaChat = [], salidaIa = [];
const responder = (chat_id, text) => salidaChat.push({ telegram: { chat_id, text } });

for (const u of r.result || []) {
    flow.set('tgOffset', u.update_id + 1);
    const m = u.message;
    if (!m || !m.text) continue;
    const chat = String(m.chat.id);
    if (permitido && chat !== permitido) { responder(chat, '⛔ Este bot solo atiende al chat autorizado.'); continue; }
    if (!permitido && !flow.get('tgChat')) flow.set('tgChat', chat);   // sin TELEGRAM_CHAT_ID: el primer chat queda registrado
    const cmd = m.text.trim().split(/\s+/)[0].split('@')[0].toLowerCase();
    const quien = m.from && m.from.first_name ? m.from.first_name : 'usuario';
    node.status({ fill: 'blue', shape: 'dot', text: `${quien}: ${cmd}` });

    if (cmd === '/abrir_servo') {
        salidaMqtt.push({ topic: base + '/servo', payload: 'ABRIR' });
        responder(chat, '💧 Orden enviada al ESP32: ABRIR servo de riego (90°).');
    } else if (cmd === '/cerrar_servo') {
        salidaMqtt.push({ topic: base + '/servo', payload: 'CERRAR' });
        responder(chat, '🚫 Orden enviada al ESP32: CERRAR servo de riego (0°).');
    } else if (cmd === '/ventilacion_on' || cmd === '/ventilacion_off') {
        const on = cmd.endsWith('_on');
        salidaMqtt.push({ topic: base + '/led', payload: on ? 'ON' : 'OFF' });
        responder(chat, `💨 Orden enviada al ESP32: ventilación ${on ? 'ENCENDIDA' : 'APAGADA'}.`);
    } else if (cmd === '/estado') {
        const l = flow.get('lectura'), a = flow.get('actuadores') || {};
        responder(chat, l ? `📊 Última lectura (${l.hora})\nCultivo: ${l.cultivo}\n🌡 ${l.temp} °C · 💨 ${l.hum_amb} % · 🟫 ${l.hum_suelo} % suelo\n` +
            `ESP32: ${a.esp32 || '—'} · Ventilación: ${a.led || '—'} · Servo: ${a.servo === undefined || a.servo === null ? '—' : a.servo + '°'}`
            : 'Aún no hay lecturas del ESP32.');
    } else if (cmd === '/recomendacion') {
        responder(chat, '🤖 Consultando a Gemini con la última lectura…');
        salidaIa.push({ origen: 'telegram' });
    } else {
        responder(chat, `Hola ${quien} 👋 Soy el bot Agro-IoT del Lab 13.\n` +
            '/abrir_servo – abrir válvula de riego\n/cerrar_servo – cerrar válvula de riego\n' +
            '/ventilacion_on · /ventilacion_off – LED de ventilación\n/estado – última lectura\n' +
            '/recomendacion – pedir diagnóstico a Gemini');
    }
}
return [salidaMqtt, salidaChat, salidaIa];
""".replace("TOPICO_BASE", T)

F_API_ESTADO = r"""
// GET /api/agro/estado -> todo lo que muestra la página web
msg.payload = {
    lectura: flow.get('lectura') || null,
    actuadores: flow.get('actuadores') || null,
    recomendacion: flow.get('recomendacion') || null,
};
return msg;
"""

F_API_ACTUAR = r"""
// POST /api/agro/servo  {"accion":"abrir"|"cerrar"|"toggle"}   y   POST /api/agro/ventilacion {"accion":"on"|"off"|"toggle"}
const esServo = msg.req.path.endsWith('/servo');
const accion = String((msg.payload && msg.payload.accion) || 'toggle').toLowerCase();
const validas = esServo ? { abrir: 'ABRIR', cerrar: 'CERRAR', toggle: 'TOGGLE' } : { on: 'ON', off: 'OFF', toggle: 'TOGGLE' };
if (!validas[accion]) {
    msg.statusCode = 400;
    msg.payload = { ok: false, error: `acción no válida: ${accion}` };
    return [null, msg];
}
const orden = { topic: `TOPICO_BASE/${esServo ? 'servo' : 'led'}`, payload: validas[accion] };
msg.statusCode = 202;
msg.payload = { ok: true, topic: orden.topic, orden: orden.payload, enviado: new Date().toISOString() };
node.status({ fill: 'blue', shape: 'dot', text: `${orden.topic} ← ${orden.payload}` });
return [orden, msg];
""".replace("TOPICO_BASE", T)

# ----------------------------------------------------------------------------------------------
# Plantillas HTML
# ----------------------------------------------------------------------------------------------

HTML_PROMPT = (AQUI / "web" / "prompt.html").read_text(encoding="utf-8")
HTML_AGRO = (AQUI / "web" / "agro.html").read_text(encoding="utf-8").replace("{{BASE_API}}", "/api/agro")

UI_RECO = r"""<div style="white-space:pre-wrap;line-height:1.45;font-size:14px;padding:4px 2px">{{msg.payload}}</div>"""

# ----------------------------------------------------------------------------------------------
# Nodos
# ----------------------------------------------------------------------------------------------

add(id=TAB, type="tab", z=None, label=f"Lab 13 - Agro IoT + Gemini + Telegram ({NOMBRE})", disabled=False,
    info=f"ESP32 (Monitor Serie) -> MQTT {T}/datos -> Gemini (HTTP POST) -> dashboard /ui, /prompt, /agro y Telegram.\n"
         "Claves en Propiedades de la pestaña (env): GEMINI_API_KEY, TELEGRAM_TOKEN, TELEGRAM_CHAT_ID.",
    # Solo GEMINI_MODEL: si la pestaña definiera las claves vacías, taparían las variables de PM2
    # (GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID) que ya tiene el Node-RED de la VM.
    env=[{"name": "GEMINI_MODEL", "value": "gemini-2.5-flash", "type": "str"}])
nodes[-1].pop("z")

add(id=BROKER, type="mqtt-broker", z=None, name=f"Bróker MQTTS ({U})", broker="172-214-154-175.sslip.io",
    port="8883", clientid="", autoConnect=True, usetls=True, protocolVersion="4", keepalive="30",
    cleansession=True, autoUnsubscribe=True, birthTopic="", birthQos="0", birthPayload="", birthMsg={},
    closeTopic="", closeQos="0", closePayload="", closeMsg={}, willTopic="", willQos="0", willPayload="",
    willMsg={}, userProps="", sessionExpiry="")
nodes[-1].pop("z")

add(id=UI_TAB, type="ui_tab", z=None, name=f"Lab 13 Agro-IoT ({NOMBRE})", icon="fa-leaf", order=20, disabled=False, hidden=False)
nodes[-1].pop("z")
for gid, gname, order, width in [(G_SENS, "Sensores del cultivo (ESP32)", 1, "8"),
                                 (G_CTRL, "Control manual de actuadores", 2, "6"),
                                 (G_IA, "Recomendación Gemini IA", 3, "8")]:
    add(id=gid, type="ui_group", z=None, name=gname, tab=UI_TAB, order=order, disp=True, width=width, collapse=False, className="")
    nodes[-1].pop("z")

# Destinos compartidos (link in): así cada actividad queda en su bloque, sin cables cruzando el lienzo
link_in("l13_li_gemini", "Consultar Gemini", 115, 400, [["l13_gemini"]])
link_in("l13_li_tg", "Enviar a Telegram", 735, 960, [["l13_tg_send"]])
link_in("l13_li_web", "Respuesta a la web", 735, 1240, [["l13_resp_api"]])

# --- Actividad 1: ingesta, IA, endpoint /prompt y dashboard -----------------------------------
comment("l13_c1", "Actividad 1 · ESP32 → MQTT → validar → dashboard (gauges + histórico)",
        f"El ESP32 pide los datos por el Monitor Serie y publica el JSON en {T}/datos.\n"
        "Los inject simulan el ESP32 para probar sin hardware.", 290, 40)
mqtt_in("l13_mq_datos", f"{T}/datos", f"{T}/datos", "json", 140, 100, [["l13_validar", "l13_dbg_datos"]])
inject("l13_inj_tomate", "Simular ESP32: Tomate", 150, 160, [["l13_validar"]],
       payload=json.dumps({"temp": 31, "hum_amb": 58, "hum_suelo": 22, "cultivo": "Tomate"}), ptype="json")
inject("l13_inj_palta", "Simular ESP32: Palta", 140, 200, [["l13_validar"]],
       payload=json.dumps({"temp": 19, "hum_amb": 88, "hum_suelo": 74, "cultivo": "Palta"}), ptype="json")
debug("l13_dbg_datos", "JSON recibido del ESP32", 410, 60)
fn("l13_validar", "Validar lectura", F_VALIDAR, 400, 160,
   [["l13_g_temp", "l13_chart"], ["l13_g_hamb", "l13_chart"], ["l13_g_hsuelo", "l13_chart"],
    ["l13_txt_cultivo"], ["l13_lo_val"]])
add(id="l13_g_temp", type="ui_gauge", name="Temperatura", group=G_SENS, order=1, width="3", height="3",
    gtype="gage", title="Temperatura", label="°C", format="{{value}}", min=0, max="50",
    colors=["#00b500", "#e6e600", "#ca3838"], seg1="25", seg2="32", diff=False, className="", x=650, y=100, wires=[])
add(id="l13_g_hamb", type="ui_gauge", name="Humedad ambiental", group=G_SENS, order=2, width="3", height="3",
    gtype="donut", title="Humedad ambiental", label="%", format="{{value}}", min=0, max="100",
    colors=["#ca3838", "#e6e600", "#1f77b4"], seg1="40", seg2="80", diff=False, className="", x=670, y=140, wires=[])
add(id="l13_g_hsuelo", type="ui_gauge", name="Humedad de suelo", group=G_SENS, order=3, width="2", height="3",
    gtype="wave", title="Humedad suelo", label="%", format="{{value}}", min=0, max="100",
    colors=["#ca3838", "#e6e600", "#00b500"], seg1="30", seg2="60", diff=False, className="", x=660, y=180, wires=[])
add(id="l13_chart", type="ui_chart", name="Histórico", group=G_SENS, order=4, width="8", height="4",
    label="Histórico (últimos 30 min)", chartType="line", legend="true", xformat="HH:mm:ss", interpolate="linear",
    nodata="Esperando lecturas del ESP32", dot=True, ymin="0", ymax="100", removeOlder="30",
    removeOlderPoints="", removeOlderUnit="60", cutout=0, useOneColor=False, useUTC=False,
    colors=["#d62728", "#1f77b4", "#2ca02c", "#ff7f0e", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22"],
    outputs=1, useDifferentColor=False, className="", x=880, y=140, wires=[[]])
add(id="l13_txt_cultivo", type="ui_text", name="Cultivo", group=G_SENS, order=5, width="8", height="1",
    label="Cultivo · hora", format="{{msg.payload}}", layout="row-spread", className="", style=False,
    font="", fontSize="", color="#000000", x=650, y=220, wires=[])
link_out("l13_lo_val", "→ Gemini", "l13_li_gemini", 635, 260)

comment("l13_c_ia", "Actividad 1 · Consulta a Gemini (function → HTTP POST generateContent → extraer texto)",
        "Entradas: nueva lectura del ESP32, botón del dashboard, /recomendacion de Telegram y la página web.", 400, 340)
add(id="l13_btn_ia", type="ui_button", name="Consultar Gemini", group=G_IA, order=1, width="8", height="1",
    passthru=False, label="🤖 Consultar recomendación IA", tooltip="Usa la última lectura del ESP32", color="",
    bgcolor="#1b5e20", className="", icon="", payload="", payloadType="date", topic="", topicType="str",
    x=160, y=440, wires=[["l13_gemini"]])
fn("l13_gemini", "Construir petición Gemini", F_GEMINI, 380, 420, [["l13_http_gemini"], ["l13_switch_web_err"]])
http_req("l13_http_gemini", "POST Gemini generateContent", 650, 400, [["l13_extraer"]])
fn("l13_extraer", "Extraer recomendación", F_EXTRAER, 900, 400,
   [["l13_ui_reco", "l13_dbg_reco"], ["l13_lo_tg"], ["l13_mq_ia"], ["l13_lo_web1"]])
add(id="l13_switch_web_err", type="switch", name="¿vino de la web?", property="res", propertyType="msg",
    rules=[{"t": "nnull"}], checkall="true", repair=False, outputs=1, x=640, y=460, wires=[["l13_lo_web2"]])
link_out("l13_lo_web2", "→ web (error)", "l13_li_web", 795, 460)
debug("l13_dbg_reco", "Recomendación Gemini", 1170, 360)
add(id="l13_ui_reco", type="ui_template", name="Recomendación", group=G_IA, order=2, width="8", height="6",
    format=UI_RECO, storeOutMessages=True, fwdInMessages=False, resendOnRefresh=True, templateScope="local",
    className="", x=1160, y=400, wires=[[]])
link_out("l13_lo_tg", "→ Telegram", "l13_li_tg", 1105, 440)
mqtt_out("l13_mq_ia", f"{T}/ia → ESP32", 1180, 480, topic=f"{T}/ia")
link_out("l13_lo_web1", "→ web", "l13_li_web", 1105, 520)

comment("l13_c_prompt", "Actividad 1 · Endpoint GET /prompt (http in + template): el prompt exacto enviado a Gemini", "", 400, 580)
http_in("l13_in_prompt", "GET /prompt", "/prompt", "get", 120, 620, [["l13_fn_prompt"]])
fn("l13_fn_prompt", "Último prompt", F_PROMPT, 310, 620, [["l13_tpl_prompt"]])
template("l13_tpl_prompt", "Vista del prompt", HTML_PROMPT, 500, 620, [["l13_resp_prompt"]])
http_resp("l13_resp_prompt", "HTML", 670, 620, {"content-type": "text/html; charset=utf-8"})

comment("l13_c_ctrl", "Actividad 1 · Dashboard: botones de ventilación (LED) y riego (servo) + confirmación del ESP32", "", 410, 680)
add(id="l13_btn_led", type="ui_button", name="Ventilación", group=G_CTRL, order=1, width="3", height="2",
    passthru=False, label="💨 Ventilación", tooltip="Enciende / apaga el LED de ventilación", color="",
    bgcolor="#0277bd", className="", icon="", payload="TOGGLE", payloadType="str", topic="led", topicType="str",
    x=130, y=720, wires=[["l13_fn_boton"]])
add(id="l13_btn_servo", type="ui_button", name="Riego", group=G_CTRL, order=2, width="3", height="2",
    passthru=False, label="💧 Riego", tooltip="Abre / cierra la válvula de riego", color="",
    bgcolor="#2e7d32", className="", icon="", payload="TOGGLE", payloadType="str", topic="servo", topicType="str",
    x=110, y=760, wires=[["l13_fn_boton"]])
fn("l13_fn_boton", "Orden al ESP32", F_BOTON, 320, 740, [["l13_mq_orden"]])
mqtt_out("l13_mq_orden", "led / servo → ESP32", 560, 740)
mqtt_in("l13_mq_estado", f"{T}/+ (estado y status)", f"{T}/+", "auto-detect", 160, 820, [["l13_sw_estado"]])
add(id="l13_sw_estado", type="switch", name="estado | status", property="topic", propertyType="msg",
    rules=[{"t": "regex", "v": "/(estado|status)$", "vt": "str", "case": False}], checkall="true", repair=False,
    outputs=1, x=420, y=820, wires=[["l13_fn_estado"]])
fn("l13_fn_estado", "Estado de actuadores", F_ESTADO_ACT, 630, 820, [["l13_txt_estado"]])
add(id="l13_txt_estado", type="ui_text", name="Estado", group=G_CTRL, order=3, width="6", height="2",
    label="Confirmado por el ESP32:", format="{{msg.payload}}", layout="col-center", className="", style=False,
    font="", fontSize="", color="#000000", x=850, y=820, wires=[])

# --- Actividad 2: Telegram --------------------------------------------------------------------
comment("l13_c2", "Actividad 2 · Telegram: recomendación de Gemini al chat + telecontrol del servo",
        "HTTP request a https://api.telegram.org/bot<TOKEN>/... (sin paquetes extra).\n"
        "getUpdates cada 2 s lee los comandos /abrir_servo, /cerrar_servo, /estado, /recomendacion.", 370, 880)
inject("l13_inj_tg", "cada 2 s", 110, 920, [["l13_tg_poll"]], repeat="2", once=True)
fn("l13_tg_poll", "getUpdates", F_TG_POLL, 270, 920, [["l13_http_tg_poll"]])
http_req("l13_http_tg_poll", "GET getUpdates", 440, 920, [["l13_tg_cmd"]])
fn("l13_tg_cmd", "Interpretar comandos", F_TG_CMD, 660, 920,
   [["l13_mq_orden_tg", "l13_dbg_tg_cmd"], ["l13_tg_send"], ["l13_lo_tg_gem"]])
mqtt_out("l13_mq_orden_tg", "servo / led → ESP32", 920, 880)
debug("l13_dbg_tg_cmd", "Orden desde Telegram", 1150, 880)
link_out("l13_lo_tg_gem", "→ Gemini", "l13_li_gemini", 875, 1000)
fn("l13_tg_send", "sendMessage", F_TG_SEND, 920, 960, [["l13_http_tg_send"]])
http_req("l13_http_tg_send", "POST sendMessage", 1110, 960, [["l13_tg_result"]])
fn("l13_tg_result", "Resultado Telegram", F_TG_RESULT, 1310, 960, [[]])

# --- Actividad 3: página web personalizada ----------------------------------------------------
comment("l13_c3", "Actividad 3 · Página web /agro (template) + API con fetch: recomendación IA y servo", "", 370, 1060)
http_in("l13_in_agro", "GET /agro", "/agro", "get", 110, 1100, [["l13_tpl_agro"]])
template("l13_tpl_agro", "Página Agro-IoT", HTML_AGRO, 310, 1100, [["l13_resp_agro"]], syntax="plain")
http_resp("l13_resp_agro", "HTML", 490, 1100, {"content-type": "text/html; charset=utf-8"})
http_in("l13_in_estado", "GET /api/agro/estado", "/api/agro/estado", "get", 150, 1150, [["l13_fn_api_estado"]])
fn("l13_fn_api_estado", "Estado (JSON)", F_API_ESTADO, 380, 1150, [["l13_resp_api"]])
http_in("l13_in_reco", "POST /api/agro/recomendacion", "/api/agro/recomendacion", "post", 180, 1200, [["l13_lo_web_gem"]])
link_out("l13_lo_web_gem", "→ Gemini", "l13_li_gemini", 415, 1200)
http_in("l13_in_servo", "POST /api/agro/servo", "/api/agro/servo", "post", 150, 1260, [["l13_fn_actuar"]])
http_in("l13_in_vent", "POST /api/agro/ventilacion", "/api/agro/ventilacion", "post", 170, 1300, [["l13_fn_actuar"]])
fn("l13_fn_actuar", "Orden desde la web", F_API_ACTUAR, 420, 1280, [["l13_mq_orden_web"], ["l13_resp_api"]])
mqtt_out("l13_mq_orden_web", "servo / led → ESP32", 680, 1300)
http_resp("l13_resp_api", "Respuesta JSON", 920, 1200, {"content-type": "application/json; charset=utf-8",
                                                       "cache-control": "no-store"})

for n in nodes:   # orden estable para que el diff en Git sea legible
    if n.get("type") == "tab":
        n.setdefault("env", [])

out = AQUI / "flows" / f"flows-lab13-{U}.json"
out.write_text(json.dumps(nodes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"{out.relative_to(AQUI)}: {len(nodes)} nodos")
