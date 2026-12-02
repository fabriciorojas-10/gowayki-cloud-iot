const test = require('node:test');
const assert = require('node:assert');
const { puedeEntrarAlPanel } = require('../acceso-panel');

test('la cuenta de la Raspberry y la del profe no entran al panel por defecto', () => {
  assert.equal(puedeEntrarAlPanel('paradero-pi', {}), false);
  assert.equal(puedeEntrarAlPanel('profe-demo', {}), false);
  assert.equal(puedeEntrarAlPanel(' Profe-Demo ', {}), false);
});

test('los integrantes sí entran', () => {
  assert.equal(puedeEntrarAlPanel('sebastian', {}), true);
});

test('la lista se puede cambiar con PANEL_SIN_ACCESO', () => {
  const env = { PANEL_SIN_ACCESO: 'invitado, otro' };
  assert.equal(puedeEntrarAlPanel('invitado', env), false);
  assert.equal(puedeEntrarAlPanel('profe-demo', env), true);
});
