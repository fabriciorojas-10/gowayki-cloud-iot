const test = require('node:test');
const assert = require('node:assert');
const { eventoDe } = require('../public/js/flujo-dato');

const pi = (latido, pir, extra = {}) => ({
  en_linea: true, ultimo_latido: latido, pines: [],
  info: { presencia: { modo: 'auto', pir, hay_gente: Object.values(pir).some(Boolean), brillo: 15, ...extra } },
});

test('sin latido nuevo no hay evento (no se anima nada)', () => {
  const a = pi('2026-12-02T10:00:00Z', { 17: false, 27: false });
  assert.equal(eventoDe(a, a), null);
});

test('un latido nuevo sin cambios es un "latido"', () => {
  const a = pi('2026-12-02T10:00:00Z', { 17: false, 27: false });
  const b = pi('2026-12-02T10:00:03Z', { 17: false, 27: false });
  const e = eventoDe(a, b);
  assert.equal(e.tipo, 'latido');
  assert.equal(e.hora, '2026-12-02T10:00:03Z');
});

test('cuando un PIR pasa a movimiento es "movimiento", con el dato del sensor', () => {
  const a = pi('2026-12-02T10:00:00Z', { 17: false, 27: false });
  const b = pi('2026-12-02T10:00:01Z', { 17: true, 27: false }, { brillo: 100 });
  const e = eventoDe(a, b);
  assert.equal(e.tipo, 'movimiento');
  assert.deepEqual(e.pir, { 17: true, 27: false });
  assert.equal(e.hayGente, true);
  assert.equal(e.brillo, 100);
});

test('si sigue habiendo movimiento no se repite el aviso', () => {
  const a = pi('2026-12-02T10:00:01Z', { 17: true, 27: false });
  const b = pi('2026-12-02T10:00:04Z', { 17: true, 27: true });
  assert.equal(eventoDe(a, b).tipo, 'latido');
});

test('cuando se va la gente es "vacio"', () => {
  const a = pi('2026-12-02T10:00:04Z', { 17: false, 27: false }, { hay_gente: true });
  const b = pi('2026-12-02T10:00:34Z', { 17: false, 27: false }, { hay_gente: false, brillo: 15 });
  assert.equal(eventoDe(a, b).tipo, 'vacio');
});

test('Raspberry sin conexión: no hay evento', () => {
  const b = { ...pi('2026-12-02T10:00:03Z', { 17: true }), en_linea: false };
  assert.equal(eventoDe(null, b), null);
});

test('en modo manual usa las lecturas de los pines de entrada', () => {
  const a = { en_linea: true, ultimo_latido: 't1', info: {}, pines: [{ modo: 'entrada', gpio_bcm: 17, estado: '0' }] };
  const b = { en_linea: true, ultimo_latido: 't2', info: {}, pines: [{ modo: 'entrada', gpio_bcm: 17, estado: '1' }] };
  assert.equal(eventoDe(a, b).tipo, 'movimiento');
});
