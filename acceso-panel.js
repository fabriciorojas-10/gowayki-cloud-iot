// Cuentas MQTT que NO pueden entrar al panel web.
// El login del panel valida contra Mosquitto, así que cualquier cuenta del bróker podría entrar
// y, desde el panel, reiniciar la Raspberry o cambiar las tablets. Las cuentas de dispositivos y
// las de demostración (como la del profesor) solo deben usar MQTT, con permisos limitados por la ACL.
const POR_DEFECTO = 'paradero-pi,profe-demo';

function cuentasSinPanel(env = process.env) {
  return new Set((env.PANEL_SIN_ACCESO ?? POR_DEFECTO).split(',').map((u) => u.trim().toLowerCase()).filter(Boolean));
}

function puedeEntrarAlPanel(usuario, env = process.env) {
  return !cuentasSinPanel(env).has(String(usuario || '').trim().toLowerCase());
}

module.exports = { puedeEntrarAlPanel, cuentasSinPanel };
