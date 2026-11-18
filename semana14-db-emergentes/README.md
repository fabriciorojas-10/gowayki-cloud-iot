# Semana 14: Bases de datos con MariaDB, phpMyAdmin y Node-RED

MariaDB corre en la misma VM de Azure que Mosquitto, Node-RED y el panel (`172-214-154-175.sslip.io`). phpMyAdmin se publica en el mismo NGINX con HTTPS. El ESP32 no se conecta directo a la base de datos: le habla a Node-RED por **MQTTS** con los mismos usuarios del grupo, y Node-RED es el único que consulta MariaDB.

```text
ESP32 (botonera / barrera) ──MQTTS 8883──► Mosquitto ──► Node-RED ──127.0.0.1:3306──► MariaDB (iot_planta)
        ▲                                                   │                              ▲
        └────────── respuesta planta/<usuario>/…/resp ◄─────┘        Navegador ──HTTPS──► NGINX /phpmyadmin/
```

| Archivo | Para qué |
|---|---|
| `deploy/01-instalar-mariadb.sh` | Reto 1: instala MariaDB y lo deja escuchando solo en `127.0.0.1` |
| `deploy/02-crear-base-y-usuario.sh` | Reto 1: crea `iot_planta`, sus tablas y el usuario dedicado `nodered` |
| `deploy/03-instalar-phpmyadmin.sh` | Reto 1: instala phpMyAdmin con PHP-FPM y lo publica en NGINX, en `/phpmyadmin/` |
| `deploy/nginx-phpmyadmin.conf` | Bloque de NGINX que instala el script anterior (de referencia) |
| `sql/iot_planta.sql` | Tablas `registros`, `usuarios` y `accesos`, y credenciales de prueba |
| `flows-semana14.json` | Flujos de Node-RED de los Retos 2 y 3, listos para importar |
| `generar-flujos.py` | Genera `flows-semana14.json` (ahí está el código de cada nodo function) |
| `firmware/reto2_crud_esp32/` | ESP32 con los 4 pulsadores CRUD |
| `firmware/reto3_acceso_esp32/` | ESP32 con LED verde, LED rojo y servo (barrera) |

---

## Reto 1: MariaDB y phpMyAdmin en la VM

En la VM, dentro de la carpeta del repositorio (`~/iot-dashboard`), en esta rama:

```bash
cd ~/iot-dashboard && git fetch origin semana14-DB-EMERGENTES && git checkout semana14-DB-EMERGENTES
```

**1. Instalar MariaDB**

```bash
sudo bash semana14-db-emergentes/deploy/01-instalar-mariadb.sh
```

**2. Asegurar la instalación** (es parte del entregable, se hace a mano):

```bash
sudo mysql_secure_installation
```

| Pregunta | Respuesta |
|---|---|
| Enter current password for root | *(Enter, está vacía)* |
| Switch to unix_socket authentication | `n` (root ya entra solo con `sudo mysql`) |
| Change the root password? | `y` y una clave fuerte |
| Remove anonymous users? | `y` |
| Disallow root login remotely? | `y` |
| Remove test database and access to it? | `y` |
| Reload privilege tables now? | `y` |

**3. Crear la base `iot_planta` y el usuario dedicado `nodered`** (pide la clave por teclado, de 8 caracteres o más):

```bash
sudo bash semana14-db-emergentes/deploy/02-crear-base-y-usuario.sh
```

El usuario `nodered@localhost` tiene permisos solo sobre `iot_planta.*`. Lo usan Node-RED y phpMyAdmin. El puerto 3306 **no** se abre en Azure, porque Node-RED está en la misma VM.

**4. Instalar phpMyAdmin en NGINX**

```bash
sudo bash semana14-db-emergentes/deploy/03-instalar-phpmyadmin.sh
```

El script:

- instala PHP-FPM y phpMyAdmin sin Apache, que chocaría con NGINX en el puerto 80;
- copia `nginx-phpmyadmin.conf` a `/etc/nginx/snippets/`;
- agrega `include snippets/phpmyadmin.conf;` al server 443 de `/etc/nginx/sites-available/gowayki`, después de guardar un respaldo `.bak-fecha`;
- ejecuta `nginx -t` y recarga NGINX.

