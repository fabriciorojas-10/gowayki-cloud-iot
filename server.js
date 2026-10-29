const express = require('express');
const session = require('express-session');
const mqtt = require('mqtt');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'GoWayki_Cloud_Secret_2026',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) {
    return next();
  }
  res.redirect('/login');
}

let iotState = { 
  potenciometro: 0, 
  ledState: 'OFF',
  espStatus: 'OFFLINE',
  lastSeen: 'Sin conexión'
};

// Conexión interna del backend al Broker MQTT
const mqttClient = mqtt.connect('mqtt://127.0.0.1:1883', {
  username: 'sebastian_r',
  password: '101301',
  keepalive: 15
});

mqttClient.on('connect', () => {
  console.log('[MQTT] Conectado al broker');
  mqttClient.subscribe('casa/potenciometro');
  mqttClient.subscribe('casa/status');
});

mqttClient.on('message', (topic, message) => {
  const msgStr = message.toString();
  const now = new Date().toLocaleTimeString('es-PE');
  if (topic === 'casa/potenciometro') {
    iotState.potenciometro = msgStr;
    iotState.lastSeen = now;
  } else if (topic === 'casa/status') {
    iotState.espStatus = msgStr;
    iotState.lastSeen = now;
  }
});

app.get('/login', (req, res) => {
  if (req.session && req.session.authenticated) {
    return res.redirect('/');
  }
  res.render('login', { error: null });
});

// Autenticación estricta para el Dashboard Web
app.post('/login', (req, res) => {
  const user = (req.body.username || '').trim();
  const pass = (req.body.password || '').trim();

  if (user === 'sebastian_admin' && pass === 'Sheepstiller10') {
    req.session.authenticated = true;
    req.session.user = user;
    console.log(`[LOGIN SUCCESS] Acceso autorizado para ${user}`);
    return res.redirect('/');
  }

  console.warn(`[LOGIN FAIL] Intento no autorizado con usuario: "${user}"`);
  res.render('login', { error: 'Credenciales inválidas. Acceso denegado.' });
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

app.get('/', requireAuth, (req, res) => {
  res.render('index', { data: iotState, user: req.session.user });
});

app.get('/api/sensor', requireAuth, (req, res) => {
  res.json(iotState);
});

app.post('/api/control', requireAuth, (req, res) => {
  const { state } = req.body;
  if (state === 'ON' || state === 'OFF') {
    mqttClient.publish('casa/led', state);
    iotState.ledState = state;
    res.json({ success: true, state });
  } else {
    res.status(400).json({ error: 'Estado invalido' });
  }
});

app.listen(PORT, () => console.log(`[HTTP] Servidor listo en puerto ${PORT}`));
