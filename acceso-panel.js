// Quién puede entrar al panel y qué puede hacer.
//
// El login del panel valida contra Mosquitto, así que cualquier cuenta del bróker podría entrar.
// - bloqueado  (PANEL_SIN_ACCESO, por defecto la Raspberry): cuentas de dispositivos; no entran.
// - invitado   (PANEL_INVITADOS, por defecto profe-demo): ve todo y puede prender/apagar luces,
//              pero NO reiniciar ni desvincular la Pi, crear códigos, cambiar tablets, publicar en
//              cualquier tópico ni compilar/cargar firmware. Se controla aquí, en el servidor.
// - integrante (el resto): todo, como antes.
const SIN_ACCESO = 'paradero-pi,gowayki-pi,gowayki-iot';
const INVITADOS = 'profe-demo';

const lista = (valor) => new Set(String(valor).split(',').map((u) => u.trim().toLowerCase()).filter(Boolean));
const normal = (u) => String(u || '').trim().toLowerCase();

function rolDe(usuario, env = process.env) {
  const u = normal(usuario);
  if (lista(env.PANEL_SIN_ACCESO ?? SIN_ACCESO).has(u)) return 'bloqueado';
  if (lista(env.PANEL_INVITADOS ?? INVITADOS).has(u)) return 'invitado';
  return 'integrante';
}

function puedeEntrarAlPanel(usuario, env = process.env) {
  return rolDe(usuario, env) !== 'bloqueado';
}

// Lo único que un invitado puede cambiar (además de mirar con GET)
const PERMITIDO_INVITADO = [
  /^\/api\/pd\/pines\/\d+\/cambiar$/,                 // prender / apagar un LED de la Raspberry
  /^\/api\/pd\/dispositivos\/\d+\/automatizacion$/,   // modo automático, brillos, espera
  /^\/api\/(control|brillo)$/,                        // LED del ESP32 de laboratorio
  /^\/api\/(subscribe|unsubscribe)$/,                 // ver tópicos en la consola MQTT
];

function permitidoParaInvitado(method, ruta) {
  if (method === 'GET' || method === 'HEAD') return true;
  if (method !== 'POST' || /[?#]|\.\./.test(ruta)) return false;
  return PERMITIDO_INVITADO.some((re) => re.test(ruta));
}

function guardiaPanel(env = process.env) {
  return (req, res, next) => {
    const usuario = req.session && req.session.user;
    if (!usuario || rolDe(usuario, env) !== 'invitado' || permitidoParaInvitado(req.method, req.path)) return next();
    console.warn(`[INVITADO] ${usuario} bloqueado en ${req.method} ${req.path}`);
    return res.status(403).json({ error: 'Cuenta de invitado: puedes mirar y controlar las luces, pero esta acción no está permitida.' });
  };
}

function cabecerasSeguras() {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
    next();
  };
}

module.exports = { rolDe, puedeEntrarAlPanel, permitidoParaInvitado, guardiaPanel, cabecerasSeguras };
