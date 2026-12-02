const http = require('http');
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const session = require('express-session');
const mqtt = require('mqtt');
const { Server } = require('socket.io');
const arduinoIde = require('./arduino-ide');
const paraderoPanel = require('./paradero-panel');
const tabletsIot = require('./tablets-iot');
const { puedeEntrarAlPanel, guardiaPanel, cabecerasSeguras, rolDe } = require('./acceso-panel');

// Variables de entorno desde .env (Node 20.12+). Sin .env se usan los valores por defecto.
if (typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* sin .env */ }
}

const PORT = Number(process.env.PORT) || 3000;
const MQTT_URL = process.env.MQTT_URL || 'mqtts://172-214-154-175.sslip.io:8883';
const MQTT_REJECT_UNAUTHORIZED = process.env.MQTT_REJECT_UNAUTHORIZED !== 'false';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const IDLE_MINUTES = Number(process.env.IDLE_MINUTES) || 30;

// Tópicos del sistema (firmware ESP32)
const T = {
  pot: 'casa/potenciometro',
  humo: 'casa/humo',
  status: 'casa/status',
  alumno: 'casa/alumno',
  mensaje: 'casa/mensaje',
  ota: 'casa/ota',
  otaEstado: 'casa/ota/estado',
  version: 'casa/version',
  wifi: 'casa/wifi',
  rssi: 'casa/wifi/rssi',
  ip: 'casa/ip',
  escena: 'casa/escena',
  escenaEstado: 'casa/escena/estado',
  perilla: 'casa/perilla',
  perillaEstado: 'casa/perilla/estado',
  gasAuto: 'casa/gas/auto',
  gasAutoEstado: 'casa/gas/auto/estado',
  gasAlarma: 'casa/gas/alarma'
};
// LEDs del ESP32: orden en casa/ledN y confirmación del ESP32 en casa/ledN/estado
// pwm: brillo regulable 0-100 % en casa/ledN/brillo (un relé iría con pwm: false, solo ON/OFF)
const LEDS = [
  { n: 1, gpio: 23, topic: 'casa/led', pwm: true },
  { n: 2, gpio: 22, topic: 'casa/led2', pwm: true },
  { n: 3, gpio: 21, topic: 'casa/led3', pwm: true },
  { n: 4, gpio: 19, topic: 'casa/led4', pwm: true },
  { n: 5, gpio: 18, topic: 'casa/led5', pwm: true }
].map((l) => ({ ...l, estado: `${l.topic}/estado`, brillo: `${l.topic}/brillo`, brilloEstado: `${l.topic}/brillo/estado` }));
const LEDS_PWM = LEDS.filter((l) => l.pwm);
const LED_ORDENES = [...LEDS.map((l) => l.topic), ...LEDS_PWM.map((l) => l.brillo)];
const SYSTEM_TOPICS = [...LEDS_PWM.flatMap((l) => [l.brillo, l.brilloEstado]), T.pot, T.humo, T.status, T.alumno, T.otaEstado, T.version, T.wifi, T.rssi, T.ip, T.escenaEstado, T.perillaEstado, T.gasAutoEstado, T.gasAlarma, ...LEDS.flatMap((l) => [l.topic, l.estado])];
const DEFAULT_CONSOLE_TOPICS = [T.mensaje, 'casa/uart', 'grupo/#'];

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cabecerasSeguras());
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => { req.body = req.body || {}; next(); });
app.use(express.static(path.join(__dirname, 'public')));
// Tipografías (Inter y JetBrains Mono) servidas desde node_modules, sin depender de Google Fonts
for (const f of ['inter', 'jetbrains-mono']) {
  app.use(`/vendor/fuentes/${f}`, express.static(path.join(__dirname, 'node_modules', '@fontsource-variable', f, 'files'), { maxAge: '30d', immutable: true }));
}

const sessionMiddleware = session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 8 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax', secure: 'auto' }
});
app.use(sessionMiddleware);
app.use(guardiaPanel()); // cuentas de invitado: solo mirar y controlar luces
io.engine.use(sessionMiddleware);

// Una conexión MQTT por sesión: cada integrante entra al bróker con SU usuario,
// así el mosquitto.log muestra quién se conectó.
const links = new Map(); // sessionID -> { client, user, state, topics, sockets, lastActive }

