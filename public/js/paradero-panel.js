// Pestañas "Raspberry Pi" y "Paradero" del panel IoT (se carga al abrirlas por primera vez).
(function () {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (id) => document.getElementById(id);

  // Pines fijos del conector de 40 pines (el resto son GPIO)
  const FIJOS = { 1: '3V3', 2: '5V', 4: '5V', 6: 'GND', 9: 'GND', 14: 'GND', 17: '3V3', 20: 'GND', 25: 'GND', 30: 'GND', 34: 'GND', 39: 'GND' };
  const RESERVADOS = { 27: 'ID_SD', 28: 'ID_SC' };  // EEPROM de los HAT: mejor no usarlos
  const MODOS = { salida: 'Salida', entrada: 'Entrada', sensor: 'Sensor' };
  const SUGERIDOS = [
    { gpio_bcm: 24, pin_fisico: 18, nombre: 'Relé de iluminación', modo: 'salida', descripcion: 'Enciende la luz del paradero de noche' },
    { gpio_bcm: 5, pin_fisico: 29, nombre: 'HC-SR04 Trigger', modo: 'salida', descripcion: 'Sensor ultrasónico: distancia de la persona' },
    { gpio_bcm: 6, pin_fisico: 31, nombre: 'HC-SR04 Echo', modo: 'entrada', descripcion: 'Sensor ultrasónico (usar divisor a 3,3 V)' },
    { gpio_bcm: 12, pin_fisico: 32, nombre: 'LED RGB (PWM)', modo: 'salida', descripcion: 'Color según el estado del bus' },
    { gpio_bcm: 2, pin_fisico: 3, nombre: 'OLED I2C SDA', modo: 'sensor', descripcion: 'Pantalla pequeña de estado (bus I2C)' },
    { gpio_bcm: 3, pin_fisico: 5, nombre: 'OLED I2C SCL', modo: 'sensor', descripcion: 'Pantalla pequeña de estado (bus I2C)' }
  ];

  let estado = null;       // respuesta de /api/pd/estado
  let piSel = null;        // id de la Raspberry elegida
  let paraderoSel = null;  // id del paradero elegido
  let refresco = null;
  let smartSucio = false;  // el usuario está editando los ajustes: el refresco no los pisa
  let smartPi = null;      // Raspberry cuyos ajustes están cargados en el formulario
  let carrusel = null;

  async function api(method, url, body) {
    const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401) { location.href = '/login'; throw new Error('Sesión expirada'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  function aviso(panel, texto, tipo = 'error') {
    const box = el(panel + '-aviso');
    if (!box) return;
    box.className = 'pd-aviso ' + tipo;
    box.textContent = texto;
    box.hidden = !texto;
    if (texto && tipo === 'ok') setTimeout(() => { box.hidden = true; }, 4000);
  }

  function hace(fechaIso) {
    if (!fechaIso) return 'nunca';
    const s = Math.round((Date.now() - new Date(fechaIso)) / 1000);
    if (s < 60) return `hace ${s} s`;
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    return new Date(fechaIso).toLocaleString('es-PE');
  }

  async function cargarEstado() {
    estado = await api('GET', '/api/pd/estado');
    if (!piSel && estado.raspberries.length) piSel = estado.raspberries[0].id;
    if (!paraderoSel && estado.paraderos.length) {
      // Empieza por el paradero del integrante: el de su subdominio o, si no, el del usuario con sesión
      const espacio = location.hostname.split('.')[0];
      const propio = estado.paraderos.find((p) => p.responsable_usuario === espacio)
        || estado.paraderos.find((p) => p.responsable_usuario === window.PANEL_USUARIO);
      paraderoSel = (propio || estado.paraderos[0]).id;
    }
    return estado;
  }

  // ------------------------------------------------------------------ Raspberry Pi
  // Señal Wi-Fi que informa el agente (info.wifi_dbm): 4 barras como en el ESP32
  function red(pi) {
    const dbm = pi.info && typeof pi.info.wifi_dbm === 'number' ? pi.info.wifi_dbm : null;
    if (!pi.en_linea) return 'sin conexión';
    if (dbm == null) return pi.info && pi.info.red === 'cable' ? 'Cable (Ethernet)' : '—';
    const nivel = dbm >= -55 ? 4 : dbm >= -67 ? 3 : dbm >= -78 ? 2 : 1;
    const nombre = pi.info.wifi_ssid ? esc(pi.info.wifi_ssid) + ' · ' : '';
    return `<span class="rssi-bars" data-nivel="${nivel}"><i></i><i></i><i></i><i></i></span> ${nombre}${dbm} dBm`;
  }

  function esqueletoRaspberry() {
    el('tab-raspberry').innerHTML = `
      <div class="pd-aviso" id="rpi-aviso" hidden></div>
      <div class="pd-selector" id="rpi-selector"></div>
      <div class="card pd-smart" id="rpi-smart">
        <div class="card-header"><h2>Paradero smart · presencia y luces</h2><span class="pin-badge" id="smart-badge">—</span></div>
        <div class="pd-smart-grid">
          <div class="pd-smart-vivo" id="smart-vivo"></div>
          <div class="pd-smart-control">
            <p class="pd-subtitulo">Modo</p>
            <div class="pd-modos" id="smart-modos">
              <button type="button" data-modo="auto"><b>Automático</b><small>Gente → luz · sin gente → ahorro</small></button>
              <button type="button" data-modo="encendido"><b>Encendido</b><small>Siempre al brillo con gente</small></button>
              <button type="button" data-modo="ahorro"><b>Ahorro</b><small>Siempre al brillo de ahorro</small></button>
              <button type="button" data-modo="apagado"><b>Apagado</b><small>Los 3 LED en 0 %</small></button>
              <button type="button" data-modo="manual"><b>Manual</b><small>Cada LED con su botón ON/OFF</small></button>
            </div>
            <form id="smart-form" class="pd-smart-form">
              <label>Brillo con gente <output name="o_activo"></output><input type="range" name="brillo_activo" min="1" max="100" step="1"></label>
              <label>Brillo en ahorro <output name="o_ahorro"></output><input type="range" name="brillo_ahorro" min="0" max="100" step="1"></label>
              <label>Pasar a ahorro tras <output name="o_espera"></output><input type="range" name="espera_seg" min="5" max="300" step="5"></label>
              <div class="pd-smart-pines"><span>Sensores PIR</span><div id="smart-pir"></div></div>
              <div class="pd-smart-pines"><span>LEDs que controla</span><div id="smart-leds"></div></div>
              <div class="pd-smart-acciones">
                <button class="pd-btn principal" type="submit" id="smart-guardar">Guardar ajustes</button>
                <button class="pd-btn" type="button" id="smart-plantilla">Cargar cableado del paradero smart</button>
              </div>
            </form>
            <p class="pd-nota" id="smart-nota"></p>
          </div>
        </div>
      </div>
      <div class="card pd-flujo" id="rpi-flujo">
        <div class="card-header"><h2>El viaje del dato · del sensor a la nube</h2><span class="pin-badge" id="flujo-badge">esperando…</span></div>
        <p class="pd-nota">Pasa la mano frente a un sensor: el dato sale del PIR, la Raspberry lo envía por internet y llega a nuestro servidor en Azure. Cada punto verde es un dato que llega (cada pocos segundos); naranja cuando hay movimiento.</p>
        <div class="pd-flujo-cadena" id="flujo-cadena">
          <div class="pd-flujo-nodo" style="--n:0"><span class="pd-flujo-ico">👋</span><b>Sensor PIR</b><small id="flujo-n-pir">GPIO17 · GPIO27</small></div>
          <div class="pd-flujo-enlace" style="--n:0"><i></i><small>señal digital<br>3,3 V · GPIO</small></div>
          <div class="pd-flujo-nodo" style="--n:1"><span class="pd-flujo-ico">🍓</span><b>Raspberry Pi</b><small>agente Python<br>arma el JSON</small></div>
          <div class="pd-flujo-enlace" style="--n:1"><i></i><small>Wi-Fi · IP<br>TCP 443</small></div>
          <div class="pd-flujo-nodo" style="--n:2"><span class="pd-flujo-ico">🌐</span><b>Internet</b><small>cifrado TLS<br>(HTTPS)</small></div>
          <div class="pd-flujo-enlace" style="--n:2"><i></i><small>POST<br>/api/kiosco/latido/</small></div>
          <div class="pd-flujo-nodo" style="--n:3"><span class="pd-flujo-ico">☁️</span><b>Servidor Azure</b><small>NGINX → Django<br>guarda en PostgreSQL</small></div>
          <div class="pd-flujo-enlace" style="--n:3"><i></i><small>API JSON</small></div>
          <div class="pd-flujo-nodo" style="--n:4"><span class="pd-flujo-ico">🖥️</span><b>Este panel</b><small id="flujo-n-panel">lo muestra</small></div>
        </div>
        <div class="pd-flujo-detalle">
          <div id="flujo-ultimo" class="pd-flujo-ultimo">Esperando el primer dato de la Raspberry…</div>
          <div><p class="pd-subtitulo">Dato que llegó al servidor</p><pre id="flujo-json" class="pd-flujo-json">—</pre></div>
        </div>
        <p class="pd-subtitulo">Datos recibidos</p>
        <ol class="pd-flujo-log" id="flujo-log"></ol>
      </div>
      <div class="card pd-historial" id="rpi-historial">
        <div class="card-header"><h2>Historial de sensores y luces · base de datos</h2><span class="pin-badge" id="hist-badge">—</span></div>
        <p class="pd-nota">Cada vez que un PIR detecta o deja de detectar, cambia el brillo de las luces o alguien cambia un LED o el modo desde el panel, queda guardado en PostgreSQL (tabla <code>dispositivos_eventosensor</code>) con fecha y hora.</p>
        <div class="pd-hist-acciones">
          <div class="pd-hist-filtros" id="hist-filtros">
            <button type="button" class="pd-chip activo" data-f="">Todo</button>
            <button type="button" class="pd-chip" data-f="presencia">Sensores PIR</button>
            <button type="button" class="pd-chip" data-f="luces">Luces</button>
            <button type="button" class="pd-chip" data-f="led">LED manual</button>
            <button type="button" class="pd-chip" data-f="modo">Modo</button>
          </div>
          <div>
            <button type="button" class="pd-btn" id="hist-csv">Descargar CSV</button>
            <a class="pd-btn" id="hist-admin" target="_blank" rel="noopener">Ver en el admin de Django</a>
          </div>
        </div>
        <div class="pd-hist-tabla"><table>
          <thead><tr><th>Fecha</th><th>Hora</th><th>Qué pasó</th><th>Sensor / luz</th><th>Valor</th><th>Origen</th></tr></thead>
          <tbody id="hist-filas"><tr><td colspan="6" class="pd-vacio">Cargando…</td></tr></tbody>
        </table></div>
      </div>
      <div class="grid-12 pd-grid">
        <div class="card col-4" id="rpi-estado"></div>
        <div class="card col-4 pd-header-card">
          <div class="card-header"><h2>Conector de 40 pines</h2><span class="pin-badge">Vista superior</span></div>
          <div class="pd-leyenda">
            <span><i class="pd-dot salida"></i>Salida</span><span><i class="pd-dot entrada"></i>Entrada</span>
            <span><i class="pd-dot sensor"></i>Sensor</span><span><i class="pd-dot libre"></i>GPIO libre</span>
            <span><i class="pd-dot v3"></i>3V3</span><span><i class="pd-dot v5"></i>5V</span><span><i class="pd-dot gnd"></i>GND</span>
          </div>
          <svg class="pd-placa" viewBox="0 0 340 226" role="img" aria-label="Raspberry Pi vista desde arriba">
            <defs>
              <linearGradient id="pd-pcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f6b3c"/><stop offset="1" stop-color="#084426"/></linearGradient>
              <linearGradient id="pd-metal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e5e7eb"/><stop offset=".5" stop-color="#9ca3af"/><stop offset="1" stop-color="#d1d5db"/></linearGradient>
              <linearGradient id="pd-chip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b3140"/><stop offset="1" stop-color="#0b0e15"/></linearGradient>
            </defs>
            <rect x="6" y="6" width="300" height="208" rx="12" fill="url(#pd-pcb)" stroke="#16a34a" stroke-opacity=".55"/>
            <g fill="none" stroke="#34d399" stroke-opacity=".16" stroke-width="1">
              <path d="M70 40v34h34M150 40v22h60v40M250 60h30v60M40 120h46v50M120 150h70v36M210 130v40h50"/>
            </g>
            <g fill="#0b0e15" stroke="#d4a72c" stroke-width="2.2"><circle cx="20" cy="20" r="6"/><circle cx="228" cy="20" r="6"/><circle cx="20" cy="200" r="6"/><circle cx="228" cy="200" r="6"/></g>
            <rect class="pd-placa-j8" x="34" y="9" width="180" height="23" rx="3" fill="#0b0d12" stroke="#FF6B00" stroke-width="1.6"/>
            <g><rect class="pd-mini" data-mini="2" x="39.0" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="4" x="47.7" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="6" x="56.4" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="8" x="65.1" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="10" x="73.8" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="12" x="82.5" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="14" x="91.2" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="16" x="99.9" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="18" x="108.6" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="20" x="117.3" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="22" x="126.0" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="24" x="134.7" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="26" x="143.4" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="28" x="152.1" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="30" x="160.8" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="32" x="169.5" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="34" x="178.2" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="36" x="186.9" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="38" x="195.6" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="40" x="204.3" y="13.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="1" x="39.0" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="3" x="47.7" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="5" x="56.4" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="7" x="65.1" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="9" x="73.8" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="11" x="82.5" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="13" x="91.2" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="15" x="99.9" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="17" x="108.6" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="19" x="117.3" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="21" x="126.0" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="23" x="134.7" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="25" x="143.4" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="27" x="152.1" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="29" x="160.8" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="31" x="169.5" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="33" x="178.2" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="35" x="186.9" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="37" x="195.6" y="22.6" width="4.8" height="4.8" rx="1" /><rect class="pd-mini" data-mini="39" x="204.3" y="22.6" width="4.8" height="4.8" rx="1" /></g>
            <rect x="92" y="78" width="62" height="62" rx="5" fill="url(#pd-metal)" stroke="#6b7280"/>
            <text x="123" y="106" text-anchor="middle" font-size="8" font-weight="700" fill="#374151">BROADCOM</text>
            <text x="123" y="118" text-anchor="middle" font-size="7" fill="#4b5563">BCM2711</text>
            <rect x="170" y="84" width="44" height="50" rx="3" fill="url(#pd-chip)" stroke="#475569"/>
            <text x="192" y="112" text-anchor="middle" font-size="7" fill="#94a3b8">RAM</text>
            <rect x="226" y="96" width="26" height="26" rx="2" fill="url(#pd-chip)" stroke="#475569"/>
            <rect x="24" y="52" width="44" height="34" rx="3" fill="url(#pd-metal)" stroke="#6b7280"/>
            <text x="46" y="72" text-anchor="middle" font-size="7" font-weight="700" fill="#374151">Wi-Fi</text>
            <rect x="0" y="92" width="26" height="44" rx="2" fill="#1f2937" stroke="#6b7280"/><rect x="2" y="98" width="14" height="32" rx="1" fill="#111827"/>
            <rect x="74" y="150" width="6" height="40" rx="1" fill="#1f2937" stroke="#6b7280"/><rect x="206" y="150" width="6" height="40" rx="1" fill="#1f2937" stroke="#6b7280"/>
            <g fill="url(#pd-metal)" stroke="#6b7280">
              <rect x="38" y="198" width="24" height="20" rx="3"/><rect x="92" y="200" width="22" height="18" rx="2"/><rect x="128" y="200" width="22" height="18" rx="2"/>
              <rect x="268" y="36" width="64" height="46" rx="3"/><rect x="268" y="92" width="64" height="46" rx="3"/><rect x="262" y="150" width="70" height="52" rx="3"/>
            </g>
            <circle cx="183" cy="208" r="9" fill="#111827" stroke="#6b7280"/><circle cx="183" cy="208" r="4" fill="#030712"/>
            <g fill="#111827"><rect x="276" y="44" width="48" height="12" rx="1"/><rect x="276" y="62" width="48" height="12" rx="1"/><rect x="276" y="100" width="48" height="12" rx="1"/><rect x="276" y="118" width="48" height="12" rx="1"/><rect x="272" y="160" width="50" height="32" rx="2"/></g>
            <g fill="#2563eb"><rect x="280" y="47" width="40" height="5" rx="1"/><rect x="280" y="65" width="40" height="5" rx="1"/></g>
            <circle class="pd-placa-led rojo" cx="16" cy="150" r="3"/><circle class="pd-placa-led verde" cx="16" cy="162" r="3"/>
            <g font-size="6.5" fill="#a7f3d0" fill-opacity=".8" font-weight="600">
              <text x="124" y="42" text-anchor="middle" fill="#FF8A33" fill-opacity="1">J8 · GPIO 40 pines</text>
              <text x="50" y="196" text-anchor="middle">USB-C</text><text x="121" y="196" text-anchor="middle">HDMI ×2</text>
              <text x="300" y="32" text-anchor="middle">USB</text><text x="297" y="148" text-anchor="middle">Ethernet</text>
              <text x="26" y="153">PWR</text><text x="26" y="165">ACT</text><text x="183" y="194" text-anchor="middle">A/V</text>
            </g>
          </svg>
          <p class="pd-placa-pie">El conector naranja de la placa, ampliado:</p>
          <div class="pd-header" id="rpi-header"></div>
          <p class="pd-nota">Haz clic en un GPIO libre para agregar lo que conectaste.</p>
        </div>
        <div class="card col-4" id="rpi-lista"></div>
      </div>
      <div class="grid-12 pd-grid">
        <div class="card col-6" id="rpi-form-card">
          <div class="card-header"><h2>Agregar pin</h2><span class="pin-badge">BCM ↔ físico</span></div>
          <form id="rpi-form" class="pd-form">
            <label>Pin físico<input name="pin_fisico" type="number" min="1" max="40" required></label>
            <label>GPIO (BCM)<input name="gpio_bcm" type="number" min="0" max="27" required readonly></label>
            <label class="ancho">Nombre<input name="nombre" maxlength="60" required placeholder="Ej. Relé de iluminación"></label>
            <label>Modo<select name="modo"><option value="salida">Salida (LED, relé, buzzer)</option><option value="entrada">Entrada (botón, PIR)</option><option value="sensor">Sensor (DHT22, I2C)</option></select></label>
            <label class="ancho">Descripción<input name="descripcion" maxlength="160" placeholder="Para qué sirve"></label>
            <button class="btn-gowayki btn-gowayki-on" type="submit">Agregar a la Raspberry</button>
          </form>
        </div>
        <div class="card col-6">
          <div class="card-header"><h2>¿Qué más conectar?</h2><span class="pin-badge">Sugeridos</span></div>
          <div class="pd-sugeridos" id="rpi-sugeridos"></div>
        </div>
      </div>`;
    el('rpi-form').addEventListener('submit', agregarPin);
    const f = el('smart-form');
    f.addEventListener('input', () => { smartSucio = true; mostrarValores(); });
    f.addEventListener('submit', guardarSmart);
    el('smart-plantilla').onclick = cargarPlantilla;
    el('smart-modos').querySelectorAll('[data-modo]').forEach((b) => b.onclick = () => cambiarModo(b.dataset.modo));
    el('rpi-form').pin_fisico.addEventListener('input', (e) => {
      const n = Number(e.target.value);
      const bcm = estado?.mapa.find((m) => m.pin_fisico === n);
      e.target.form.gpio_bcm.value = bcm ? bcm.gpio_bcm : '';
      const tipo = FIJOS[n] || (RESERVADOS[n] ? `reservado (${RESERVADOS[n]})` : null);
      e.target.setCustomValidity(bcm && !RESERVADOS[n] ? '' : `El pin ${n} es ${tipo || 'inválido'}: elige un pin GPIO (los grises del conector).`);
      e.target.reportValidity();
    });
  }

  function piActual() {
    return estado.raspberries.find((r) => r.id === piSel);
  }

  function pintarRaspberry() {
    if (!estado.raspberries.length) {
      el('rpi-selector').innerHTML = '';
      el('rpi-estado').innerHTML = '<div class="pd-vacio">Todavía no hay ninguna Raspberry Pi registrada. Créala en el admin de Django (Dispositivos → Añadir, tipo Raspberry Pi).</div>';
      return;
    }
    el('rpi-selector').innerHTML = estado.raspberries.map((r) =>
      `<button class="pd-chip ${r.id === piSel ? 'activo' : ''}" data-pi="${r.id}"><i class="pd-online ${r.en_linea ? 'si' : ''}"></i>${esc(r.nombre)}</button>`).join('');
    el('rpi-selector').querySelectorAll('[data-pi]').forEach((b) => b.onclick = () => { piSel = Number(b.dataset.pi); pintarRaspberry(); });

    const pi = piActual();
    el('rpi-estado').innerHTML = `
      <div class="card-header"><h2>Estado</h2><span class="pd-badge ${pi.en_linea ? 'ok' : 'off'}">${pi.en_linea ? 'EN LÍNEA' : 'SIN CONEXIÓN'}</span></div>
      <div class="metric-table">
        <div class="metric-row"><span class="metric-key">Paradero</span><span class="metric-val">${esc(pi.paradero_nombre || 'sin asignar')}</span></div>
        <div class="metric-row"><span class="metric-key">Último latido</span><span class="metric-val">${hace(pi.ultimo_latido)}</span></div>
        <div class="metric-row"><span class="metric-key">Red</span><span class="metric-val">${red(pi)}</span></div>
        <div class="metric-row"><span class="metric-key">IP</span><span class="metric-val">${esc(pi.ip || '—')}</span></div>
        <div class="metric-row"><span class="metric-key">Temperatura CPU</span><span class="metric-val">${pi.temperatura_cpu != null ? pi.temperatura_cpu.toFixed(1) + ' °C' : '—'}</span></div>
        <div class="metric-row"><span class="metric-key">Agente</span><span class="metric-val">${esc(pi.version_agente || '—')}</span></div>
        <div class="metric-row"><span class="metric-key">Vinculación</span><span class="metric-val">${pi.vinculado ? 'vinculada' : (pi.codigo_vinculacion ? 'código ' + esc(pi.codigo_vinculacion) : 'pendiente')}</span></div>
      </div>
      <div class="pd-acciones">
        <button class="pd-btn" data-cmd="reload">Recargar pantalla</button>
        <button class="pd-btn" data-cmd="reboot">Reiniciar Pi</button>
        <button class="pd-btn principal" data-codigo>Código de vinculación</button>
      </div>
      ${pi.comando_pendiente ? `<p class="pd-nota">Orden pendiente: <b>${esc(pi.comando_pendiente)}</b> (se aplica en el próximo latido).</p>` : ''}`;
    el('rpi-estado').querySelectorAll('[data-cmd]').forEach((b) => b.onclick = () => comando(b.dataset.cmd));
    el('rpi-estado').querySelector('[data-codigo]').onclick = generarCodigo;

    // Conector de 40 pines
    const usados = Object.fromEntries(pi.pines.map((p) => [p.pin_fisico, p]));
    const bcm = Object.fromEntries(estado.mapa.map((m) => [m.pin_fisico, m.gpio_bcm]));
    let filas = '';
    for (let r = 0; r < 20; r++) {
      const celda = (n, lado) => {
        const p = usados[n];
        let clase = 'libre', etiqueta = `GPIO${bcm[n]}`, titulo = `Pin ${n} · GPIO${bcm[n]} libre`;
        if (FIJOS[n]) { clase = { '3V3': 'v3', '5V': 'v5', GND: 'gnd' }[FIJOS[n]]; etiqueta = FIJOS[n]; titulo = `Pin ${n} · ${FIJOS[n]}`; }
        else if (RESERVADOS[n]) { clase = 'reservado'; etiqueta = RESERVADOS[n]; titulo = `Pin ${n} · reservado para EEPROM de HAT`; }
        else if (p) { clase = p.modo + (p.estado === 'ON' ? ' on' : ''); etiqueta = p.nombre; titulo = `Pin ${n} · GPIO${p.gpio_bcm} · ${p.nombre} (${MODOS[p.modo]}: ${p.estado})`; }
        const pinHtml = `<button class="pd-pin ${clase}" data-fisico="${n}" title="${esc(titulo)}">${n}</button>`;
        const txt = `<span class="pd-pin-txt ${p ? 'usado' : ''}">${esc(etiqueta)}</span>`;
        return lado === 'izq' ? txt + pinHtml : pinHtml + txt;
      };
      filas += `<div class="pd-fila">${celda(2 * r + 1, 'izq')}${celda(2 * r + 2, 'der')}</div>`;
    }
    el('rpi-header').innerHTML = filas;
    // La miniatura de la placa repite el color de cada pin y sus LEDs siguen el estado real
    const placa = el('tab-raspberry').querySelector('.pd-placa');
    placa.classList.toggle('en-linea', !!pi.en_linea);
    placa.querySelectorAll('[data-mini]').forEach((m) => {
      const pin = el('rpi-header').querySelector(`.pd-pin[data-fisico="${m.dataset.mini}"]`);
      m.setAttribute('class', pin ? pin.className.replace('pd-pin', 'pd-mini') : 'pd-mini');
    });
    el('rpi-header').querySelectorAll('.pd-pin.libre').forEach((b) => b.onclick = () => prellenar({ pin_fisico: Number(b.dataset.fisico), gpio_bcm: bcm[b.dataset.fisico] }));

    pintarSmart(pi);
    pintarFlujo(pi);
    pintarHistorial(pi);

    // Lista de pines en uso
    el('rpi-lista').innerHTML = `
      <div class="card-header"><h2>Pines en uso</h2><span class="pin-badge">${pi.pines.length}</span></div>
      ${pi.pines.length ? pi.pines.map((p) => `
        <div class="pd-pin-item">
          <i class="pd-dot ${p.modo}"></i>
          <div class="pd-pin-info"><b>${esc(p.nombre)}</b><small>GPIO${p.gpio_bcm} · pin ${p.pin_fisico} · ${MODOS[p.modo]}${p.descripcion ? ' · ' + esc(p.descripcion) : ''}</small></div>
          ${p.modo === 'salida' && ledAutomatico(pi, p.gpio_bcm)
            ? `<span class="pd-lectura auto" title="Lo maneja el modo ${esc(pi.automatizacion.modo)}">AUTO${brilloAuto(pi) != null ? ' · ' + brilloAuto(pi) + ' %' : ''}</span>`
            : p.modo === 'salida'
            ? `<button class="pd-toggle ${p.estado === 'ON' ? 'on' : ''}" data-pin="${p.id}" data-estado="${p.estado === 'ON' ? 'OFF' : 'ON'}">${p.estado === 'ON' ? 'ON' : 'OFF'}</button>`
            : `<span class="pd-lectura">${esc(p.estado || '—')}</span>`}
          <button class="pd-quitar" data-quitar="${p.id}" title="Quitar pin">×</button>
        </div>`).join('') : '<div class="pd-vacio">Sin pines registrados.</div>'}`;
    el('rpi-lista').querySelectorAll('[data-pin]').forEach((b) => b.onclick = () => cambiarPin(Number(b.dataset.pin), b.dataset.estado));
    el('rpi-lista').querySelectorAll('[data-quitar]').forEach((b) => b.onclick = () => quitarPin(Number(b.dataset.quitar)));

    // Sugerencias que aún no están ocupadas
    const libres = SUGERIDOS.filter((s) => !usados[s.pin_fisico]);
    el('rpi-sugeridos').innerHTML = libres.length ? libres.map((s, i) => `
      <button class="pd-sugerido" data-sug="${i}">
        <b>${esc(s.nombre)}</b><small>GPIO${s.gpio_bcm} · pin ${s.pin_fisico} · ${MODOS[s.modo]}</small><span>${esc(s.descripcion)}</span>
      </button>`).join('') : '<div class="pd-vacio">Ya están todos los sugeridos.</div>';
    el('rpi-sugeridos').querySelectorAll('[data-sug]').forEach((b) => b.onclick = () => prellenar(libres[Number(b.dataset.sug)]));
  }

  // ------------------------------------------------------------------ El viaje del dato
  const flujoPrevio = {};  // id de la Raspberry → último estado visto
  const flujoLog = {};     // id de la Raspberry → últimos eventos
  const horaDe = (iso) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  function pintarFlujo(pi) {
    if (!el('flujo-cadena') || !window.FlujoDato) return;
    const evento = window.FlujoDato.eventoDe(flujoPrevio[pi.id], pi);
    flujoPrevio[pi.id] = pi;
    const log = flujoLog[pi.id] || (flujoLog[pi.id] = []);
    if (!pi.en_linea) {
      el('flujo-badge').textContent = 'SIN CONEXIÓN';
      el('flujo-badge').className = 'pin-badge';
      el('flujo-ultimo').textContent = `La Raspberry no envía datos (último latido ${hace(pi.ultimo_latido)}).`;
      return;
    }
    if (!evento) return;
    const pirs = Object.entries(evento.pir);
    const nombres = pirs.map(([b, v]) => `${nombrePin(pi, Number(b))}: ${v ? 'MOVIMIENTO' : 'quieto'}`).join(' · ');
    const textos = {
      movimiento: `👋 Movimiento detectado → LEDs al ${evento.brillo ?? '—'} %`,
      vacio: `Sin gente → LEDs en ahorro (${evento.brillo ?? '—'} %)`,
      latido: `Latido recibido${evento.hayGente ? ' · hay gente' : ''}`,
    };
    log.unshift({ hora: evento.hora, tipo: evento.tipo, texto: textos[evento.tipo], pirs: nombres });
    log.splice(12);

    el('flujo-badge').textContent = evento.tipo === 'movimiento' ? 'MOVIMIENTO' : 'DATOS LLEGANDO';
    el('flujo-badge').className = 'pin-badge ' + (evento.tipo === 'movimiento' ? 'pd-flujo-badge-mov' : 'pd-flujo-badge-ok');
    el('flujo-n-panel').innerHTML = `lo muestra<br>${esc(horaDe(evento.hora))}`;
    el('flujo-ultimo').innerHTML = `
      <b class="${evento.tipo === 'movimiento' ? 'pd-flujo-mov' : ''}">${esc(textos[evento.tipo])}</b>
      <span>${esc(nombres || 'Sin sensores PIR configurados')}</span>
      <small>Llegó al servidor a las ${esc(horaDe(evento.hora))} (${esc(hace(evento.hora))}) desde la IP ${esc(pi.ip || '—')}</small>`;
    el('flujo-json').textContent = JSON.stringify({
      dispositivo: pi.nombre, recibido: evento.hora,
      presencia: { hay_gente: evento.hayGente, brillo: evento.brillo, pir: evento.pir },
    }, null, 2);
    el('flujo-log').innerHTML = log.map((e) => `
      <li class="${e.tipo}"><time>${esc(horaDe(e.hora))}</time><b>${esc(e.texto)}</b><small>${esc(e.pirs)}</small></li>`).join('');

    if (evento.tipo !== 'latido') pintarHistorial(pi, true);  // el cambio ya está en la base de datos

    // Reinicia la animación del punto que viaja por la cadena
    const cadena = el('flujo-cadena');
    cadena.classList.remove('viaja', 'mov');
    void cadena.offsetWidth;
    cadena.classList.add('viaja');
    if (evento.tipo === 'movimiento') cadena.classList.add('mov');
  }

  // ------------------------------------------------------------------ Historial (base de datos)
  let histEventos = [];
  let histFiltro = '';
  let histPi = null;
  let histPedido = 0;  // ms del último pedido: se consulta cada 5 s como máximo
  const ORIGEN = { raspberry: 'Raspberry (latido)', panel: 'Panel' };
  const fechaDe = (iso) => new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });

  function filasHistorial() {
    const lista = histEventos.filter((e) => !histFiltro || e.tipo === histFiltro);
    el('hist-badge').textContent = `${histEventos.length} registros`;
    el('hist-filas').innerHTML = lista.length ? lista.map((e) => `
      <tr class="${esc(e.tipo)} ${e.valor === 'movimiento' ? 'mov' : ''}">
        <td>${esc(fechaDe(e.fecha))}</td><td class="pd-hist-hora">${esc(horaDe(e.fecha))}</td>
        <td>${esc(e.tipo_display)}</td><td>${esc(e.nombre)}</td><td><b>${esc(e.valor)}</b></td><td>${esc(ORIGEN[e.origen] || e.origen)}</td>
      </tr>`).join('') : '<tr><td colspan="6" class="pd-vacio">Todavía no hay registros. Pasa la mano frente a un PIR.</td></tr>';
  }

  async function pintarHistorial(pi, forzar = false) {
    if (!el('hist-filas')) return;
    if (!el('hist-filtros').dataset.listo) {
      el('hist-filtros').dataset.listo = '1';
      el('hist-filtros').querySelectorAll('[data-f]').forEach((b) => b.onclick = () => {
        histFiltro = b.dataset.f;
        el('hist-filtros').querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('activo', x === b));
        filasHistorial();
      });
      el('hist-csv').onclick = () => {
        const filas = [['fecha', 'hora', 'tipo', 'sensor_o_luz', 'gpio', 'valor', 'origen'],
          ...histEventos.map((e) => [fechaDe(e.fecha), horaDe(e.fecha), e.tipo_display, e.nombre, e.gpio ?? '', e.valor, ORIGEN[e.origen] || e.origen])];
        const csv = '\ufeff' + filas.map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        a.download = `historial-${(histPi && histPi.nombre) || 'raspberry'}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
    }
    if (estado.enlaces && estado.enlaces.admin) el('hist-admin').href = `${estado.enlaces.admin}dispositivos/eventosensor/?dispositivo__id__exact=${pi.id}`;
    const cambioPi = !histPi || histPi.id !== pi.id;
    histPi = pi;
    if (!forzar && !cambioPi && Date.now() - histPedido < 5000) return;
    histPedido = Date.now();
    try {
      histEventos = await api('GET', `/api/pd/dispositivos/${pi.id}/eventos?limite=200`);
      filasHistorial();
    } catch (err) {
      el('hist-filas').innerHTML = `<tr><td colspan="6" class="pd-vacio">✖ ${esc(err.message)}</td></tr>`;
    }
  }

  // ------------------------------------------------------------------ Paradero smart
  const NOMBRE_MODO = { auto: 'AUTOMÁTICO', encendido: 'ENCENDIDO', ahorro: 'AHORRO', apagado: 'APAGADO', manual: 'MANUAL' };
  const ledAutomatico = (pi, bcm) => pi.automatizacion && pi.automatizacion.modo !== 'manual' && (pi.automatizacion.leds || []).includes(bcm);
  const presencia = (pi) => (pi.info && pi.info.presencia) || {};
  const brilloAuto = (pi) => (presencia(pi).modo === pi.automatizacion.modo ? presencia(pi).brillo : null);
  const nombrePin = (pi, bcm) => (pi.pines.find((p) => p.gpio_bcm === bcm) || {}).nombre || `GPIO${bcm}`;

  function segundosDesde(pi) {
    // ultimo_movimiento_s es el valor al momento del latido: se le suma lo que pasó desde entonces
    const s = presencia(pi).ultimo_movimiento_s;
    if (s == null) return null;
    return s + Math.max(0, Math.round((Date.now() - new Date(pi.ultimo_latido).getTime()) / 1000));
  }

  function pintarSmart(pi) {
    const cfg = pi.automatizacion || { modo: 'manual', pir: [], leds: [] };
    const pres = presencia(pi);
    const aplicado = pres.modo === cfg.modo || (cfg.modo === 'manual' && !pres.modo) || (cfg.modo === 'manual' && pres.modo === 'manual');
    const entradas = pi.pines.filter((p) => p.modo === 'entrada');
    const salidas = pi.pines.filter((p) => p.modo === 'salida');

    // Estado en vivo
    let titulo, clase, detalle;
    if (!pi.en_linea) { titulo = 'Raspberry sin conexión'; clase = 'off'; detalle = 'Las luces siguen funcionando con la última configuración que recibió.'; }
    else if (cfg.modo === 'manual') { titulo = 'Modo manual'; clase = 'manual'; detalle = 'Cada LED se prende y apaga desde "Pines en uso".'; }
    else if (!aplicado) { titulo = 'Aplicando el modo ' + NOMBRE_MODO[cfg.modo].toLowerCase() + '…'; clase = 'espera'; detalle = 'La Raspberry lo recibe en su próximo latido.'; }
    else if (cfg.modo === 'auto') {
      const s = segundosDesde(pi);
      titulo = pres.hay_gente ? 'Hay gente en el paradero' : 'Paradero vacío · ahorro';
      clase = pres.hay_gente ? 'gente' : 'vacio';
      detalle = s == null ? 'Sin movimiento desde que arrancó el agente.' : `Último movimiento hace ${s < 90 ? s + ' s' : Math.round(s / 60) + ' min'}.`;
    } else { titulo = 'Luces en ' + NOMBRE_MODO[cfg.modo].toLowerCase(); clase = cfg.modo === 'apagado' ? 'off' : 'manual'; detalle = 'Los sensores siguen midiendo, pero no cambian las luces.'; }

    const pirs = (cfg.pir.length ? cfg.pir : entradas.map((p) => p.gpio_bcm)).map((b) => {
      const pin = pi.pines.find((p) => p.gpio_bcm === b);
      const activo = pres.pir && b in pres.pir ? pres.pir[b] : pin && pin.estado === '1';
      return `<div class="pd-pir ${pi.en_linea && activo ? 'activo' : ''}"><i></i><b>${esc(nombrePin(pi, b))}</b><small>GPIO${b} · ${pi.en_linea && activo ? 'movimiento' : 'quieto'}</small></div>`;
    }).join('') || '<div class="pd-vacio">Sin sensores PIR registrados.</div>';

    const leds = (cfg.leds.length ? cfg.leds : salidas.map((p) => p.gpio_bcm)).map((b) => {
      const pin = pi.pines.find((p) => p.gpio_bcm === b);
      const brillo = !pi.en_linea ? 0 : ledAutomatico(pi, b) ? (brilloAuto(pi) ?? 0) : (pin && pin.estado === 'ON' ? 100 : 0);
      return `<div class="pd-led" style="--b:${brillo / 100}"><span class="pd-led-bulbo"></span><b>${esc(nombrePin(pi, b))}</b><small>${brillo} %</small></div>`;
    }).join('') || '<div class="pd-vacio">Sin LEDs registrados.</div>';

    // Pines que la Raspberry no pudo usar (por ejemplo, tomados por gpio-monitor u otro programa)
    const errores = Object.entries((pi.info && pi.info.errores_gpio) || {});
    const avisoErrores = pi.en_linea && errores.length ? `<div class="pd-aviso error pd-errores-gpio">
        ${errores.map(([b, m]) => `<b>GPIO${esc(b)} (${esc(nombrePin(pi, Number(b)))})</b>: ${esc(m)}`).join('<br>')}
        <small>Otro programa de la Raspberry está usando ese pin (por ejemplo <code>gpio-monitor</code>). Detenlo o instala el agente con <code>GOWAYKI_REEMPLAZAR=1</code>.</small></div>` : '';
    el('smart-vivo').innerHTML = `${avisoErrores}
      <div class="pd-presencia ${clase}"><span class="pd-presencia-ico"></span><div><b>${esc(titulo)}</b><small>${esc(detalle)}</small></div></div>
      <p class="pd-subtitulo">Sensores PIR HC-SR501</p><div class="pd-pirs">${pirs}</div>
      <p class="pd-subtitulo">LEDs</p><div class="pd-leds">${leds}</div>`;
    el('smart-badge').textContent = NOMBRE_MODO[cfg.modo] || '—';
    el('smart-modos').querySelectorAll('[data-modo]').forEach((b) => b.classList.toggle('activo', b.dataset.modo === cfg.modo));

    // Ajustes: solo se rellenan al cambiar de Raspberry o si nadie los está editando
    if (smartPi !== pi.id || !smartSucio) {
      const f = el('smart-form');
      f.brillo_activo.value = cfg.brillo_activo; f.brillo_ahorro.value = cfg.brillo_ahorro; f.espera_seg.value = cfg.espera_seg;
      const casillas = (lista, marcados, campo) => lista.map((p) =>
        `<label class="pd-casilla"><input type="checkbox" name="${campo}" value="${p.gpio_bcm}" ${marcados.includes(p.gpio_bcm) ? 'checked' : ''}>${esc(p.nombre)} <small>GPIO${p.gpio_bcm}</small></label>`).join('')
        || '<small class="pd-nota">Ninguno: carga el cableado del paradero smart o agrega los pines.</small>';
      el('smart-pir').innerHTML = casillas(entradas, cfg.pir, 'pir');
      el('smart-leds').innerHTML = casillas(salidas, cfg.leds, 'leds');
      smartPi = pi.id; smartSucio = false;
      mostrarValores();
    }
    const listo = entradas.length && salidas.length;
    el('smart-plantilla').classList.toggle('principal', !listo);
    el('smart-guardar').classList.toggle('principal', !!listo);
    el('smart-nota').textContent = `La Raspberry decide sola con los PIR (sigue funcionando aunque se corte internet). Los cambios llegan en su próximo latido, cada pocos segundos.`;
  }

  function mostrarValores() {
    const f = el('smart-form');
    f.o_activo.value = f.brillo_activo.value + ' %';
    f.o_ahorro.value = f.brillo_ahorro.value + ' %';
    f.o_espera.value = f.espera_seg.value + ' s';
  }

  function leerSmart() {
    const f = el('smart-form');
    const marcados = (campo) => [...f.querySelectorAll(`input[name="${campo}"]:checked`)].map((c) => Number(c.value));
    return { brillo_activo: Number(f.brillo_activo.value), brillo_ahorro: Number(f.brillo_ahorro.value), espera_seg: Number(f.espera_seg.value),
      pir: marcados('pir'), leds: marcados('leds') };
  }

  async function guardarAutomatizacion(datos, okTexto) {
    const ok = await accion(() => api('POST', `/api/pd/dispositivos/${piSel}/automatizacion`, datos), okTexto, true);
    if (ok) smartSucio = false;
  }
  function guardarSmart(e) {
    e.preventDefault();
    guardarAutomatizacion(leerSmart(), '✔ Ajustes guardados: la Raspberry los aplica en su próximo latido.');
  }
  function cambiarModo(modo) {
    // Si hay ajustes sin guardar, se envían junto con el modo
    const datos = smartSucio ? { ...leerSmart(), modo } : { modo };
    guardarAutomatizacion(datos, `✔ Modo ${NOMBRE_MODO[modo].toLowerCase()} enviado a la Raspberry.`);
  }
  function cargarPlantilla() {
    const pi = piActual();
    if (pi.pines.length && !confirm('Se reemplazan los pines de esta Raspberry por el cableado del paradero smart:\n'
      + 'PIR 1 → GPIO17 (pin 11) · PIR 2 → GPIO27 (pin 13)\nLED 1 → GPIO22 (pin 15) · LED 2 → GPIO23 (pin 16) · LED 3 → GPIO24 (pin 18)\n\n¿Continuar?')) return;
    smartSucio = false; smartPi = null;
    accion(() => api('POST', `/api/pd/dispositivos/${piSel}/plantilla-paradero-smart`), '✔ Cableado del paradero smart cargado y modo automático activado.');
  }

  function prellenar(datos) {
    const f = el('rpi-form');
    for (const [k, v] of Object.entries(datos)) if (f[k]) f[k].value = v;
    f.nombre.focus();
    el('rpi-form-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function accion(fn, okTexto, guardaSmart = false) {
    try {
      await fn();
      aviso('rpi', okTexto, 'ok');
      if (guardaSmart) smartSucio = false;
      await cargarEstado();
      pintarRaspberry();
      return true;
    } catch (err) {
      aviso('rpi', '✖ ' + err.message);
      return false;
    }
  }

  function agregarPin(e) {
    e.preventDefault();
    const f = e.target;
    const datos = { dispositivo: piSel, pin_fisico: Number(f.pin_fisico.value), gpio_bcm: Number(f.gpio_bcm.value),
      nombre: f.nombre.value.trim(), modo: f.modo.value, descripcion: f.descripcion.value.trim() };
    accion(() => api('POST', '/api/pd/pines', datos), `✔ ${datos.nombre} agregado en el pin ${datos.pin_fisico}.`).then((ok) => ok && f.reset());
  }
  const cambiarPin = (id, est) => accion(() => api('POST', `/api/pd/pines/${id}/cambiar`, { estado: est }), `✔ Pin en ${est}: la Raspberry lo aplica en su próximo latido.`);
  const quitarPin = (id) => confirm('¿Quitar este pin de la Raspberry?') && accion(() => api('DELETE', `/api/pd/pines/${id}`), '✔ Pin quitado.');
  const comando = (c) => accion(() => api('POST', `/api/pd/dispositivos/${piSel}/comando`, { comando: c }),
    `✔ Orden "${c === 'reload' ? 'recargar pantalla' : 'reiniciar'}" enviada.`);
  async function generarCodigo() {
    try {
      const r = await api('POST', `/api/pd/dispositivos/${piSel}/codigo`);
      aviso('rpi', `Código de vinculación: ${r.codigo} (vence en 30 min). En la Raspberry: echo ${r.codigo} | sudo tee /etc/gowayki/pair.code`, 'ok');
      await cargarEstado();
      pintarRaspberry();
    } catch (err) { aviso('rpi', '✖ ' + err.message); }
  }

  // ------------------------------------------------------------------ Paradero
  function esqueletoParadero() {
    el('tab-paradero').innerHTML = `
      <div class="pd-aviso" id="par-aviso" hidden></div>
      <div class="pd-selector" id="par-selector"></div>
      <div class="grid-12 pd-grid">
        <div class="card col-4 pd-pantalla-card">
          <div class="card-header"><h2>En pantalla ahora</h2><span class="pin-badge" id="par-contador">—</span></div>
          <div class="pd-pantalla" id="par-pantalla"><div class="pd-vacio">Cargando…</div></div>
        </div>
        <div class="card col-8" id="par-info"></div>
      </div>
      <div class="card" id="par-tablets"></div>
      <div class="card" id="par-cola"></div>`;
  }

  // ------------------------------------------------------------------ Tablets (servicio /iot)
  // Se cargan aparte: si /iot falla, el resto de la pestaña sigue funcionando
  function bateria(t) {
    if (t.bateria == null) return '';  // la tablet todavía no informó su batería
    const nivel = t.bateria <= 20 ? 'baja' : t.bateria <= 50 ? 'media' : 'alta';
    return `<span class="pd-bateria ${nivel}"><i style="width:${Math.max(4, Math.min(100, t.bateria))}%"></i></span>${t.bateria}%${t.cargando ? ' ⚡' : ''}`;
  }

  async function pintarTablets() {
    const caja = el('par-tablets');
    if (!caja) return;
    let datos;
    try {
      datos = await api('GET', '/api/pd/tablets');
    } catch (err) {
      caja.innerHTML = `<div class="card-header"><h2>Tablets del paradero</h2></div>
        <div class="pd-vacio">✖ ${esc(err.message)}</div>`;
      return;
    }
    const par = estado.paraderos.find((p) => p.id === paraderoSel);
    const nombreParadero = (id) => (estado.paraderos.find((p) => p.id === id) || {}).nombre;
    // Primero las de este paradero, luego las sin asignar, luego las de otros paraderos
    const orden = (t) => (t.paradero_id === paraderoSel ? 0 : t.paradero_id == null ? 1 : 2);
    const tablets = [...datos.tablets].sort((a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre));
    const enLinea = tablets.filter((t) => t.en_linea).length;
    caja.innerHTML = `
      <div class="card-header"><h2>Tablets del paradero</h2><span class="pin-badge">${enLinea}/${tablets.length} en línea</span></div>
      ${tablets.length ? `<div class="pd-tablets">${tablets.map((t) => `
        <div class="pd-tablet ${t.paradero_id === paraderoSel ? 'aqui' : ''}">
          <span class="pd-tablet-led ${t.en_linea ? 'on' : ''}" title="${t.en_linea ? 'En línea' : 'Apagada o sin red'}"></span>
          <div class="pd-tablet-info">
            <b>${esc(t.nombre)}</b>
            <small>${t.paradero_id === paraderoSel ? 'En este paradero'
              : t.paradero_id ? 'En ' + esc(nombreParadero(t.paradero_id) || 'paradero ' + t.paradero_id)
              : '<span class="pd-tablet-falta">Sin paradero: muestra "Sin rutas asignadas"</span>'}
              · ${t.en_linea ? 'en línea' : 'último latido ' + hace(t.ultimo_latido)}${t.version_app ? ' · app ' + esc(t.version_app) : ''}</small>
          </div>
          <div class="pd-tablet-bateria">${bateria(t)}</div>
          <div class="pd-tablet-acciones">
            ${t.paradero_id !== paraderoSel && par ? `<button class="pd-btn principal" data-asignar="${esc(t.id)}">Mostrar este paradero</button>` : ''}
            <button class="pd-btn" data-recargar="${esc(t.id)}" title="${t.en_linea ? '' : 'Se recargará cuando vuelva a conectarse'}">Recargar</button>
          </div>
        </div>`).join('')}</div>`
        : '<div class="pd-vacio">No hay tablets. Créalas y vincúlalas en el admin de tablets.</div>'}
      <div class="pd-acciones"><a class="pd-btn" href="${esc(datos.admin_url)}" target="_blank" rel="noopener">Abrir admin de tablets</a></div>`;

    caja.querySelectorAll('[data-recargar]').forEach((b) => b.onclick = () =>
      accionTablet(b, () => api('POST', `/api/pd/tablets/${encodeURIComponent(b.dataset.recargar)}/recargar`),
        '✔ Orden de recarga enviada: la tablet la toma en su próximo latido.'));
    caja.querySelectorAll('[data-asignar]').forEach((b) => b.onclick = () => {
      if (!confirm(`La tablet mostrará las rutas y los anuncios de "${par.nombre}". ¿Continuar?`)) return;
      accionTablet(b, () => api('POST', `/api/pd/tablets/${encodeURIComponent(b.dataset.asignar)}/paradero`, { paradero_id: paraderoSel }),
        `✔ Tablet asignada a ${par.nombre}. En unos segundos cambia su pantalla.`);
    });
  }

  async function accionTablet(boton, fn, okTexto) {
    boton.disabled = true;
    try {
      await fn();
      aviso('par', okTexto, 'ok');
      await pintarTablets();
    } catch (err) {
      aviso('par', '✖ ' + err.message);
      boton.disabled = false;
    }
  }

  async function pintarParadero() {
    if (!estado.paraderos.length) {
      el('par-info').innerHTML = '<div class="pd-vacio">No hay paraderos con pantalla. Márcalos en el admin de Django.</div>';
      return;
    }
    el('par-selector').innerHTML = estado.paraderos.map((p) =>
      `<button class="pd-chip ${p.id === paraderoSel ? 'activo' : ''}" data-par="${p.id}">${esc(p.nombre)}<small>${esc(p.responsable_nombre || 'sin responsable')}</small></button>`).join('');
    el('par-selector').querySelectorAll('[data-par]').forEach((b) => b.onclick = () => { paraderoSel = Number(b.dataset.par); pintarParadero(); });

    let datos;
    try {
      datos = await api('GET', `/api/pd/paradero/${paraderoSel}`);
    } catch (err) {
      aviso('par', '✖ ' + err.message);
      return;
    }
    const par = estado.paraderos.find((p) => p.id === paraderoSel);
    const pagados = datos.anuncios.filter((a) => a.patrocinado);
    el('par-info').innerHTML = `
      <div class="card-header"><h2>${esc(par.nombre)}</h2><span class="pin-badge">${esc(par.gtfs_id)}</span></div>
      <div class="pd-kpis">
        <div><b>${datos.rutas.length}</b><span>rutas pasan</span></div>
        <div><b>${datos.anuncios.length}</b><span>anuncios en cola</span></div>
        <div><b>${new Set(pagados.map((a) => a.id)).size}</b><span>campañas pagadas</span></div>
        <div><b>${datos.dispositivos.filter((d) => d.en_linea).length}/${datos.dispositivos.length}</b><span>pantallas en línea</span></div>
      </div>
      <div class="metric-table">
        <div class="metric-row"><span class="metric-key">Responsable</span><span class="metric-val">${esc(par.responsable_nombre || '—')}</span></div>
        <div class="metric-row"><span class="metric-key">Ubicación</span><span class="metric-val">${par.lat.toFixed(5)}, ${par.lon.toFixed(5)}</span></div>
        <div class="metric-row"><span class="metric-key">Pantallas</span><span class="metric-val">${datos.dispositivos.map((d) => esc(d.nombre) + (d.en_linea ? ' ●' : ' ○')).join(' · ') || 'ninguna'}</span></div>
      </div>
      <h3 class="pd-subtitulo">Rutas que pasan por aquí</h3>
      <div class="pd-rutas">${datos.rutas.map((r) => `<span class="pd-ruta" title="${esc(r.nombre)} · ${esc(r.operador_nombre)}"><i style="background:${esc(r.color)}"></i>${esc(r.codigo)}</span>`).join('')}</div>
      <div class="pd-acciones">
        <a class="pd-btn" href="https://www.openstreetmap.org/?mlat=${par.lat}&mlon=${par.lon}#map=18/${par.lat}/${par.lon}" target="_blank" rel="noopener">Ver en el mapa</a>
        <a class="pd-btn principal" href="${esc(estado.enlaces.admin)}publicidad/anuncio/" target="_blank" rel="noopener">Administrar anuncios</a>
      </div>`;

    el('par-cola').innerHTML = `
      <div class="card-header"><h2>Cola de anuncios</h2><span class="pin-badge">Orden de reproducción</span></div>
      <div class="pd-cola">${datos.anuncios.map((a, i) => `
        <div class="pd-anuncio" data-idx="${i}">
          <span class="pd-num">${i + 1}</span>
          ${a.tipo === 'imagen' ? `<img src="${esc(a.url)}" alt="" loading="lazy">` : '<div class="pd-video"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#play"/></svg></div>'}
          <div class="pd-anuncio-info"><b>${esc(a.titulo)}</b>
            <small>${a.duracion_seg} s · ${a.enlace ? `<a href="${esc(a.enlace)}" target="_blank" rel="noopener">${esc(new URL(a.enlace).hostname)}</a>` : 'sin enlace'}</small></div>
          <span class="pd-badge ${a.patrocinado ? 'pago' : ''}">${a.patrocinado ? 'PAGADO' : 'PREDETERMINADO'}</span>
        </div>`).join('')}</div>`;

    iniciarCarrusel(datos.anuncios);
    pintarTablets();
  }

  function iniciarCarrusel(anuncios) {
    clearTimeout(carrusel);
    const pantalla = el('par-pantalla');
    if (!anuncios.length) { pantalla.innerHTML = '<div class="pd-vacio">Sin anuncios.</div>'; return; }
    let i = 0;
    const mostrar = () => {
      if (el('tab-paradero').hidden) { carrusel = setTimeout(mostrar, 1000); return; }
      const a = anuncios[i];
      pantalla.innerHTML = (a.tipo === 'imagen'
        ? `<img src="${esc(a.url)}" alt="${esc(a.titulo)}">`
        : `<video src="${esc(a.url)}" autoplay muted playsinline></video>`) +
        `<div class="pd-pantalla-pie"><b>${esc(a.titulo)}</b>${a.qr_url ? '<span>QR → ' + esc(new URL(a.enlace).hostname) + '</span>' : ''}</div>`;
      el('par-contador').textContent = `${i + 1} / ${anuncios.length}`;
      document.querySelectorAll('.pd-anuncio').forEach((d) => d.classList.toggle('actual', Number(d.dataset.idx) === i));
      i = (i + 1) % anuncios.length;
      carrusel = setTimeout(mostrar, Math.min(a.duracion_seg, 6) * 1000);  // en la vista previa, máximo 6 s
    };
    mostrar();
  }

  // ------------------------------------------------------------------ abrir
  let listo = {};
  async function abrir(nombre) {
    const panel = nombre === 'raspberry' ? 'rpi' : 'par';
    try {
      if (!listo[nombre]) {
        (nombre === 'raspberry' ? esqueletoRaspberry : esqueletoParadero)();
        listo[nombre] = true;
      }
      await cargarEstado();
      if (nombre === 'raspberry') {
        pintarRaspberry();
        clearInterval(refresco);
        refresco = setInterval(async () => {
          if (el('tab-raspberry').hidden) return;
          try { await cargarEstado(); pintarRaspberry(); } catch { /* reintenta en el próximo ciclo */ }
        }, 2000);  // cada 2 s: el "viaje del dato" se ve casi al instante
      } else {
        await pintarParadero();
      }
      aviso(panel, '');
    } catch (err) {
      aviso(panel, '✖ ' + err.message + (err.message.includes('Django') || err.message.includes('PANEL_IOT_TOKEN')
        ? ' Revisa que el servicio del Paradero Digital esté corriendo y que el panel tenga DJANGO_URL y PANEL_IOT_TOKEN en su .env.' : ''));
    }
  }

  window.ParaderoPanel = { abrir };
})();
