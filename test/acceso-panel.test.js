const test = require('node:test');
const assert = require('node:assert');
const { rolDe, puedeEntrarAlPanel, permitidoParaInvitado, guardiaPanel, cabecerasSeguras } = require('../acceso-panel');

test('la cuenta de la Raspberry no entra al panel; el profe entra como invitado', () => {
  assert.equal(rolDe('paradero-pi', {}), 'bloqueado');
  assert.equal(rolDe('gowayki-pi', {}), 'bloqueado', 'cuenta MQTT del agente antiguo de la Pi');
  assert.equal(rolDe('gowayki-iot', {}), 'bloqueado', 'cuenta de servicio de /iot');
  assert.equal(puedeEntrarAlPanel('paradero-pi', {}), false);
  assert.equal(rolDe('profe-demo', {}), 'invitado');
  assert.equal(rolDe(' Profe-Demo ', {}), 'invitado');
  assert.equal(puedeEntrarAlPanel('profe-demo', {}), true);
  assert.equal(rolDe('sebastian', {}), 'integrante');
});

test('las listas se cambian con PANEL_SIN_ACCESO y PANEL_INVITADOS', () => {
  const env = { PANEL_SIN_ACCESO: 'otro', PANEL_INVITADOS: 'jurado, profe2' };
  assert.equal(rolDe('jurado', env), 'invitado');
  assert.equal(rolDe('profe2', env), 'invitado');
  assert.equal(rolDe('otro', env), 'bloqueado');
  assert.equal(rolDe('profe-demo', env), 'integrante');
});

test('el invitado puede mirar todo y prender o apagar luces', () => {
  for (const [m, ruta] of [
    ['GET', '/api/pd/estado'], ['GET', '/api/pd/tablets'], ['GET', '/api/sensor'],
    ['POST', '/api/pd/pines/12/cambiar'], ['POST', '/api/pd/dispositivos/3/automatizacion'],
    ['POST', '/api/control'], ['POST', '/api/brillo'], ['POST', '/api/subscribe'], ['POST', '/api/unsubscribe'],
  ]) assert.equal(permitidoParaInvitado(m, ruta), true, `${m} ${ruta}`);
});

test('el invitado no puede hacer nada peligroso', () => {
  for (const [m, ruta] of [
    ['POST', '/api/pd/dispositivos/3/comando'],               // reiniciar / desvincular la Pi
    ['POST', '/api/pd/dispositivos/3/codigo'],                // código de vinculación
    ['POST', '/api/pd/dispositivos/3/plantilla-paradero-smart'],
    ['POST', '/api/pd/pines'], ['DELETE', '/api/pd/pines/12'],
    ['POST', '/api/pd/tablets/abc/recargar'], ['POST', '/api/pd/tablets/abc/paradero'],
    ['POST', '/api/publish'],                                 // publicar en cualquier tópico
    ['POST', '/api/arduino/compile'], ['PUT', '/api/arduino/sketch'], ['POST', '/api/arduino/ota'],
    ['POST', '/api/escena'], ['POST', '/api/perilla'], ['POST', '/api/gas-auto'],
    ['POST', '/api/pd/pines/12/cambiar/../../dispositivos/3/comando'],
    ['POST', '/api/pd/pines/12/cambiar?x=1/comando'],
  ]) assert.equal(permitidoParaInvitado(m, ruta), false, `${m} ${ruta}`);
});

function probarGuardia(usuario, method, path) {
  let estado = 200; let cuerpo = null; let siguio = false;
  const req = { method, path, session: usuario ? { user: usuario } : {} };
  const res = { status(s) { estado = s; return this; }, json(b) { cuerpo = b; return this; } };
  guardiaPanel({})(req, res, () => { siguio = true; });
  return { estado, cuerpo, siguio };
}

test('la guardia corta al invitado con 403 y deja pasar a los integrantes', () => {
  const r = probarGuardia('profe-demo', 'POST', '/api/pd/dispositivos/3/comando');
  assert.equal(r.siguio, false);
  assert.equal(r.estado, 403);
  assert.match(r.cuerpo.error, /invitado/i);
  assert.equal(probarGuardia('profe-demo', 'POST', '/api/pd/pines/1/cambiar').siguio, true);
  assert.equal(probarGuardia('sebastian', 'POST', '/api/pd/dispositivos/3/comando').siguio, true);
  assert.equal(probarGuardia(null, 'POST', '/api/pd/dispositivos/3/comando').siguio, true, 'sin sesión decide requireAuth (401)');
});

test('cabeceras de seguridad en todas las respuestas', () => {
  const puestas = {};
  const res = { setHeader(k, v) { puestas[k.toLowerCase()] = v; } };
  let siguio = false;
  cabecerasSeguras()({ secure: true }, res, () => { siguio = true; });
  assert.equal(siguio, true);
  assert.equal(puestas['x-content-type-options'], 'nosniff');
  assert.equal(puestas['x-frame-options'], 'DENY');
  assert.equal(puestas['referrer-policy'], 'same-origin');
  assert.match(puestas['strict-transport-security'], /max-age=\d+/);
});