function now() {
  return new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima' });
}

// Coincidencia de tópicos MQTT con comodines + y #
function topicMatches(filter, topic) {
  const f = filter.split('/');
  const t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

function validFilter(topic) {
  if (!topic || topic.length > 200) return false;
  const parts = topic.split('/');
  return parts.every((p, i) =>
    (p === '#' && i === parts.length - 1) || p === '+' || !/[#+]/.test(p));
}

function emptyState() {
  return {
    potenciometro: 0,
    humo: 0,
    leds: Object.fromEntries(LEDS.map((l) => [l.n, { state: 'OFF', confirmado: false, brillo: 100, brilloConfirmado: false }])),
    espStatus: 'OFFLINE',
    alumno: '—',
    version: '—',
    wifi: '—',
    rssi: null,
    ip: '—',
    escena: 'off',
    perilla: 'off',
    gasAuto: { on: false, umbral: null },
    gasAlarma: 'OFF',
    lastSeen: 'Sin datos'
  };
}

function connectBroker(username, password) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(MQTT_URL, {
      username,
      password,
      clientId: `web-${username}-${crypto.randomBytes(3).toString('hex')}`,
      keepalive: 30,
      connectTimeout: 8000,
      reconnectPeriod: 0,
      rejectUnauthorized: MQTT_REJECT_UNAUTHORIZED
    });
    const fail = (msg) => { client.end(true); reject(new Error(msg)); };
    const timer = setTimeout(() => fail('El bróker no respondió a tiempo.'), 10000);

    client.once('connect', () => {
      clearTimeout(timer);
      client.removeAllListeners('error');
      client.options.reconnectPeriod = 3000;
      resolve(client);
    });
    client.once('error', (err) => {
      clearTimeout(timer);
      if (err.code === 4 || err.code === 5 || err.code === 134 || err.code === 135) {
        fail('Usuario o clave MQTT incorrectos. Acceso denegado por el bróker.');
      } else {
        fail(`No se pudo conectar al bróker: ${err.message}`);
      }
    });
  });
}

function createLink(sid, user, client) {
  const link = {
    client,
    user,
    state: emptyState(),
    topics: [...DEFAULT_CONSOLE_TOPICS],
    sockets: 0,
    lastActive: Date.now()
  };
  links.set(sid, link);

  const room = io.to(sid);
  client.subscribe([...SYSTEM_TOPICS, ...link.topics]);
  client.on('connect', () => room.emit('broker', { connected: true }));
  client.on('close', () => room.emit('broker', { connected: false }));
  client.on('error', (err) => console.warn(`[MQTT ${user}] ${err.message}`));

  client.on('message', (topic, payload, packet) => {
    const message = payload.toString();
    const s = link.state;
    let changed = true;

    if (topic === T.pot) s.potenciometro = Math.max(0, Math.min(100, Number(message) || 0));
    else if (topic === T.humo) s.humo = Number(message) || 0;
    else if (LEDS_PWM.some((l) => l.brillo === topic || l.brilloEstado === topic)) {
      const l = LEDS_PWM.find((x) => x.brillo === topic || x.brilloEstado === topic);
      const pct = /^\d{1,3}$/.test(message) ? Number(message) : NaN;
      if (pct >= 0 && pct <= 100) Object.assign(s.leds[l.n], { brillo: pct, brilloConfirmado: topic === l.brilloEstado });
      else changed = false;
    } else if (LEDS.some((l) => l.topic === topic || l.estado === topic)) {
      const l = LEDS.find((x) => x.topic === topic || x.estado === topic);
      if (message === 'ON' || message === 'OFF') Object.assign(s.leds[l.n], { state: message, confirmado: topic === l.estado });
      else changed = false;
    } else if (topic === T.status) s.espStatus = message;
    else if (topic === T.alumno) s.alumno = message;
    else if (topic === T.version) s.version = message;
    else if (topic === T.wifi) s.wifi = message.slice(0, 32);
    else if (topic === T.rssi) { const r = Number(message); if (Number.isFinite(r)) s.rssi = Math.round(r); else changed = false; }
    else if (topic === T.ip) s.ip = message.slice(0, 45);
    else if (topic === T.escenaEstado) s.escena = message === 'fiesta' ? 'fiesta' : 'off';
    else if (topic === T.perillaEstado) s.perilla = message === 'on' ? 'on' : 'off';
    else if (topic === T.gasAutoEstado) {
      const m = /^on:(\d{2,4})$/.exec(message);
      s.gasAuto = m ? { on: true, umbral: Number(m[1]) } : { on: false, umbral: s.gasAuto.umbral };
    } else if (topic === T.gasAlarma) s.gasAlarma = message === 'ON' ? 'ON' : 'OFF';
    else if (topic === T.otaEstado) {
      changed = false;
      if (!packet.retain) room.emit('ide:device', { message, time: now() });
    } else changed = false;

    if (changed) {
      if (!packet.retain && !LED_ORDENES.includes(topic)) s.lastSeen = now();
      room.emit('state', s);
    }

    if (link.topics.some((f) => topicMatches(f, topic))) {
      room.emit('log', { dir: 'IN', topic, message, time: now(), retained: packet.retain });
    }
  });

  return link;
}

