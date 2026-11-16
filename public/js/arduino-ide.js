// ARDUINO-IDE del panel GoWayki Cloud.
// Se carga solo al pulsar el botón ARDUINO-IDE. Compila en el servidor (arduino-cli)
// y carga el firmware por Wi-Fi (OTA) o por USB desde el navegador (esptool-js + Web Serial).
(function () {
  const CM_BASE = '/vendor/codemirror';
  const ESPTOOL = '/vendor/esptool/bundle.js';

  const ui = {};
  const docs = {};          // nombre -> { doc, editable, cleanGen }
  let cm = null;
  let current = null;
  let lastBuild = null;     // { id, size }
  let changedSinceBuild = true;
  let busy = false;
  let board = { status: '—', version: '—' };
  let monitor = null;       // { port, reader, writer, keepReading }
  let pendingCompile = null;
  let otaWatch = null;

  // ----------------------------------------------------------------- utilidades
  const $ = (sel, root = ui.root) => root.querySelector(sel);

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }
  function loadCss(href) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
  }

  async function api(method, url, body) {
    const res = await fetch(url, {
      method, headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 401) { location.href = '/login'; throw new Error('Sesión expirada'); }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
    return json;
  }

  function line(box, kind, text) {
    const el = document.createElement('div');
    el.className = kind || '';
    el.textContent = text;
    box.appendChild(el);
    while (box.childElementCount > 1500) box.firstElementChild.remove();
    box.scrollTop = box.scrollHeight;
  }
  const out = (kind, text) => line(ui.out, kind, text);
  const reported = (err) => { err.reported = true; return err; };

  function setStatus(text, kind = '') {
    ui.status.textContent = text;
    ui.status.className = 'ide-status ' + kind;
  }

  function progress(pct) {
    const bar = ui.progress;
    if (pct === 'busy') { bar.classList.add('indeterminate'); bar.firstElementChild.style.width = ''; return; }
    bar.classList.remove('indeterminate');
    bar.firstElementChild.style.width = (pct || 0) + '%';
  }

  function setBusy(on) {
    busy = on;
    ui.root.querySelectorAll('[data-act="verify"],[data-act="ota"],[data-act="usb"],[data-act="restore"]').forEach((b) => (b.disabled = on));
  }

  function chip(el, text, kind) {
    el.textContent = text;
    el.className = 'ide-chip ' + (kind || '');
  }

  function updateBoardChips() {
    chip(ui.chipBoard, 'ESP32: ' + board.status, board.status === 'ONLINE' ? 'ok' : 'bad');
    chip(ui.chipFw, 'Firmware: ' + (board.version || '—'), board.version && board.version !== '—' ? '' : 'warn');
  }

  // ----------------------------------------------------------------- interfaz
  function build() {
    const root = document.createElement('div');
    root.className = 'ide-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'ARDUINO-IDE');
    root.innerHTML = `
      <div class="ide-window">
        <header class="ide-top">
          <div class="ide-title">
            <div class="ide-logo">∞</div>
            <div><b>ARDUINO-IDE</b><small id="ide-sub">ESP32 Dev Module · cargando...</small></div>
          </div>
          <div class="ide-chips">
            <span class="ide-chip" id="ide-chip-board">ESP32: —</span>
            <span class="ide-chip" id="ide-chip-fw">Firmware: —</span>
            <span class="ide-chip" id="ide-chip-cli">Compilador: ...</span>
          </div>
          <button class="ide-close" data-act="close" title="Cerrar (Esc)"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#cerrar"/></svg></button>
        </header>
        <div class="ide-toolbar">
          <button class="ide-btn primary" data-act="verify" title="Compilar en el servidor (Ctrl+R)"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#check"/></svg> Verificar <kbd>Ctrl+R</kbd></button>
          <button class="ide-btn teal" data-act="ota" title="Compila si hace falta y envía el firmware al ESP32 por Wi-Fi"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#wifi"/></svg> Subir por Wi-Fi</button>
          <button class="ide-btn" data-act="usb" title="Graba el ESP32 conectado por USB a esta PC (Chrome o Edge)"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#usb"/></svg> Subir por USB</button>
          <span class="ide-sep"></span>
          <button class="ide-btn" data-act="monitor" title="Ver lo que imprime el ESP32 por USB"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#terminal"/></svg> Monitor serie</button>
          <button class="ide-btn ghost" data-act="save" title="Guardar en el servidor (Ctrl+S)"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#guardar"/></svg> Guardar</button>
          <button class="ide-btn ghost" data-act="restore" title="Volver al firmware del repositorio"><svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#restaurar"/></svg> Restaurar original</button>
          <span class="ide-status" id="ide-status">Listo</span>
        </div>
        <div class="ide-body">
          <section class="ide-editor-pane">
            <div class="ide-tabs" id="ide-tabs"></div>
            <div class="ide-editor" id="ide-editor"><div class="ide-loading">Cargando editor...</div></div>
          </section>
          <aside class="ide-side">
            <div class="ide-panel grow">
              <div class="ide-panel-head"><span>Salida</span><button data-act="clear-out">Limpiar</button></div>
              <div class="ide-progress" id="ide-progress"><div></div></div>
              <div class="ide-console" id="ide-out"></div>
            </div>
            <div class="ide-panel grow" id="ide-monitor" hidden>
              <div class="ide-panel-head">
                <span>Monitor serie · 115200</span>
                <span><button data-act="monitor-reset">Reiniciar placa</button> <button data-act="clear-serial">Limpiar</button></span>
              </div>
              <div class="ide-console" id="ide-serial"></div>
              <form class="ide-send" id="ide-send">
                <input placeholder="Escribir al ESP32 y Enter (ej. tu nombre al arrancar)" autocomplete="off">
                <button type="submit">Enviar</button>
              </form>
            </div>
            <div class="ide-help">
              <b>Primera vez:</b> conecta el ESP32 por USB a tu PC y pulsa <b>Subir por USB</b> (Chrome o Edge).
              Eso instala el firmware que sabe actualizarse solo.<br>
              <b>Después:</b> <b>Subir por Wi-Fi</b> compila y envía el firmware al ESP32 sin cable
              (debe estar <code>ONLINE</code>).<br>
              Los cambios se guardan en el servidor y los ve todo el grupo. <b>Restaurar original</b> vuelve al firmware del repositorio.
            </div>
          </aside>
        </div>
      </div>`;
    document.body.appendChild(root);
    ui.root = root;
    ui.out = $('#ide-out');
    ui.serial = $('#ide-serial');
    ui.status = $('#ide-status');
    ui.progress = $('#ide-progress');
    ui.tabs = $('#ide-tabs');
    ui.chipBoard = $('#ide-chip-board');
    ui.chipFw = $('#ide-chip-fw');
    ui.chipCli = $('#ide-chip-cli');

    root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      const actions = {
        close, verify: () => verify().catch(() => {}), ota: () => uploadOta(), usb: () => uploadUsb(),
        monitor: () => toggleMonitor(), save: () => save(), restore: () => restore(),
        'clear-out': () => ui.out.replaceChildren(), 'clear-serial': () => ui.serial.replaceChildren(),
        'monitor-reset': () => resetBoard()
      };
      actions[act] && actions[act]();
    });
    $('#ide-send').addEventListener('submit', (e) => { e.preventDefault(); sendSerial(); });
    document.addEventListener('keydown', onKey);

    // Eventos en tiempo real del servidor (mismo socket del dashboard)
    socket.on('ide:log', (l) => out(l.kind === 'err' ? 'err' : l.kind === 'cmd' ? 'cmd' : '', l.text));
    socket.on('ide:done', (r) => { if (pendingCompile && pendingCompile.id === r.id) pendingCompile.resolve(r); });
    socket.on('ide:device', (d) => onDevice(d));
    socket.on('state', (d) => { board = { status: d.espStatus, version: d.version }; updateBoardChips(); checkOtaDone(); });
  }

  async function loadEditor() {
    loadCss(CM_BASE + '/lib/codemirror.css');
    loadCss(CM_BASE + '/theme/monokai.css');
    await loadScript(CM_BASE + '/lib/codemirror.js');
    await Promise.all([
      loadScript(CM_BASE + '/mode/clike/clike.js'),
      loadScript(CM_BASE + '/addon/edit/matchbrackets.js'),
      loadScript(CM_BASE + '/addon/edit/closebrackets.js')
    ]);
    const host = $('#ide-editor');
    host.replaceChildren();
    cm = window.CodeMirror(host, {
      theme: 'monokai', lineNumbers: true, indentUnit: 2, tabSize: 2, matchBrackets: true,
      autoCloseBrackets: true
    });
    cm.on('change', () => { changedSinceBuild = true; renderTabs(); });
  }

  async function loadSketch(files) {
    if (!files) {
      const data = await api('GET', '/api/arduino/sketch');
      files = data.files;
      $('#ide-sub').textContent = `ESP32 Dev Module · ${data.sketch}${data.modified ? ' · modificado por el grupo' : ' · versión del repositorio'}`;
    }
    for (const f of files) {
      const doc = window.CodeMirror.Doc(f.content, 'text/x-c++src');
      docs[f.name] = { doc, editable: f.editable, cleanGen: doc.changeGeneration() };
    }
    select(files[0].name);
    changedSinceBuild = true;
  }

  function select(name) {
    current = name;
    const d = docs[name];
    cm.swapDoc(d.doc);
    cm.setOption('readOnly', !d.editable);
    renderTabs();
    cm.refresh();
  }

  function renderTabs() {
    ui.tabs.replaceChildren(...Object.keys(docs).map((name) => {
      const d = docs[name];
      const t = document.createElement('div');
      t.className = 'ide-tab' + (name === current ? ' active' : '');
      t.textContent = name;
      if (!d.editable) { const s = document.createElement('span'); s.className = 'lock'; s.innerHTML = '<svg class="ico" aria-hidden="true"><use href="/images/iconos.svg#candado"/></svg>'; t.appendChild(s); }
      else if (!d.doc.isClean(d.cleanGen)) { const s = document.createElement('span'); s.className = 'dot'; s.textContent = '●'; t.appendChild(s); }
      t.onclick = () => select(name);
      return t;
    }));
  }

  function editableFiles() {
    const files = {};
    for (const [name, d] of Object.entries(docs)) if (d.editable) files[name] = d.doc.getValue();
    return files;
  }

  function markSaved() {
    for (const d of Object.values(docs)) d.cleanGen = d.doc.changeGeneration();
    renderTabs();
  }

  async function refreshCompiler() {
    try {
      const st = await api('GET', '/api/arduino/status');
      if (!st.cli) chip(ui.chipCli, 'Compilador: no instalado', 'bad');
      else if (!st.core) chip(ui.chipCli, 'Compilador: falta paquete esp32', 'bad');
      else if (st.busy) chip(ui.chipCli, `Compilando (${st.busy.user})`, 'warn');
      else chip(ui.chipCli, 'Compilador: listo', 'ok');
      if (!st.cli || !st.core) {
        out('err', 'El servidor todavía no tiene arduino-cli con el paquete esp32.');
        out('muted', 'En la VM, una sola vez:  cd ~/iot-dashboard && bash deploy/instalar-arduino-cli.sh');
      }
      return st;
    } catch (err) {
      chip(ui.chipCli, 'Compilador: error', 'bad');
      return null;
    }
  }

  // ----------------------------------------------------------------- acciones
  async function verify() {
    if (busy && !pendingCompile) throw new Error('ocupado');
    setBusy(true);
    setStatus('Compilando en el servidor...', 'work');
    progress('busy');
    out('cmd', `── Verificar · ${new Date().toLocaleTimeString()} ──`);
    try {
      const { id } = await api('POST', '/api/arduino/compile', { files: editableFiles() });
      const result = await new Promise((resolve) => { pendingCompile = { id, resolve }; });
      pendingCompile = null;
      if (!result.ok) {
        out('bad', '✖ ' + result.error + ' (revisa los mensajes en rojo de arriba)');
        setStatus('Error de compilación', 'bad');
        progress(0);
        throw reported(new Error(result.error));
      }
      lastBuild = { id: result.id, size: result.size };
      changedSinceBuild = false;
      markSaved();
      const size = result.size ? `${result.size.bytes.toLocaleString('es-PE')} bytes (${result.size.percent}% de la memoria)` : '';
      out('ok', `✔ Compilado sin errores ${size} en ${result.seconds} s`);
      setStatus('Compilado ✔', 'ok');
      progress(100);
      return lastBuild;
    } catch (err) {
      if (!err.reported) { out('bad', '✖ ' + err.message); setStatus(err.message, 'bad'); progress(0); }
      throw reported(err);
    } finally {
      pendingCompile = null;
      setBusy(false);
      refreshCompiler();
    }
  }

  async function ensureBuild() {
    if (lastBuild && !changedSinceBuild) return lastBuild;
    out('muted', 'Hay cambios sin compilar: compilando primero...');
    return verify();
  }

  async function uploadOta() {
    if (busy) return;
    if (board.status !== 'ONLINE') {
      out('bad', '✖ El ESP32 está OFFLINE: no puede recibir el firmware por Wi-Fi. Usa "Subir por USB".');
      setStatus('ESP32 OFFLINE', 'bad');
      return;
    }
    try {
      const b = await ensureBuild();
      setBusy(true);
      setStatus('Enviando al ESP32 por Wi-Fi...', 'work');
      progress('busy');
      await api('POST', '/api/arduino/ota', { id: b.id });
      otaWatch = { from: board.version, started: Date.now(), done: false };
      out('muted', 'El ESP32 descarga el firmware y se reinicia (unos 30-60 s). No lo desconectes.');
      setTimeout(() => {
        if (otaWatch && !otaWatch.done) {
          out('bad', '✖ El ESP32 no confirmó la actualización en 3 minutos. Revisa que esté encendido y con el firmware que soporta OTA (cárgalo una vez por USB).');
          setStatus('Sin confirmación del ESP32', 'bad');
          progress(0); setBusy(false); otaWatch = null;
        }
      }, 180000);
    } catch (err) {
      setBusy(false);
      progress(0);
      if (!err.reported) { out('bad', '✖ ' + err.message); setStatus(err.message, 'bad'); }
    }
  }

  function onDevice(d) {
    out('dev', `ESP32 → ${d.message}`);
    if (!otaWatch) return;
    if (/^ERROR/.test(d.message)) {
      setStatus('El ESP32 rechazó la actualización', 'bad');
      progress(0); setBusy(false); otaWatch = null;
    } else if (/^OK/.test(d.message)) {
      otaWatch.rebooting = true;
      setStatus('ESP32 reiniciando con el firmware nuevo...', 'work');
      // Si se cargó la misma versión, no cambia el número: basta con que vuelva ONLINE
      setTimeout(() => { if (otaWatch && otaWatch.rebooting) { otaWatch.sawOffline = true; checkOtaDone(); } }, 20000);
    }
  }

  function checkOtaDone() {
    if (!otaWatch || !otaWatch.rebooting) return;
    if (board.status !== 'ONLINE') { otaWatch.sawOffline = true; return; }
    const nueva = board.version && board.version !== otaWatch.from;
    if (nueva || otaWatch.sawOffline) {
      otaWatch.done = true;
      out('ok', `✔ ESP32 actualizado por Wi-Fi. Firmware: ${board.version}`);
      setStatus('Firmware actualizado ✔', 'ok');
      progress(100); setBusy(false); otaWatch = null;
    }
  }

  async function uploadUsb() {
    if (busy) return;
    if (!('serial' in navigator)) {
      out('bad', '✖ Este navegador no permite USB (Web Serial). Usa Google Chrome o Microsoft Edge en una PC.');
      return;
    }
    let port;
    try {
      // Se pide el puerto primero: el navegador solo lo permite justo después del clic
      port = await navigator.serial.requestPort();
    } catch {
      out('muted', 'Carga por USB cancelada (no se eligió puerto).');
      return;
    }
    await closeMonitor();
    let transport;
    try {
      const b = await ensureBuild();
      setBusy(true);
      setStatus('Preparando archivos...', 'work');
      const { files } = await api('GET', `/api/arduino/build/${b.id}/flash`);
      const fileArray = [];
      for (const f of files) {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error('No se pudo descargar ' + f.name);
        fileArray.push({ data: new Uint8Array(await res.arrayBuffer()), address: f.address });
        out('muted', `${f.name} → 0x${f.address.toString(16)} (${fileArray[fileArray.length - 1].data.length.toLocaleString('es-PE')} bytes)`);
      }

      const { ESPLoader, Transport } = await import(ESPTOOL);
      transport = new Transport(port, false);
      const terminal = { clean() {}, writeLine: (t) => out('', t), write: (t) => t.trim() && out('', t) };
      const loader = new ESPLoader({ transport, baudrate: 460800, romBaudrate: 115200, terminal });
      setStatus('Conectando con el ESP32 (si no responde, mantén BOOT)...', 'work');
      progress('busy');
      const chipName = await loader.main();
      out('cmd', 'Chip detectado: ' + chipName);
      setStatus('Grabando por USB...', 'work');
      const total = fileArray.reduce((a, f) => a + f.data.length, 0);
      const done = new Array(fileArray.length).fill(0);
      await loader.writeFlash({
        fileArray, flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true,
        reportProgress: (i, written, size) => {
          done[i] = (written / size) * fileArray[i].data.length;
          progress(Math.round((done.reduce((a, v) => a + v, 0) / total) * 100));
        }
      });
      await loader.after('hard_reset');
      out('ok', '✔ Firmware grabado por USB. El ESP32 se reinició.');
      setStatus('Cargado por USB ✔', 'ok');
      progress(100);
    } catch (err) {
      if (!err.reported) {
        out('bad', '✖ ' + err.message);
        out('muted', 'Si se queda en "Conectando", mantén pulsado el botón BOOT del ESP32 mientras conecta.');
        setStatus('Error al cargar por USB', 'bad');
        progress(0);
      }
    } finally {
      try { if (transport) await transport.disconnect(); } catch { /* ya cerrado */ }
      setBusy(false);
    }
  }

  // ----------------------------------------------------------------- monitor serie
  async function toggleMonitor() {
    const btn = $('[data-act="monitor"]');
    if (monitor) { await closeMonitor(); return; }
    if (!('serial' in navigator)) {
      out('bad', '✖ El monitor serie necesita Google Chrome o Microsoft Edge en una PC.');
      return;
    }
    let port;
    try { port = await navigator.serial.requestPort(); } catch { return; }
    try {
      await port.open({ baudRate: 115200 });
    } catch (err) {
      out('bad', '✖ No se pudo abrir el puerto: ' + err.message + ' (¿está abierto en Arduino IDE u otra pestaña?)');
      return;
    }
    $('#ide-monitor').hidden = false;
    btn.classList.add('active');
    monitor = { port, keepReading: true, writer: port.writable.getWriter() };
    line(ui.serial, 'muted', '── Monitor abierto ──');
    readLoop(monitor);
  }

  async function readLoop(m) {
    const decoder = new TextDecoder();
    let buffer = '';
    while (m.keepReading && m.port.readable) {
      m.reader = m.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await m.reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split(/\r?\n/);
          buffer = parts.pop();
          for (const p of parts) line(ui.serial, '', p);
        }
      } catch (err) {
        if (m.keepReading) line(ui.serial, 'err', 'Puerto desconectado: ' + err.message);
        m.keepReading = false;
      } finally {
        m.reader.releaseLock();
      }
    }
  }

  async function closeMonitor() {
    if (!monitor) return;
    const m = monitor;
    monitor = null;
    m.keepReading = false;
    try { await m.reader?.cancel(); } catch { /* */ }
    try { m.writer.releaseLock(); } catch { /* */ }
    try { await m.port.close(); } catch { /* */ }
    line(ui.serial, 'muted', '── Monitor cerrado ──');
    $('[data-act="monitor"]').classList.remove('active');
  }

  async function sendSerial() {
    const input = $('#ide-send input');
    if (!monitor) { line(ui.serial, 'err', 'Abre el monitor serie primero.'); return; }
    const text = input.value;
    await monitor.writer.write(new TextEncoder().encode(text + '\n'));
    line(ui.serial, 'cmd', '> ' + text);
    input.value = '';
  }

  async function resetBoard() {
    if (!monitor) { line(ui.serial, 'err', 'Abre el monitor serie primero.'); return; }
    await monitor.port.setSignals({ dataTerminalReady: false, requestToSend: true });
    await new Promise((r) => setTimeout(r, 120));
    await monitor.port.setSignals({ dataTerminalReady: false, requestToSend: false });
    line(ui.serial, 'muted', '── Placa reiniciada ──');
  }

  // ----------------------------------------------------------------- guardar / restaurar
  async function save() {
    try {
      await api('PUT', '/api/arduino/sketch', { files: editableFiles() });
      markSaved();
      out('ok', '✔ Guardado en el servidor.');
      setStatus('Guardado ✔', 'ok');
    } catch (err) {
      out('bad', '✖ ' + err.message);
    }
  }

  async function restore() {
    if (!confirm('¿Volver al firmware original del repositorio? Se pierden los cambios guardados del grupo.')) return;
    try {
      const data = await api('DELETE', '/api/arduino/sketch');
      for (const k of Object.keys(docs)) delete docs[k];
      await loadSketch(data.files);
      $('#ide-sub').textContent = 'ESP32 Dev Module · gowayki_esp32 · versión del repositorio';
      lastBuild = null;
      out('ok', '✔ Firmware original restaurado.');
      setStatus('Original restaurado', 'ok');
    } catch (err) {
      out('bad', '✖ ' + err.message);
    }
  }

  // ----------------------------------------------------------------- abrir / cerrar
  function onKey(e) {
    if (!ui.root.classList.contains('open')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); save(); }
    else if ((e.ctrlKey || e.metaKey) && k === 'r') { e.preventDefault(); if (!busy) verify().catch(() => {}); }
    else if (k === 'escape' && !busy) close();
  }

  async function close() {
    if (busy && !confirm('Hay una operación en curso. ¿Cerrar igual?')) return;
    await closeMonitor();
    ui.root.classList.remove('open');
    document.body.style.overflow = '';
  }

  let ready = null;
  async function open() {
    if (!ui.root) build();
    ui.root.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (!ready) {
      ready = (async () => {
        try {
          await loadEditor();
          await loadSketch();
          out('muted', 'Editor listo. Verificar compila en el servidor; Subir por Wi-Fi o por USB carga el ESP32.');
        } catch (err) {
          out('bad', '✖ ' + err.message);
          ready = null;
        }
      })();
    }
    await ready;
    try {
      const d = await api('GET', '/api/sensor');
      board = { status: d.espStatus, version: d.version };
    } catch { /* sin datos */ }
    updateBoardChips();
    refreshCompiler();
    if (cm) setTimeout(() => cm.refresh(), 50);
  }

  window.ArduinoIDE = { open };
})();
