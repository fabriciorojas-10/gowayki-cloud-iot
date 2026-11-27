#!/usr/bin/env python3
"""Genera los flujos de Node-RED de la semana 14 (Retos 2 y 3), uno por integrante.

Uso:  python3 generar-flujos.py      (escribe flows-integrantes/flows-<nombre>.json)

Cada archivo es individual: su propia base (iot_planta_<nombre>), su bróker (broker_<nombre>,
el mismo id que en la semana 11, así se reutiliza el que ya tiene usuario y clave) y solo
escucha los tópicos de su ESP32: planta/<nombre>/...
El código de cada nodo function está aquí para poder revisarlo y versionarlo cómodamente.
"""
import json
from pathlib import Path

INTEGRANTES = {  # usuario MQTT -> nombre para mostrar
    "sebastian": "Sebastian", "nicolas": "Nicolás", "leonardo": "Leonardo",
    "avril": "Avril", "sharon": "Sharon",
}

nodes = []


def add(**n):
    nodes.append(n)
    return n


def fn(id, z, name, code, x, y, wires, outputs=1, info=""):
    return add(id=id, type="function", z=z, name=name, func=code.strip() + "\n", outputs=outputs,
               timeout=0, noerr=0, initialize="", finalize="", libs=[], x=x, y=y, wires=wires, info=info)


def mysql(id, z, name, x, y, wires):
    return add(id=id, type="mysql", z=z, mydb=DB, name=name, x=x, y=y, wires=wires)


def mqtt_in(id, z, name, topic, x, y, wires):
    return add(id=id, type="mqtt in", z=z, name=name, topic=topic, qos="1", datatype="json",
               broker=BROKER, nl=False, rap=True, rh=0, inputs=0, x=x, y=y, wires=wires)


def mqtt_out(id, z, name, x, y):
    return add(id=id, type="mqtt out", z=z, name=name, topic="", qos="1", retain="false",
               respTopic="", contentType="", userProps="", correl="", expiry="", broker=BROKER,
               x=x, y=y, wires=[])


def debug(id, z, name, x, y, prop="payload"):
    return add(id=id, type="debug", z=z, name=name, active=True, tosidebar=True, console=False,
               tostatus=True, complete=prop, targetType="msg", statusVal=prop, statusType="auto",
               x=x, y=y, wires=[])


def inject(id, z, name, topic, payload, x, y, wires):
    return add(id=id, type="inject", z=z, name=name,
               props=[{"p": "payload"}, {"p": "topic", "vt": "str"}],
               repeat="", crontab="", once=False, onceDelay=0.1, topic=topic,
               payload=json.dumps(payload, ensure_ascii=False), payloadType="json", x=x, y=y, wires=wires)


def comment(id, z, name, info, x, y):
    return add(id=id, type="comment", z=z, name=name, info=info, x=x, y=y, wires=[])