**Observable:** abre `https://172-214-154-175.sslip.io/phpmyadmin/`, inicia sesión con `nodered` y su clave, y muestra la base `iot_planta` con sus tablas `registros`, `usuarios` y `accesos`.

> El panel, Node-RED y `/ui/` siguen igual: solo se agrega la ruta `/phpmyadmin/`. phpMyAdmin queda expuesto a Internet, así que usa una clave fuerte para `nodered` y no habilites el login de `root` desde phpMyAdmin.

---

## Node-RED: instalar el nodo MySQL e importar los flujos

```bash
cd ~/.node-red && npm install node-red-node-mysql && pm2 restart nodered
```

También puedes instalarlo desde el editor: ☰ → **Manage palette** → **Install** → `node-red-node-mysql`.

1. `http://172-214-154-175.sslip.io:1880` → ☰ **Import** → `flows-semana14.json` → **Import**. Se crean dos pestañas: **S14 Reto 2** y **S14 Reto 3**.
   - Si Node-RED avisa que el nodo *Bróker de la clase (MQTTS)* ya existe, elige no reemplazarlo. Es el mismo de la semana 11 y ya tiene su usuario y clave.
2. Doble clic en cualquier nodo naranja de MariaDB → lápiz de **MariaDB iot_planta**:
   - Host `127.0.0.1`, puerto `3306`, base de datos `iot_planta`.
   - Usuario `nodered` y su clave → **Update**.
3. Si el bróker es nuevo, ponle el usuario y la clave MQTT en la pestaña **Security**.
4. **Deploy**. Los nodos MySQL deben quedar en verde (*connected* / *OK*).

Cada pestaña trae nodos **inject** que simulan el ESP32 (dispositivo `prueba`). Con ellos puedes probar todo desde el panel **Debug** antes de armar el circuito.

Los tópicos llevan el usuario MQTT del ESP32 (`planta/sharon/...`, `planta/avril/...`, etc.). Así un solo flujo atiende a los 5 integrantes a la vez y cada uno recibe solo sus respuestas. El flujo se importa **una vez** para todo el grupo.

---

## Reto 2: CRUD con 4 pulsadores

| Botón | GPIO | Operación | SQL que ejecuta Node-RED |
|---|---|---|---|
| 1 | 32 | CREATE | `INSERT INTO registros (...) VALUES (?, ?, ?, ?, ?)` con una incidencia, un área y un valor |
| 2 | 33 | READ | `SELECT ... FROM registros ORDER BY id DESC LIMIT 5` → filas al Monitor Serie |
| 3 | 25 | UPDATE | `UPDATE registros SET estado = ?, valor = ? WHERE id = <último>` (ABIERTA → EN PROCESO → RESUELTA) |
| 4 | 26 | DELETE | `DELETE FROM registros WHERE id = <último>` |

**Circuito:** cada pulsador va del GPIO a **GND**. El firmware usa la resistencia *pull-up* interna, así que no hace falta resistencia externa.

| Tópico | Sentido | Contenido |
|---|---|---|
| `planta/<usuario>/crud/cmd` | ESP32 → Node-RED | `{"op":"CREATE","operador":"sharon","incidencia":"Fuga de aceite","area":"Línea 1","valor":42}` |
| `planta/<usuario>/crud/resp` | Node-RED → ESP32 | Texto con el resultado, por ejemplo `[CREATE] OK: registro #7 insertado (Fuga de aceite)` |

Firmware: `firmware/reto2_crud_esp32/`. Ajusta `MQTT_USER` en `secrets.h` con tu usuario. Necesita la librería **PubSubClient**. En el Monitor Serie (115200 baudios) también puedes escribir `C`, `R`, `U` o `D`.

Ejemplo de lo que imprime el READ:

```text
========== Respuesta de MariaDB ==========
[READ] Últimos 2 registro(s):
  #2 | 18/11 16:30:06 | sharon | Línea 2 | Fuga de aceite | ABIERTA | valor=42
  #1 | 18/11 16:29:09 | admin | Línea 1 | Registro de prueba del Reto 1 | RESUELTA | valor=0
==========================================
```

**Observable:** presiona cada botón y refresca la tabla `registros` en phpMyAdmin (pestaña **Examinar**). Verás la fila nueva, el cambio de estado y la fila borrada.

---

## Reto 3: Barrera de acceso

**Circuito**