function dropLink(sid) {
  const link = links.get(sid);
  if (!link) return;
  link.client.end(true);
  links.delete(sid);
  console.log(`[MQTT] Conexión cerrada para ${link.user}`);
}

// Cierra conexiones MQTT de sesiones abandonadas
setInterval(() => {
  const limit = Date.now() - IDLE_MINUTES * 60 * 1000;
  for (const [sid, link] of links) {
    if (link.sockets === 0 && link.lastActive < limit) dropLink(sid);
  }
}, 60 * 1000).unref();

// Espacio propio por integrante: sharon.<dominio> solo admite al usuario sharon.
const ESPACIOS = (process.env.ESPACIOS || 'sebastian,nicolas,leonardo,avril,sharon').split(',').map((u) => u.trim());
function espacioDe(req) {
  const sub = String(req.hostname || '').split('.')[0].toLowerCase();
  return ESPACIOS.includes(sub) ? sub : null;
}

function requireAuth(req, res, next) {
  const link = req.session && req.session.user && links.get(req.sessionID);
  if (link) {
    link.lastActive = Date.now();
    req.link = link;
    return next();
  }
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Sesión expirada' });
  req.session.destroy(() => res.redirect('/login'));
}

// Límite de intentos fallidos de login: 5 por usuario e IP; luego espera 1 minuto.
const LOGIN_MAX_FALLOS = 5;
const LOGIN_BLOQUEO_MS = 60 * 1000;
const fallosLogin = new Map(); // "ip|usuario" -> { n, hasta }
function claveLogin(req, user) { return `${req.ip}|${user.toLowerCase()}`; }
function loginBloqueado(clave) {
  const f = fallosLogin.get(clave);
  if (!f || !f.hasta) return 0;
  const resta = f.hasta - Date.now();
  if (resta <= 0) { fallosLogin.delete(clave); return 0; }
  return Math.ceil(resta / 1000);
}
function registrarFallo(clave) {
  const f = fallosLogin.get(clave) || { n: 0, hasta: 0 };
  f.n += 1;
  if (f.n >= LOGIN_MAX_FALLOS) { f.hasta = Date.now() + LOGIN_BLOQUEO_MS; f.n = 0; }
  fallosLogin.set(clave, f);
}
setInterval(() => {
  const ahora = Date.now();
  for (const [k, f] of fallosLogin) if (!f.hasta || f.hasta < ahora) fallosLogin.delete(k);
}, 10 * 60 * 1000).unref();

app.get('/login', (req, res) => {
  if (req.session.user && links.has(req.sessionID)) return res.redirect('/');
  res.render('login', { error: null, espacio: espacioDe(req) });
});

