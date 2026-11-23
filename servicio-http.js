// Llamadas del panel a otros servicios del servidor (Django del Paradero Digital y /iot de las tablets).
//
// Una consulta (GET) que falla por la red se reintenta UNA vez: gunicorn cierra las conexiones
// inactivas a los 2 s y Node a veces reutiliza una que ya estaba cerrada, lo que antes se veía en el
// panel como "Django no responde" al azar. Las órdenes (POST, PATCH, DELETE) no se reintentan, porque
// podrían ejecutarse dos veces. Tampoco se reintenta si se agotó el tiempo: el servicio está lento,
// no cortado, y reintentar solo duplicaría la espera.

function errorDe(mensaje, status, extra = {}) {
  return Object.assign(new Error(mensaje), { status }, extra);
}

async function pedirJson(url, { method = 'GET', headers = {}, body, timeoutMs = 8000, servicio = 'El servicio' } = {}) {
  const intentos = method === 'GET' ? 2 : 1;
  let res;
  for (let i = 1; ; i++) {
    try {
      res = await fetch(url, {
        method,
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs)
      });
      break;
    } catch (err) {
      const agotado = err.name === 'TimeoutError' || err.name === 'AbortError';
      if (agotado || i >= intentos) throw errorDe(`${servicio} no responde.`, 503, { deRed: true });
    }
  }
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return { res, data };
}

// Varias consultas a la vez: si alguna falla, el error que se muestra es el más útil.
// Un error con respuesta (token inválido, validación…) explica más que uno de red.
async function todasOPrimerError(promesas) {
  const resultados = await Promise.allSettled(promesas);
  const fallos = resultados.filter((r) => r.status === 'rejected').map((r) => r.reason);
  if (fallos.length) throw fallos.find((e) => !e.deRed) || fallos[0];
  return resultados.map((r) => r.value);
}

module.exports = { pedirJson, todasOPrimerError, errorDe };
