// Pestañas "Raspberry Pi" y "Paradero" del panel IoT.
// El navegador nunca habla con Django directamente: este módulo consulta la API del
// Paradero Digital desde el servidor con el token de servicio (X-Panel-Token).

module.exports = function paraderoPanel({ app, requireAuth }) {
  const DJANGO_URL = (process.env.DJANGO_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  const TOKEN = process.env.PANEL_IOT_TOKEN || '';
  const PUBLICO = (process.env.PARADERO_PUBLIC_URL || 'https://paradero.172-214-154-175.sslip.io').replace(/\/$/, '');

  async function django(path, { method = 'GET', body } = {}) {
    if (!TOKEN) {
      const err = new Error('Falta PANEL_IOT_TOKEN en el .env del panel.');
      err.status = 503;
      throw err;
    }
    let res;
    try {
      res = await fetch(DJANGO_URL + path, {
        method,
        headers: { 'X-Panel-Token': TOKEN, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      const err = new Error('El backend del Paradero Digital (Django) no responde.');
      err.status = 503;
      throw err;
    }
    const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (!res.ok) {
      // Los mensajes de validación de Django ya vienen en español: se muestran sin el nombre del campo
      const detalle = data.detail || Object.values(data).flat().join(' · ');
      const err = new Error(detalle || `Django respondió ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // Envuelve un handler: los errores de Django llegan al navegador con su código y mensaje
  const ruta = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  };

  // Los ids de la URL van a Django: solo enteros positivos (así nunca se pide /api/pines/NaN/)
  const idDe = (req) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      const err = new Error('Identificador inválido.');
      err.status = 400;
      throw err;
    }
    return id;
  };

  const todos = async (path) => {
    const data = await django(path);
    return Array.isArray(data) ? data : data.results || [];
  };

  app.get('/api/pd/estado', requireAuth, ruta(async () => {
    const [raspberries, paraderos, mapa] = await Promise.all([
      todos('/api/dispositivos/?tipo=raspberry'),
      todos('/api/paraderos/?con_pantalla=true'),
      django('/api/dispositivos/mapa-pines/')
    ]);
    return { raspberries, paraderos, mapa, enlaces: { publico: PUBLICO, admin: `${PUBLICO}/admin/` } };
  }));

  app.get('/api/pd/paradero/:id', requireAuth, ruta(async (req) => {
    const id = idDe(req);
    const [playlist, rutas, dispositivos] = await Promise.all([
      django(`/api/paraderos/${id}/playlist/`),
      django(`/api/paraderos/${id}/rutas/`),
      todos(`/api/dispositivos/?paradero=${id}`)
    ]);
    return { ...playlist, rutas, dispositivos };
  }));

  app.post('/api/pd/pines', requireAuth, ruta((req) => django('/api/pines/', { method: 'POST', body: req.body })));
  app.delete('/api/pd/pines/:id', requireAuth, ruta((req) => django(`/api/pines/${idDe(req)}/`, { method: 'DELETE' })));
  app.post('/api/pd/pines/:id/cambiar', requireAuth,
    ruta((req) => django(`/api/pines/${idDe(req)}/cambiar/`, { method: 'POST', body: { estado: req.body.estado } })));
  app.post('/api/pd/dispositivos/:id/comando', requireAuth,
    ruta((req) => django(`/api/dispositivos/${idDe(req)}/comando/`, { method: 'POST', body: { comando: req.body.comando } })));
  // Paradero smart: presencia (PIR) → LEDs. La Raspberry la ejecuta y la recibe en su próximo latido
  app.post('/api/pd/dispositivos/:id/automatizacion', requireAuth, ruta((req) => {
    const permitidos = ['modo', 'pir', 'leds', 'brillo_activo', 'brillo_ahorro', 'espera_seg'];
    const body = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => permitidos.includes(k)));
    return django(`/api/dispositivos/${idDe(req)}/automatizacion/`, { method: 'POST', body });
  }));
  app.post('/api/pd/dispositivos/:id/plantilla-paradero-smart', requireAuth,
    ruta((req) => django(`/api/dispositivos/${idDe(req)}/plantilla-paradero-smart/`, { method: 'POST' })));
  app.post('/api/pd/dispositivos/:id/codigo', requireAuth,
    ruta((req) => django(`/api/dispositivos/${idDe(req)}/codigo/`, { method: 'POST' })));
};