// El login valida las credenciales contra el propio Mosquitto
app.post('/login', async (req, res) => {
  const espacio = espacioDe(req);
  const user = (req.body.username || '').trim();
  const pass = req.body.password || '';
  const fallo = (error) => res.render('login', { error, espacio });
  if (!user || !pass) return fallo('Ingresa tu usuario y clave MQTT.');
  if (!puedeEntrarAlPanel(user)) {
    console.warn(`[LOGIN DENEGADO] ${user} es una cuenta solo MQTT (desde ${req.ip})`);
    return fallo('Esta cuenta solo puede usar MQTT; no tiene acceso al panel.');
  }
  if (espacio && user !== espacio) return fallo(`Este es el espacio de ${espacio}. Entra con tu propio subdominio.`);
  const clave = claveLogin(req, user);
  const espera = loginBloqueado(clave);
  if (espera) return fallo(`Demasiados intentos fallidos. Espera ${espera} s y vuelve a intentar.`);

  try {
    const client = await connectBroker(user, pass);
    fallosLogin.delete(clave);
    req.session.regenerate((err) => {
      if (err) { client.end(true); return fallo('Error de sesión.'); }
      req.session.user = user;
      createLink(req.sessionID, user, client);
      console.log(`[LOGIN OK] ${user} conectado al bróker desde ${req.ip} (${req.hostname})`);
      res.redirect('/');
    });
  } catch (err) {
    console.warn(`[LOGIN FAIL] ${user} desde ${req.ip}: ${err.message}`);
    if (/incorrectos/.test(err.message)) registrarFallo(clave);
    fallo(err.message);
  }
});

app.get('/logout', (req, res) => {
  dropLink(req.sessionID);
  req.session.destroy(() => res.redirect('/login'));
});

app.get('/', requireAuth, (req, res) => {
  const broker = new URL(MQTT_URL);
  res.render('index', {
    data: { ...req.link.state, subscribedTopics: req.link.topics },
    leds: LEDS,
    user: req.link.user,
    rol: rolDe(req.link.user),
    host: req.hostname,
    broker: { host: broker.hostname, port: broker.port || (broker.protocol === 'mqtts:' ? 8883 : 1883), tls: broker.protocol === 'mqtts:' }
  });
});

app.get('/api/sensor', requireAuth, (req, res) => {
  res.json({ ...req.link.state, subscribedTopics: req.link.topics, broker: req.link.client.connected });
});

// { state: 'ON'|'OFF', led: 1..5 } (sin led = LED 1, como antes)
app.post('/api/control', requireAuth, (req, res) => {
  const { state } = req.body;
  const l = LEDS.find((x) => x.n === Number(req.body.led || 1));
  if (state !== 'ON' && state !== 'OFF') return res.status(400).json({ error: 'Estado inválido' });
  if (!l) return res.status(400).json({ error: 'LED inválido' });
  const led = l.n;
  const topic = l.topic;
  req.link.client.publish(topic, state, { qos: 1, retain: true }, (err) => {
    if (err) return res.status(502).json({ error: err.message });
    io.to(req.sessionID).emit('log', { dir: 'OUT', topic, message: state, time: now() });
    res.json({ success: true, led, state });
  });
});

// { led: 1..5, brillo: 0..100 } (solo LEDs con PWM)
app.post('/api/brillo', requireAuth, (req, res) => {
  const l = LEDS_PWM.find((x) => x.n === Number(req.body.led));
  const brillo = Number(req.body.brillo);
  if (!l) return res.status(400).json({ error: 'Ese LED no tiene brillo regulable' });
  if (!Number.isInteger(brillo) || brillo < 0 || brillo > 100) return res.status(400).json({ error: 'Brillo inválido (0-100)' });
  req.link.client.publish(l.brillo, String(brillo), { qos: 1, retain: true }, (err) => {
    if (err) return res.status(502).json({ error: err.message });
    io.to(req.sessionID).emit('log', { dir: 'OUT', topic: l.brillo, message: String(brillo), time: now() });
    res.json({ success: true, led: l.n, brillo });
  });
});

// { nombre: 'fiesta' | 'off' }: escena que anima el propio ESP32
app.post('/api/escena', requireAuth, (req, res) => {
  const nombre = String(req.body.nombre || '');
  if (nombre !== 'fiesta' && nombre !== 'off') return res.status(400).json({ error: 'Escena inválida' });
  req.link.client.publish(T.escena, nombre, { qos: 1, retain: false }, (err) => {
    if (err) return res.status(502).json({ error: err.message });
    io.to(req.sessionID).emit('log', { dir: 'OUT', topic: T.escena, message: nombre, time: now() });
    res.json({ success: true, nombre });
  });
});

