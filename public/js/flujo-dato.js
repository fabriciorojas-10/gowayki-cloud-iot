// "El viaje del dato": decide qué pasó entre dos lecturas del estado de la Raspberry.
// Se usa en el navegador (window.FlujoDato) y en las pruebas de Node (module.exports).
(function (raiz) {
  // Lecturas de los PIR que vinieron en el latido: { '17': true, '27': false }
  function pirsDe(pi) {
    const pres = (pi && pi.info && pi.info.presencia) || {};
    if (pres.pir && Object.keys(pres.pir).length) return { ...pres.pir };
    // Modo manual: el agente no manda presencia; se usan las lecturas de los pines de entrada
    const pirs = {};
    for (const p of (pi && pi.pines) || []) if (p.modo === 'entrada') pirs[String(p.gpio_bcm)] = p.estado === '1';
    return pirs;
  }

  const hayMovimiento = (pirs) => Object.values(pirs).some(Boolean);

  // null = no llegó un latido nuevo. Si llegó: { tipo, hora, pir, hayGente, brillo }
  //   tipo: 'movimiento' (alguien apareció) · 'vacio' (se fue la gente) · 'latido' (sin cambios)
  function eventoDe(anterior, pi) {
    if (!pi || !pi.ultimo_latido || !pi.en_linea) return null;
    if (anterior && anterior.ultimo_latido === pi.ultimo_latido) return null;
    const pres = (pi.info && pi.info.presencia) || {};
    const pir = pirsDe(pi);
    const antes = anterior ? hayMovimiento(pirsDe(anterior)) : false;
    const ahora = hayMovimiento(pir);
    const genteAntes = anterior ? !!(((anterior.info || {}).presencia || {}).hay_gente) : false;
    const gente = pres.hay_gente != null ? !!pres.hay_gente : ahora;
    let tipo = 'latido';
    if (ahora && !antes) tipo = 'movimiento';
    else if (genteAntes && !gente) tipo = 'vacio';
    return { tipo, hora: pi.ultimo_latido, pir, hayGente: gente, brillo: pres.brillo ?? null };
  }

  const api = { eventoDe, pirsDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.FlujoDato = api;
})(typeof window !== 'undefined' ? window : globalThis);
