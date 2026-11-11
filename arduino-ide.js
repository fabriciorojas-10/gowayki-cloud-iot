// ARDUINO-IDE del panel: editar, compilar (arduino-cli) y cargar el firmware del ESP32
// por USB (desde el navegador) o por Wi-Fi (OTA), sin abrir Arduino IDE.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const express = require('express');

const SKETCH = 'gowayki_esp32';
const EDITABLE = [`${SKETCH}.ino`, 'secrets.h'];
const READONLY = ['root_ca.h'];
const MAX_BUILDS = 3;
const COMPILE_TIMEOUT_MS = 10 * 60 * 1000;

module.exports = function arduinoIde({ app, io, requireAuth, baseDir, topics }) {
  const repoDir = path.join(baseDir, 'firmware', SKETCH);
  const dataDir = path.join(baseDir, 'data', 'arduino');
  const savedDir = path.join(dataDir, 'sketch');
  const cacheDir = path.join(dataDir, 'cache');
  const buildsDir = path.join(dataDir, 'builds');
  const fqbn = process.env.ARDUINO_FQBN || 'esp32:esp32:esp32';
  const publicUrl = (process.env.PUBLIC_URL || 'https://172-214-154-175.sslip.io').replace(/\/$/, '');

  let busy = null;      // compilación en curso: { user, started }
  const builds = [];    // últimas compilaciones exitosas: { id, token, files, size, user, at }
  let statusCache = null;

  // Librerías del editor y del cargador USB, servidas desde node_modules (sin CDN)
  app.use('/vendor/codemirror', express.static(path.join(baseDir, 'node_modules', 'codemirror')));
  app.use('/vendor/esptool', express.static(path.join(baseDir, 'node_modules', 'esptool-js')));

  function cliPath() {
    if (process.env.ARDUINO_CLI) return process.env.ARDUINO_CLI;
    const local = path.join(os.homedir(), '.local', 'bin', 'arduino-cli');
    return fs.existsSync(local) ? local : 'arduino-cli';
  }

  function run(args, timeout = 30000) {
    return new Promise((resolve) => {
      execFile(cliPath(), args, { timeout }, (err, stdout, stderr) => resolve({ err, stdout, stderr }));
    });
  }

  async function compilerStatus() {
    if (statusCache && Date.now() - statusCache.at < 60000) return statusCache.value;
    const v = await run(['version']);
    let value = { cli: null, core: false, pubsub: false };
    if (!v.err) {
      value.cli = v.stdout.trim().split('\n')[0];
      const cores = await run(['core', 'list', '--format', 'json']);
      value.core = !cores.err && /"esp32:esp32"/.test(cores.stdout);
      const libs = await run(['lib', 'list', '--format', 'json']);
      value.pubsub = !libs.err && /PubSubClient/i.test(libs.stdout);
    }
    statusCache = { at: Date.now(), value };
    return value;
  }

  async function readSketch() {
    const files = [];
    for (const name of [...EDITABLE, ...READONLY]) {
      const saved = path.join(savedDir, name);
      const editable = EDITABLE.includes(name);
      let file = editable && fs.existsSync(saved) ? saved : path.join(repoDir, name);
      // secrets.h no está en el repositorio: si nadie lo guardó todavía, se parte de la plantilla
      if (name === 'secrets.h' && !fs.existsSync(file)) file = path.join(repoDir, 'secrets.example.h');
      files.push({ name, editable, content: await fsp.readFile(file, 'utf8') });
    }
    return files;
  }

  function cleanFiles(input) {
    const out = {};
    for (const name of EDITABLE) {
      const content = input && typeof input[name] === 'string' ? input[name] : null;
      if (content === null) throw new Error(`Falta el archivo ${name}`);
      if (content.length > 200000) throw new Error(`${name} es demasiado grande`);
      out[name] = content;
    }
    return out;
  }

  async function saveSketch(files) {
    await fsp.mkdir(savedDir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      await fsp.writeFile(path.join(savedDir, name), content);
    }
  }

  async function pruneBuilds() {
    while (builds.length > MAX_BUILDS) {
      const old = builds.shift();
      await fsp.rm(path.join(buildsDir, old.id), { recursive: true, force: true });
    }
  }

  async function findBootApp0() {
    const root = path.join(os.homedir(), '.arduino15', 'packages', 'esp32', 'hardware', 'esp32');
    try {
      for (const version of await fsp.readdir(root)) {
        const f = path.join(root, version, 'tools', 'partitions', 'boot_app0.bin');
        if (fs.existsSync(f)) return f;
      }
    } catch { /* sin core */ }
    return null;
  }

  // Archivos a grabar por USB. El "merged" ya trae bootloader, particiones, otadata y app.
  async function flashLayout(outDir) {
    const name = `${SKETCH}.ino`;
    const merged = path.join(outDir, `${name}.merged.bin`);
    if (fs.existsSync(merged)) return [{ file: `${name}.merged.bin`, address: 0x0 }];
    const parts = [
      { file: `${name}.bootloader.bin`, address: 0x1000 },
      { file: `${name}.partitions.bin`, address: 0x8000 },
      { file: `${name}.bin`, address: 0x10000 }
    ];
    const bootApp0 = await findBootApp0();
    if (bootApp0) {
      await fsp.copyFile(bootApp0, path.join(outDir, 'boot_app0.bin'));
      parts.splice(2, 0, { file: 'boot_app0.bin', address: 0xe000 });
    }
    return parts.filter((p) => fs.existsSync(path.join(outDir, p.file)));
  }

  function emitTo(sid, event, data) {
    io.to(sid).emit(event, data);
  }

  // ---------------------------------------------------------------- API

  app.get('/api/arduino/status', requireAuth, async (req, res) => {
    const st = await compilerStatus();
    const last = builds[builds.length - 1];
    res.json({
      ...st, fqbn, busy,
      lastBuild: last ? { id: last.id, size: last.size, user: last.user, at: last.at } : null
    });
  });

  app.get('/api/arduino/sketch', requireAuth, async (req, res) => {
    try {
      res.json({
        sketch: SKETCH,
        modified: EDITABLE.some((n) => fs.existsSync(path.join(savedDir, n))),
        files: await readSketch()
      });
    } catch (err) {
      res.status(500).json({ error: `No se pudo leer el firmware: ${err.message}` });
    }
  });

  app.put('/api/arduino/sketch', requireAuth, async (req, res) => {
    try {
      await saveSketch(cleanFiles(req.body.files));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/arduino/sketch', requireAuth, async (req, res) => {
    await fsp.rm(savedDir, { recursive: true, force: true });
    res.json({ ok: true, files: await readSketch() });
  });

  app.post('/api/arduino/compile', requireAuth, async (req, res) => {
    if (busy) return res.status(409).json({ error: `Ya hay una compilación en curso (${busy.user}). Espera a que termine.` });
    let files;
    try { files = cleanFiles(req.body.files); } catch (err) { return res.status(400).json({ error: err.message }); }

    const st = await compilerStatus();
    if (!st.cli) return res.status(503).json({ error: 'arduino-cli no está instalado en el servidor. Ejecuta deploy/instalar-arduino-cli.sh en la VM.' });
    if (!st.core) return res.status(503).json({ error: 'Falta el paquete esp32 en arduino-cli. Ejecuta deploy/instalar-arduino-cli.sh en la VM.' });

    const sid = req.sessionID;
    const user = req.link.user;
    const id = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const srcDir = path.join(buildsDir, id, 'src', SKETCH);
    const outDir = path.join(buildsDir, id, 'out');
    await fsp.mkdir(srcDir, { recursive: true });
    await fsp.mkdir(outDir, { recursive: true });
    await fsp.mkdir(cacheDir, { recursive: true });
    for (const [name, content] of Object.entries(files)) await fsp.writeFile(path.join(srcDir, name), content);
    for (const name of READONLY) await fsp.copyFile(path.join(repoDir, name), path.join(srcDir, name));

    busy = { user, started: Date.now() };
    res.status(202).json({ ok: true, id });

    const args = ['compile', '--fqbn', fqbn, '--build-path', cacheDir, '--output-dir', outDir, '--warnings', 'default', srcDir];
    emitTo(sid, 'ide:log', { kind: 'cmd', text: `$ arduino-cli compile --fqbn ${fqbn} ${SKETCH}  (compilando ${user})` });
    const child = spawn(cliPath(), args);
    let output = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), COMPILE_TIMEOUT_MS);
    const pipe = (kind) => (chunk) => {
      const text = chunk.toString();
      output += text;
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.split(path.dirname(srcDir) + path.sep).join('').split(cacheDir).join('<build>');
        if (line.trim()) emitTo(sid, 'ide:log', { kind, text: line });
      }
    };
    child.stdout.on('data', pipe('out'));
    child.stderr.on('data', pipe('err'));

    let finished = false;
    const finish = async (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const seconds = (Date.now() - busy.started) / 1000;
      busy = null;
      if (code !== 0) {
        await fsp.rm(path.join(buildsDir, id), { recursive: true, force: true });
        emitTo(sid, 'ide:done', { ok: false, id, error: code === null ? 'Compilación cancelada (tiempo excedido)' : `arduino-cli terminó con código ${code}` });
        return;
      }
      const m = output.match(/uses (\d+) bytes \((\d+)%\)/);
      const size = m ? { bytes: Number(m[1]), percent: Number(m[2]) } : null;
      const layout = await flashLayout(outDir);
      const appBin = path.join(outDir, `${SKETCH}.ino.bin`);
      if (!fs.existsSync(appBin) || layout.length === 0) {
        emitTo(sid, 'ide:done', { ok: false, id, error: 'La compilación no generó los archivos .bin' });
        return;
      }
      const build = { id, token: crypto.randomBytes(16).toString('hex'), layout, size, user, at: new Date().toISOString() };
      builds.push(build);
      await pruneBuilds();
      await saveSketch(files);
      emitTo(sid, 'ide:done', { ok: true, id, size, seconds: Math.round(seconds) });
    };
    child.on('error', (err) => { emitTo(sid, 'ide:log', { kind: 'err', text: err.message }); finish(-1); });
    child.on('close', finish);
  });

  function findBuild(id) {
    return builds.find((b) => b.id === id);
  }

  // Lista de archivos para grabar por USB (la página los descarga y usa esptool-js)
  app.get('/api/arduino/build/:id/flash', requireAuth, (req, res) => {
    const build = findBuild(req.params.id);
    if (!build) return res.status(404).json({ error: 'Compilación no encontrada. Vuelve a verificar.' });
    res.json({
      files: build.layout.map((p) => ({ address: p.address, name: p.file, url: `/api/arduino/build/${build.id}/file/${encodeURIComponent(p.file)}` }))
    });
  });

  app.get('/api/arduino/build/:id/file/:name', requireAuth, (req, res) => {
    const build = findBuild(req.params.id);
    const entry = build && build.layout.find((p) => p.file === req.params.name);
    if (!entry) return res.status(404).end();
    res.sendFile(path.join(buildsDir, build.id, 'out', entry.file));
  });

  // Descarga para el ESP32 (OTA). Sin sesión: lo protege un token aleatorio por compilación.
  app.get('/ota/:token.bin', (req, res) => {
    const build = builds.find((b) => b.token === req.params.token);
    if (!build) return res.status(404).end();
    res.sendFile(path.join(buildsDir, build.id, 'out', `${SKETCH}.ino.bin`));
  });

  app.post('/api/arduino/ota', requireAuth, (req, res) => {
    const build = findBuild(String(req.body.id || ''));
    if (!build) return res.status(404).json({ error: 'Compilación no encontrada. Vuelve a verificar.' });
    const url = `${publicUrl}/ota/${build.token}.bin`;
    req.link.client.publish(topics.ota, url, { qos: 1, retain: false }, (err) => {
      if (err) return res.status(502).json({ error: err.message });
      emitTo(req.sessionID, 'ide:log', { kind: 'cmd', text: `→ Orden OTA enviada por MQTT (${topics.ota}). El ESP32 descargará el firmware por HTTPS.` });
      res.json({ ok: true });
    });
  });
};