// Publica una orden de configuración (sin retener) y la registra en la consola de la sesión
function publicarOrden(req, res, topic, message, extra) {
  req.link.client.publish(topic, message, { qos: 1, retain: false }, (err) => {
    if (err) return res.status(502).json({ error: err.message });
    io.to(req.sessionID).emit('log', { dir: 'OUT', topic, message, time: now() });
    res.json({ success: true, ...extra });
  });
}

// { on: true|false }: el potenciómetro controla el brillo de los LEDs
app.post('/api/perilla', requireAuth, (req, res) => {
  const on = req.body.on === true;
  publicarOrden(req, res, T.perilla, on ? 'on' : 'off', { on });
});

// { on: true|false, umbral: 50..4095 }: alarma de gas que resuelve el propio ESP32
app.post('/api/gas-auto', requireAuth, (req, res) => {
  const on = req.body.on === true;
  const umbral = Number(req.body.umbral);
  if (on && (!Number.isInteger(umbral) || umbral < 50 || umbral > 4095)) return res.status(400).json({ error: 'Umbral inválido (50-4095)' });
  publicarOrden(req, res, T.gasAuto, on ? `on:${umbral}` : 'off', { on, umbral: on ? umbral : null });
});

app.post('/api/subscribe', requireAuth, (req, res) => {
  const topic = String(req.body.topic || '').trim();
  if (!validFilter(topic)) return res.status(400).json({ error: 'Tópico inválido' });
  const link = req.link;
  if (link.topics.includes(topic)) return res.json({ success: true, topics: link.topics });

  link.client.subscribe(topic, { qos: 0 }, (err, granted) => {
    if (err) return res.status(502).json({ error: err.message });
    if (granted && granted[0] && granted[0].qos === 128) {
      return res.status(403).json({ error: 'El bróker denegó la suscripción (ACL).' });
    }
    link.topics.push(topic);
    res.json({ success: true, topics: link.topics });
  });
});

app.post('/api/unsubscribe', requireAuth, (req, res) => {
  const topic = String(req.body.topic || '').trim();
  const link = req.link;
  link.topics = link.topics.filter((t) => t !== topic);
  if (!SYSTEM_TOPICS.includes(topic)) link.client.unsubscribe(topic);
  res.json({ success: true, topics: link.topics });
});

app.post('/api/publish', requireAuth, (req, res) => {
  const topic = String(req.body.topic || '').trim();
  const message = String(req.body.message ?? '');
  if (!topic || /[#+]/.test(topic) || topic.length > 200) return res.status(400).json({ error: 'Tópico inválido' });
  if (message.length > 2000) return res.status(400).json({ error: 'Mensaje demasiado largo' });

  req.link.client.publish(topic, message, { qos: 1 }, (err) => {
    if (err) return res.status(502).json({ error: err.message });
    io.to(req.sessionID).emit('log', { dir: 'OUT', topic, message, time: now() });
    res.json({ success: true });
  });
});

// Canal en tiempo real (WebSocket; detrás de NGINX con HTTPS queda como WSS)
io.on('connection', (socket) => {
  const sid = socket.request.sessionID;
  const link = links.get(sid);
  if (!link) {
    socket.emit('expired');
    return socket.disconnect(true);
  }
  socket.join(sid);
  link.sockets++;
  link.lastActive = Date.now();
  socket.emit('state', link.state);
  socket.emit('broker', { connected: link.client.connected });
  socket.on('disconnect', () => {
    link.sockets--;
    link.lastActive = Date.now();
  });
});

// ARDUINO-IDE dentro del panel (compilar y cargar firmware sin Arduino IDE)
arduinoIde({ app, io, requireAuth, baseDir: __dirname, topics: T });

// Pestañas Raspberry Pi y Paradero (datos del backend Django del Paradero Digital)
paraderoPanel({ app, requireAuth });
tabletsIot({ app, requireAuth });

server.listen(PORT, () => {
  console.log(`[HTTP] Servidor listo en puerto ${PORT}`);
  console.log(`[MQTT] Bróker: ${MQTT_URL}`);
});
