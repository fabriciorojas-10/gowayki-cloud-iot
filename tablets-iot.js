// Tablets del paradero dentro del panel IoT.
// Las tablets se vinculan y se manejan en el servicio /iot (gowayki-iot, FastAPI). Este módulo lo
// consulta desde el servidor con su ADMIN_TOKEN, así el navegador nunca lo ve, y las muestra en la
// pestaña "Paradero" junto a lo que viene de Django: estado, parada, batería, recargar y asignarlas
// a un paradero (con eso la tablet muestra sus rutas y las campañas pagadas de ese paradero).
const { pedirJson, errorDe } = require('./servicio-http');

module.exports = function tabletsIot({ app, requireAuth }) {
  const IOT_URL = (process.env.IOT_URL || 'http://127.0.0.1:8002').replace(/\/$/, '');
  const IOT_TOKEN = process.env.IOT_ADMIN_TOKEN || '';
  const IOT_PUBLICO = (process.env.IOT_PUBLIC_URL || 'http://172.214.154.175/iot').replace(/\/$/, '');
  const DJANGO_URL = (process.env.DJANGO_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
  const PANEL_TOKEN = process.env.PANEL_IOT_TOKEN || '';

  async function iot(path, { method = 'GET', body } = {}) {
    if (!IOT_TOKEN) throw errorDe('Falta IOT_ADMIN_TOKEN en el .env del panel (el ADMIN_TOKEN del servicio /iot).', 503);
    const { res, data } = await pedirJson(IOT_URL + '/api/admin' + path, {
      method, body, headers: { 'X-Admin-Token': IOT_TOKEN }, servicio: 'El servicio de tablets (/iot)'
    });
    if (res.status === 401) throw errorDe('El servicio /iot rechazó el token: revisa IOT_ADMIN_TOKEN en el .env del panel.', 502);
    if (!res.ok) throw errorDe(typeof data.detail === 'string' ? data.detail : `/iot respondió ${res.status}`, res.status);
    return data;
  }

  // Solo lo que muestra el panel: nunca el código de vinculación ni datos de la sesión de la tablet
  const tablet = (d) => ({
    id: d.id,
    nombre: d.name,
    en_linea: Boolean(d.online),
    vinculada: Boolean(d.paired),
    pantalla_ok: d.last_page_ok == null ? null : Boolean(d.last_page_ok),
    parada: d.stop_id || null,
    paradero_id: d.django_paradero_id ?? null,
    ultimo_latido: d.last_heartbeat_at ? new Date(d.last_heartbeat_at * 1000).toISOString() : null,
    version_app: d.last_app_version || null,
    bateria: d.last_battery_level ?? null,
    cargando: d.last_battery_charging == null ? null : Boolean(d.last_battery_charging),
    orden_pendiente: d.pending_command || null
  });

  // Los id de /iot son como k_SKGR06B86X7r-8Mm: solo letras, números, guion y guion bajo
  const idDe = (req) => {
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw errorDe('Identificador de tablet inválido.', 400);
    return id;
  };

  const ruta = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  };

  app.get('/api/pd/tablets', requireAuth, ruta(async () => {
    const dispositivos = await iot('/devices');
    return {
      tablets: dispositivos.filter((d) => d.device_type === 'kiosk').map(tablet),
      admin_url: `${IOT_PUBLICO}/admin`
    };
  }));

  app.post('/api/pd/tablets/:id/recargar', requireAuth, ruta(async (req) => {
    // Siempre "reload": desde aquí no se reinicia ni se desvincula una tablet
    const d = await iot(`/devices/${idDe(req)}/command`, { method: 'POST', body: { command: 'reload' } });
    return tablet(d);
  }));

  app.post('/api/pd/tablets/:id/paradero', requireAuth, ruta(async (req) => {
    const id = idDe(req);
    const paraderoId = Number(req.body && req.body.paradero_id);
    if (!Number.isInteger(paraderoId) || paraderoId <= 0) throw errorDe('Elige un paradero.', 400);
    // La parada GTFS (para las rutas) sale del paradero en Django: así nunca quedan desalineadas
    const { res, data } = await pedirJson(`${DJANGO_URL}/api/paraderos/?con_pantalla=true`, {
      headers: { 'X-Panel-Token': PANEL_TOKEN }, servicio: 'El backend del Paradero Digital (Django)'
    });
    if (!res.ok) throw errorDe(data.detail || `Django respondió ${res.status}`, res.status);
    const paradero = (Array.isArray(data) ? data : data.results || []).find((p) => p.id === paraderoId);
    if (!paradero) throw errorDe('Ese paradero no existe o no tiene pantalla.', 400);
    const d = await iot(`/devices/${id}`, {
      method: 'PATCH', body: { django_paradero_id: paradero.id, stop_id: paradero.gtfs_id || null }
    });
    return tablet(d);
  }));
};