| Componente | Conexión |
|---|---|
| LED Verde | GPIO 27 → resistencia de 220 Ω → LED → GND |
| LED Rojo | GPIO 14 → resistencia de 220 Ω → LED → GND |
| Servomotor | señal (naranja) → GPIO 13 · rojo → VIN (5 V) · marrón → GND |

**Credenciales de prueba** (tabla `usuarios`; la clave se guarda como hash `SHA2(clave, 256)`, nunca en texto plano):

| Usuario | Clave | Resultado esperado |
|---|---|---|
| `admin` | `Admin2026` | PERMITIDO |
| `sebastian`, `nicolas`, `leonardo`, `avril`, `sharon` | `Planta2026` | PERMITIDO |
| `visitante` | `Planta2026` | DENEGADO (usuario inactivo) |
| cualquier otro, o una clave errada | — | DENEGADO |

**Funcionamiento**

1. El Monitor Serie (115200 baudios, **"Nueva línea"**) pide `Usuario:` y luego `Contraseña:`.
2. Al pulsar Enter, el ESP32 publica `{"usuario":"...","clave":"..."}` en `planta/<usuario>/acceso/req`.
3. Node-RED consulta MariaDB con una consulta parametrizada, a prueba de inyección SQL:
   `SELECT nombre, activo, clave_hash = SHA2(?, 256) AS clave_ok FROM usuarios WHERE usuario = ?`
4. Node-RED responde en `planta/<usuario>/acceso/resp` y guarda el intento en la tabla `accesos`:
   - `PERMITIDO;<nombre>` → LED verde y servo a **90°**. A los 5 s vuelve a 0° y pide otro usuario.
   - `DENEGADO;<motivo>` → LED rojo y servo a **0°**. A los 3 s pide otro usuario.
5. Si el servidor no responde en 8 s, el ESP32 deniega el acceso. Es seguro por defecto.

Firmware: `firmware/reto3_acceso_esp32/`. Necesita las librerías **PubSubClient** y **ESP32Servo**.

**Observable:** prueba una credencial correcta y otra incorrecta. Muestra el LED, el servo y el Monitor Serie. Luego enseña en phpMyAdmin la tabla `accesos` con cada intento: usuario, resultado, motivo y hora.

Para agregar un trabajador desde phpMyAdmin (pestaña **SQL**):

```sql
INSERT INTO usuarios (usuario, clave_hash, nombre) VALUES ('jperez', SHA2('MiClave2026', 256), 'Juan Pérez');
```

---

## Comprobación rápida desde la VM (sin ESP32)

```bash
mosquitto_sub -h 172-214-154-175.sslip.io -p 8883 -u sharon -P tecsup2026 -t 'planta/#' -v
```

```bash
mosquitto_pub -h 172-214-154-175.sslip.io -p 8883 -u sharon -P tecsup2026 -t planta/sharon/crud/cmd -m '{"op":"READ"}'
```

```bash
mosquitto_pub -h 172-214-154-175.sslip.io -p 8883 -u sharon -P tecsup2026 -t planta/sharon/acceso/req -m '{"usuario":"admin","clave":"Admin2026"}'
```

Si `mosquitto_pub` reclama por el certificado, agrega `--capath /etc/ssl/certs`.

## Problemas comunes

| Síntoma | Causa y solución |
|---|---|
| Nodo MySQL en rojo, `ER_ACCESS_DENIED_ERROR` | Usuario o clave mal puestos en *MariaDB iot_planta*. Vuelve a escribirlos y haz **Deploy** |
| Nodo MySQL en rojo, `ECONNREFUSED` | MariaDB está apagado: `sudo systemctl status mariadb` |
| `/phpmyadmin/` da 502 | PHP-FPM está detenido: `sudo systemctl restart php*-fpm` |
| `/phpmyadmin/` da 404 | Falta el `include` en el server 443: `grep phpmyadmin /etc/nginx/sites-available/gowayki` |
| El ESP32 no recibe la respuesta | `MQTT_USER` de `secrets.h` debe ser el mismo usuario con el que conecta, porque define el tópico |
| El Reto 3 no reacciona al Enter | En el Monitor Serie elige **Nueva línea** (no "Sin ajuste de línea") |
| El servo tiembla o reinicia el ESP32 | Alimenta el servo con 5 V (VIN o una fuente externa) y une las tierras (GND común) |