def construir(u, nombre):
    """Crea los nodos del integrante u. Los ids llevan el usuario para no chocar entre archivos."""
    global BROKER, DB, T2, T3
    nodes.clear()
    BROKER, DB = f"broker_{u}", f"db_{u}"
    T2, T3 = f"tab_s14_reto2_{u}", f"tab_s14_reto3_{u}"
    base = f"iot_planta_{u}"

    # ---------------------------------------------------------------- configuración
    add(id=T2, type="tab", label=f"S14 Reto 2 - CRUD ({nombre})", disabled=False,
        info=f"4 pulsadores del ESP32 de {nombre} -> MQTT -> Node-RED -> MySQL ({base}.registros).")
    add(id=T3, type="tab", label=f"S14 Reto 3 - Acceso ({nombre})", disabled=False,
        info=f"Usuario y clave desde el Monitor Serie del ESP32, validados contra {base}.usuarios.")
    add(id=BROKER, type="mqtt-broker", name=f"Bróker MQTTS ({u})", broker="172-214-154-175.sslip.io",
        port="8883", clientid="", autoConnect=True, usetls=True, protocolVersion="4", keepalive="30",
        cleansession=True, autoUnsubscribe=True, birthTopic="", birthQos="0", birthPayload="", birthMsg={},
        closeTopic="", closeQos="0", closePayload="", closeMsg={}, willTopic="", willQos="0",
        willPayload="", willMsg={}, userProps="", sessionExpiry="")
    add(id=DB, type="MySQLdatabase", name=f"MySQL {base}", host="127.0.0.1", port="3306",
        db=base, tz="", charset="UTF8MB4_UNICODE_CI")

    # ---------------------------------------------------------------- Reto 2: CRUD
    comment("c2", T2, f"Reto 2 ({nombre}) — ESP32 publica en planta/{u}/crud/cmd y recibe en planta/{u}/crud/resp",
            "Botón 1 CREATE, Botón 2 READ, Botón 3 UPDATE (último registro), Botón 4 DELETE (último registro).\n"
            "Los inject de la izquierda simulan los botones sin hardware.", 420, 40)

    mqtt_in("r2_in", T2, "Botonera ESP32", f"planta/{u}/crud/cmd", 140, 120, [["r2_prep"]])
    for i, (op, extra) in enumerate([("CREATE", {"incidencia": "Prueba desde Node-RED", "area": "Línea 1", "valor": 50}),
                                     ("READ", {"limite": 5}),
                                     ("UPDATE", {"estado": "RESUELTA", "valor": 99}),
                                     ("DELETE", {})]):
        inject(f"r2_inj{i}", T2, f"Simular {op}", f"planta/{u}/crud/cmd",
               {"op": op, "operador": u, **extra}, 150, 180 + i * 40, [["r2_prep"]])

    fn("r2_prep", T2, "Preparar SQL", r"""
    // Entrada: {"op":"CREATE|READ|UPDATE|DELETE", ...} desde planta/<dispositivo>/crud/cmd
    // Salida 1: consulta directa (CREATE, READ)   Salida 2: primero busca el último registro (UPDATE, DELETE)
    const p = (msg.payload && typeof msg.payload === 'object') ? msg.payload : {};
    const op = String(p.op || '').trim().toUpperCase();
    const dispositivo = String(msg.topic || '').split('/')[1] || 'esp32';
    const texto = (v, def, max) => String(v ?? def).trim().slice(0, max) || def;

    msg.op = op;
    msg.dispositivo = dispositivo;
    msg.pedido = p;
    msg.respuesta = `planta/${dispositivo}/crud/resp`;
    node.status({ fill: 'blue', shape: 'dot', text: `${dispositivo}: ${op}` });

    switch (op) {
      case 'CREATE':
        msg.topic = 'INSERT INTO registros (dispositivo, operador, area, incidencia, valor) VALUES (?, ?, ?, ?, ?)';
        msg.payload = [dispositivo, texto(p.operador, dispositivo, 40), texto(p.area, 'Planta', 40),
                       texto(p.incidencia, 'Incidencia sin detalle', 120), parseInt(p.valor, 10) || 0];
        return [msg, null];
      case 'READ': {
        const limite = Math.min(Math.max(parseInt(p.limite, 10) || 5, 1), 10);
        msg.topic = `SELECT id, operador, area, incidencia, estado, valor,
                            DATE_FORMAT(creado, '%d/%m %H:%i:%s') AS creado
                     FROM registros ORDER BY id DESC LIMIT ?`;
        msg.payload = [limite];
        return [msg, null];
      }
      case 'UPDATE':
      case 'DELETE':
        msg.topic = 'SELECT id, operador, incidencia, estado, valor FROM registros ORDER BY id DESC LIMIT 1';
        msg.payload = [];
        return [null, msg];
      default:
        node.warn(`Operación desconocida: "${p.op}"`);
        return null;
    }
    """, 380, 200, [["r2_sql", "r2_dbg_sql"], ["r2_ultimo"]], outputs=2)
    debug("r2_dbg_sql", T2, "SQL enviado a MySQL", 640, 100, prop="topic")

    mysql("r2_sql", T2, "INSERT / SELECT", 640, 160, [["r2_resp"]])
    mysql("r2_ultimo", T2, "Buscar último registro", 660, 240, [["r2_sobre"]])

    fn("r2_sobre", T2, "UPDATE / DELETE del último", r"""
    // msg.payload = [fila del último registro] (o vacío si la tabla no tiene filas)
    const fila = Array.isArray(msg.payload) ? msg.payload[0] : null;
    if (!fila) {
      msg.payload = { vacia: true };
      return [null, msg];          // directo a "Responder"
    }
    msg.registro = fila;
    const p = msg.pedido || {};
    if (msg.op === 'UPDATE') {
      const estados = ['ABIERTA', 'EN PROCESO', 'RESUELTA'];
      const pedido = String(p.estado || '').toUpperCase();
      // Si el ESP32 no manda estado, avanza al siguiente: ABIERTA -> EN PROCESO -> RESUELTA
      const estado = estados.includes(pedido) ? pedido
                   : estados[Math.min(estados.indexOf(fila.estado) + 1, estados.length - 1)];
      const valor = p.valor !== undefined ? (parseInt(p.valor, 10) || 0) : fila.valor;
      msg.nuevo = { estado, valor };
      msg.topic = 'UPDATE registros SET estado = ?, valor = ? WHERE id = ?';
      msg.payload = [estado, valor, fila.id];
    } else {
      msg.topic = 'DELETE FROM registros WHERE id = ?';
      msg.payload = [fila.id];
    }
    return [msg, null];
    """, 920, 240, [["r2_mod", "r2_dbg_sql"], ["r2_resp"]], outputs=2)

    mysql("r2_mod", T2, "UPDATE / DELETE", 1170, 220, [["r2_resp"]])

    fn("r2_resp", T2, "Responder al ESP32", r"""
    // Arma un texto listo para imprimir en el Monitor Serie del ESP32
    const r = msg.payload;
    let t;
    switch (msg.op) {
      case 'CREATE':
        t = `[CREATE] OK: registro #${r.insertId} insertado (${msg.pedido.incidencia || 'sin detalle'})`;
        break;
      case 'READ':
        if (!r.length) { t = '[READ] La tabla registros está vacía'; break; }
        t = `[READ] Últimos ${r.length} registro(s):\n` + r.map(f =>
          `  #${f.id} | ${f.creado} | ${f.operador} | ${f.area} | ${f.incidencia} | ${f.estado} | valor=${f.valor}`
        ).join('\n');
        break;
      case 'UPDATE':
        t = r.vacia ? '[UPDATE] No hay registros para modificar'
          : `[UPDATE] OK: #${msg.registro.id} ${msg.registro.estado} -> ${msg.nuevo.estado}, valor ${msg.registro.valor} -> ${msg.nuevo.valor}`;
        break;
      case 'DELETE':
        t = r.vacia ? '[DELETE] No hay registros para eliminar'
          : `[DELETE] OK: eliminado #${msg.registro.id} (${msg.registro.incidencia})`;
        break;
    }
    node.status({ fill: 'green', shape: 'dot', text: `${msg.dispositivo}: ${msg.op} OK` });
    return { topic: msg.respuesta, payload: t };
    """, 1420, 160, [["r2_out", "r2_dbg"]])

    mqtt_out("r2_out", T2, f"planta/{u}/crud/resp", 1690, 140)
    debug("r2_dbg", T2, "Respuesta", 1650, 200)

    add(id="r2_catch", type="catch", z=T2, name="Errores SQL", scope=["r2_sql", "r2_ultimo", "r2_mod"],
        uncaught=False, x=380, y=340, wires=[["r2_err"]])
    fn("r2_err", T2, "Avisar error", r"""
    node.status({ fill: 'red', shape: 'ring', text: msg.error.message });
    return { topic: msg.respuesta, payload: `[${msg.op}] ERROR en MySQL: ${msg.error.message}` };
    """, 620, 340, [["r2_out", "r2_dbg"]])

    # ---------------------------------------------------------------- Reto 3: control de acceso
    comment("c3", T3, f"Reto 3 ({nombre}) — ESP32 publica en planta/{u}/acceso/req y recibe PERMITIDO;… o DENEGADO;… en planta/{u}/acceso/resp",
            "La clave se compara como SHA2(clave,256) dentro de MySQL. Cada intento queda en la tabla accesos.", 440, 40)

    mqtt_in("r3_in", T3, "Barrera ESP32", f"planta/{u}/acceso/req", 140, 120, [["r3_prep"]])
    for i, (name, usr, c) in enumerate([("Correcto admin", "admin", "Admin2026"),
                                      ("Clave incorrecta", "admin", "1234"),
                                      ("Usuario inactivo", "visitante", "Planta2026"),
                                      ("No existe", "intruso", "x")]):
        inject(f"r3_inj{i}", T3, name, f"planta/{u}/acceso/req", {"usuario": usr, "clave": c},
               150, 180 + i * 40, [["r3_prep"]])

    fn("r3_prep", T3, "Preparar consulta", r"""
    // Entrada: {"usuario":"...","clave":"..."}. Consulta parametrizada (sin riesgo de inyección SQL)
    const p = (msg.payload && typeof msg.payload === 'object') ? msg.payload : {};
    msg.dispositivo = String(msg.topic || '').split('/')[1] || 'esp32';
    msg.respuesta = `planta/${msg.dispositivo}/acceso/resp`;
    msg.usuario = String(p.usuario ?? '').trim().slice(0, 40);
    const clave = String(p.clave ?? '').slice(0, 64);

    msg.topic = `SELECT nombre, activo, clave_hash = SHA2(?, 256) AS clave_ok
                 FROM usuarios WHERE usuario = ? LIMIT 1`;
    msg.payload = [clave, msg.usuario];
    return msg;
    """, 380, 200, [["r3_sql"]])

    mysql("r3_sql", T3, "Validar en usuarios", 620, 200, [["r3_decide"]])

    fn("r3_decide", T3, "Decidir acceso", r"""
    // Salida 1: orden al ESP32   Salida 2: registro del intento en la tabla accesos
    const f = Array.isArray(msg.payload) ? msg.payload[0] : null;
    let ok = false, motivo, aviso;
    if (!f)               { motivo = 'Usuario no existe'; aviso = 'Usuario o contraseña incorrectos'; }
    else if (!f.clave_ok) { motivo = 'Clave incorrecta';  aviso = 'Usuario o contraseña incorrectos'; }
    else if (!f.activo)   { motivo = 'Usuario inactivo';  aviso = 'Usuario deshabilitado'; }
    else                  { ok = true; motivo = 'Credenciales válidas'; aviso = f.nombre; }

    const resultado = ok ? 'PERMITIDO' : 'DENEGADO';
    node.status({ fill: ok ? 'green' : 'red', shape: 'dot', text: `${msg.usuario}: ${resultado} (${motivo})` });

    const orden = { topic: msg.respuesta, payload: `${resultado};${aviso}` };
    const log = {
      topic: 'INSERT INTO accesos (dispositivo, usuario, resultado, motivo) VALUES (?, ?, ?, ?)',
      payload: [msg.dispositivo, msg.usuario || '(vacío)', resultado, motivo]
    };
    return [orden, log];
    """, 860, 200, [["r3_out", "r3_dbg"], ["r3_log"]], outputs=2)

    mqtt_out("r3_out", T3, f"planta/{u}/acceso/resp", 1150, 160)
    debug("r3_dbg", T3, "Respuesta", 1100, 220)
    mysql("r3_log", T3, "Guardar intento en accesos", 1130, 280, [[]])

    add(id="r3_catch", type="catch", z=T3, name="Errores SQL", scope=["r3_sql", "r3_log"], uncaught=False,
        x=380, y=360, wires=[["r3_err"]])
    fn("r3_err", T3, "Denegar por error", r"""
    node.status({ fill: 'red', shape: 'ring', text: msg.error.message });
    if (!msg.respuesta) return null;      // error al guardar el log: la respuesta ya se envió
    return { topic: msg.respuesta, payload: 'DENEGADO;Error en el servidor de base de datos' };
    """, 620, 360, [["r3_out", "r3_dbg"]])

    pre = f"s14{u}_"
    fijos = {BROKER, DB, T2, T3}
    ren = {n["id"]: (n["id"] if n["id"] in fijos else pre + n["id"]) for n in nodes}
    for n in nodes:
        n["id"] = ren[n["id"]]
        if "wires" in n:
            n["wires"] = [[ren[w] for w in salida] for salida in n["wires"]]
        if "scope" in n:
            n["scope"] = [ren[x] for x in n["scope"]]
    return list(nodes)


# ---------------------------------------------------------------- salida
carpeta = Path(__file__).with_name("flows-integrantes")
carpeta.mkdir(exist_ok=True)
for u, nombre in INTEGRANTES.items():
    out = carpeta / f"flows-{u}.json"
    out.write_text(json.dumps(construir(u, nombre), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{out.relative_to(Path(__file__).parent)}: {len(nodes)} nodos")
