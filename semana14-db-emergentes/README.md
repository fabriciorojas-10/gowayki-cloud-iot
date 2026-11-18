# Semana 14: Bases de datos con MySQL, phpMyAdmin y Node-RED

Todo corre en el **MySQL 8.0** que ya tiene la VM de Azure (`172-214-154-175.sslip.io`), con phpMyAdmin y Node-RED. La consigna menciona MariaDB, pero MariaDB es un derivado de MySQL: los comandos, `mysql_secure_installation`, phpMyAdmin y el nodo `node-red-node-mysql` funcionan igual. Instalarlo obligaría a quitar MySQL, y con él las bases que ya existen.

El ESP32 no se conecta directo a la base de datos: le habla a Node-RED por **MQTTS** con los mismos usuarios del grupo, y Node-RED es el único que consulta MySQL.

```text
ESP32 (botonera / barrera) ──MQTTS 8883──► Mosquitto ──► Node-RED ──127.0.0.1:3306──► MySQL 8 (iot_planta_<nombre>)
        ▲                                                   │                              ▲
        └────────── respuesta planta/<usuario>/…/resp ◄─────┘          Navegador ──HTTPS──► phpMyAdmin
```

### Lo que ya hay en la VM (revisado el 18/11/2026)

| Qué | Estado |
|---|---|
| MySQL 8.0.46 | Activo, solo en `127.0.0.1:3306`, con `root` por `auth_socket` (sin contraseña, solo con `sudo mysql`) |
| Bases | `PETCLINIC_DB` (Jenkins, **no tocar**), `iot_lab` (Sharon: su Node-RED la usa), `piero_gomez` (no es del grupo, **no tocar**) e `iot_planta_<nombre>` (semana 14) |
| Usuarios MySQL | `admin` (todos los permisos) y `nodered_sharon` (solo `iot_lab`) |
| phpMyAdmin | `https://db-sharon.172-214-154-175.sslip.io/` (NGINX + PHP 8.3-FPM, en `/var/www/db-sharon`) |
| Node-RED | `nodered` (principal, editor en `https://172-214-154-175.sslip.io/admin/`) y una instancia por integrante: `nodered-sharon` :1881, `nodered-nico` :1882, `nodered-leonardo` :1885, `nodered-avril` :1886 |
| `node-red-node-mysql` | Instalado solo en `~/.node-red-sharon` |
| Apache | Inactivo (no choca con NGINX) |

**El trabajo es individual:** cada integrante tiene su base, su usuario MySQL, su phpMyAdmin y su Node-RED. Todo cuelga del mismo MySQL de la VM, pero nadie ve los datos de otro.

| Integrante | Base de datos | Usuario MySQL | phpMyAdmin | Node-RED (PM2) | Flujo a importar | Tópicos del ESP32 |
|---|---|---|---|---|---|---|
| Sebastian | `iot_planta_sebastian` | `nodered_sebastian` | `https://db-sebastian.172-214-154-175.sslip.io/` | `nodered` (`~/.node-red`) | `flows-integrantes/flows-sebastian.json` | `planta/sebastian/...` |
| Nicolás | `iot_planta_nicolas` | `nodered_nicolas` | `https://db-nicolas.172-214-154-175.sslip.io/` | `nodered-nico` (`~/.node-red-nico`) | `flows-integrantes/flows-nicolas.json` | `planta/nicolas/...` |
| Leonardo | `iot_planta_leonardo` | `nodered_leonardo` | `https://db-leonardo.172-214-154-175.sslip.io/` | `nodered-leonardo` | `flows-integrantes/flows-leonardo.json` | `planta/leonardo/...` |
| Avril | `iot_planta_avril` | `nodered_avril` | `https://db-avril.172-214-154-175.sslip.io/` | `nodered-avril` | `flows-integrantes/flows-avril.json` | `planta/avril/...` |
| Sharon | `iot_planta_sharon` | `nodered_sharon` (ya existe, se mantiene su clave) | `https://db-sharon.172-214-154-175.sslip.io/` (ya existe) | `nodered-sharon` | `flows-integrantes/flows-sharon.json` | `planta/sharon/...` |

| Archivo | Para qué |
|---|---|
| `deploy/crear-espacio-integrante.sh` | **Reto 1 completo de un integrante:** su base y usuario, su phpMyAdmin con HTTPS y el nodo MySQL en su Node-RED |
| `deploy/02-crear-base-y-usuario.sh` | Solo la base y el usuario (lo usa el script anterior) |
| `deploy/cambiar-clave-editor.sh` | Cambia la clave de **un** usuario del editor de Node-RED si no la recuerdas (con respaldo) |
| `deploy/instalar-flujo-nodered.sh` (+ `.js`) | Retos 2 y 3: importa, configura y prueba tu flujo en tu Node-RED, sin abrir el editor |
| `sql/iot_planta.sql` | Tablas `registros`, `usuarios` y `accesos`, y credenciales de prueba |
| `flows-integrantes/flows-<nombre>.json` | Flujos de Node-RED de los Retos 2 y 3 de cada integrante, listos para importar |
| `generar-flujos.py` | Genera los flujos de `flows-integrantes/` (ahí está el código de cada nodo function) |
| `firmware/reto2_crud_esp32/` | ESP32 con los 4 pulsadores CRUD (físico o Wokwi) |
| `firmware/reto3_acceso_esp32/` | ESP32 con LED verde, LED rojo y servo, la barrera (físico o Wokwi) |

---

## Reto 1: MySQL y phpMyAdmin (cada integrante)

En la VM, dentro de la carpeta del repositorio (`~/iot-dashboard`), en esta rama:

```bash
cd ~/iot-dashboard && git fetch origin semana14-DB-EMERGENTES && git checkout semana14-DB-EMERGENTES && git pull
```

**1. Motor de base de datos:** ya está instalado y activo. Para la evidencia:

```bash
mysql --version && systemctl status mysql --no-pager --lines=0
```

**2. Asegurar la instalación** (es parte del entregable). Se puede repetir sin perder datos:

```bash
sudo mysql_secure_installation
```

| Pregunta (MySQL 8) | Respuesta |
|---|---|
| VALIDATE PASSWORD component? | `y` y nivel `1` (MEDIUM). Escribe el **número**, no la palabra. Las claves deberán tener 8 caracteres o más, con mayúscula, minúscula, número y símbolo |
| Change the password for root? | No la pide, porque `root` entra por `auth_socket` (solo con `sudo`). Es lo más seguro |
| Remove anonymous users? | `y` |
| Disallow root login remotely? | `y` |
| Remove test database and access to it? | `y` |
| Reload privilege tables now? | `y` |

**3. Crear tu espacio:** base, usuario, phpMyAdmin y nodo de Node-RED. Cambia `sebastian` por tu nombre:

```bash
sudo bash semana14-db-emergentes/deploy/crear-espacio-integrante.sh sebastian
```

1. Pide la clave de tu usuario MySQL dos veces. Debe tener mayúscula, minúscula, número y símbolo, por ejemplo `Planta#2026`. Si le falta algo, el script te dice qué.
2. Crea `iot_planta_<nombre>` y `nodered_<nombre>`, con permisos **solo** sobre tu base: no ve las de los demás ni `PETCLINIC_DB`.
3. Publica tu phpMyAdmin en `https://db-<nombre>.172-214-154-175.sslip.io/`, con su certificado de Let's Encrypt.
   - Se instala una sola vez en `/usr/share/phpmyadmin`, sin Apache. El sitio de Sharon, `/var/www/db-sharon`, no se toca.
4. Instala `node-red-node-mysql` en **tu** Node-RED y lo reinicia.
5. Si algo se corta a mitad, vuelve a ejecutarlo: retoma donde quedó y no borra datos.

El puerto 3306 **no** se abre en Azure, porque Node-RED y phpMyAdmin están en la misma VM.

**Observable:** abre tu `https://db-<nombre>.172-214-154-175.sslip.io/` e inicia sesión con `nodered_<nombre>` y su clave. Se debe ver tu base `iot_planta_<nombre>` con sus tablas `registros`, `usuarios` y `accesos`.

---

## Node-RED: importar tu flujo

**Forma rápida, con un solo comando.** En la VM, **sin sudo**, desde `~/iot-dashboard`:

```bash
bash semana14-db-emergentes/deploy/instalar-flujo-nodered.sh sebastian
```

1. Te pide la clave MySQL de `nodered_<nombre>` y el usuario y la clave de **tu editor** de Node-RED.
2. Instala `node-red-node-mysql` si falta.
3. Importa y despliega tu flujo, con la clave MySQL ya puesta. Reutiliza tu bróker de la semana 11 y no toca tus otras pestañas.
4. Prueba el flujo (CREATE + DELETE y un acceso) mirando tu base. Termina con ✔ o ✘.
5. Se puede repetir sin duplicar nada.

**Forma manual, desde el editor:**

1. Abre el editor de **tu** Node-RED. La principal (Sebastian) está en `https://172-214-154-175.sslip.io/admin/`.
2. ☰ **Import** → `semana14-db-emergentes/flows-integrantes/flows-<nombre>.json` → **Import**. Se crean dos pestañas: **S14 Reto 2 - CRUD (Nombre)** y **S14 Reto 3 - Acceso (Nombre)**.
   - Si avisa que *Bróker MQTTS (nombre)* ya existe, **no lo reemplaces**. Es el de la semana 11 y ya tiene tu usuario y clave MQTT.
3. Doble clic en un nodo naranja de MySQL → lápiz de **MySQL iot_planta_&lt;nombre&gt;**:
   - Host `127.0.0.1`, puerto `3306`, base `iot_planta_<nombre>`.
   - Usuario `nodered_<nombre>` y su clave → **Update**.
4. Si el bróker es nuevo, pon tu usuario y clave MQTT en su pestaña **Security**.
5. **Deploy**. Los nodos MySQL deben quedar en verde.

Cada pestaña trae nodos **inject** que simulan el ESP32. Con ellos puedes probar todo desde el panel **Debug** antes del circuito o de Wokwi, y ver los cambios en tu phpMyAdmin.

Cada flujo escucha **solo** los tópicos de su integrante (`planta/<nombre>/...`). Así, aunque las 5 instancias corran a la vez, el ESP32 de cada uno solo escribe en su propia base.

### Cómo se conectan los 3 retos

```text
Reto 1: MySQL → iot_planta_<nombre> + usuario nodered_<nombre> + phpMyAdmin db-<nombre>
              ▲                                              ▲
              │ Node-RED entra con ese usuario               │ phpMyAdmin muestra los cambios en vivo
Node-RED de <nombre> (un nodo de conexión "MySQL iot_planta_<nombre>")
   ├── Reto 2: botones del ESP32 → INSERT / SELECT / UPDATE / DELETE en registros
   └── Reto 3: usuario y clave del ESP32 → SELECT en usuarios + registro en accesos
```

### ESP32 en Wokwi

El mismo firmware funciona en Wokwi. Solo cambia `secrets.h`:

```c
#define WIFI_SSID   "Wokwi-GUEST"
#define WIFI_PASS   ""
#define MQTT_USER   "avril"        // tu usuario MQTT: define los tópicos planta/avril/...
#define MQTT_PASS   "tu clave MQTT"
```

En Wokwi, agrega las librerías **PubSubClient** y, para el Reto 3, **ESP32Servo** desde *Library Manager*. Usa un ESP32 DevKit con los mismos pines del circuito.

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

Firmware: `firmware/reto2_crud_esp32/`. Ajusta `MQTT_USER` en `secrets.h` con tu usuario; es el que decide a qué Node-RED y a qué base llega. Necesita la librería **PubSubClient**. En el Monitor Serie (115200 baudios) también puedes escribir `C`, `R`, `U` o `D`.

Ejemplo de lo que imprime el READ:

```text
========== Respuesta de MySQL ============
[READ] Últimos 2 registro(s):
  #2 | 18/11 16:30:06 | sharon | Línea 2 | Fuga de aceite | ABIERTA | valor=42
  #1 | 18/11 16:29:09 | admin | Línea 1 | Registro de prueba del Reto 1 | RESUELTA | valor=0
==========================================
```

**Observable:** presiona cada botón y refresca la tabla `registros` de tu `iot_planta_<nombre>` en phpMyAdmin (pestaña **Examinar**). Verás la fila nueva, el cambio de estado y la fila borrada.

---

## Reto 3: Barrera de acceso

**Circuito**

| Componente | Conexión |
|---|---|
| LED Verde | GPIO 27 → resistencia de 220 Ω → LED → GND |
| LED Rojo | GPIO 14 → resistencia de 220 Ω → LED → GND |
| Servomotor | señal (naranja) → GPIO 13 · rojo → VIN (5 V) · marrón → GND |

**Credenciales de prueba** (tabla `usuarios` de tu base; la clave se guarda como hash `SHA2(clave, 256)`, nunca en texto plano):

| Usuario | Clave | Resultado esperado |
|---|---|---|
| `admin` | `Admin2026` | PERMITIDO |
| `sebastian`, `nicolas`, `leonardo`, `avril`, `sharon` | `Planta2026` | PERMITIDO |
| `visitante` | `Planta2026` | DENEGADO (usuario inactivo) |
| cualquier otro, o una clave errada | — | DENEGADO |

**Funcionamiento**

1. El Monitor Serie (115200 baudios, **"Nueva línea"**) pide `Usuario:` y luego `Contraseña:`.
2. Al pulsar Enter, el ESP32 publica `{"usuario":"...","clave":"..."}` en `planta/<usuario>/acceso/req`.
3. Node-RED consulta MySQL con una consulta parametrizada, a prueba de inyección SQL:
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
| Nodo MySQL en rojo, `ER_ACCESS_DENIED_ERROR` | Usuario o clave mal puestos en *MySQL iot_planta_<nombre>*. Vuelve a escribirlos y haz **Deploy** |
| Nodo MySQL en rojo, `ECONNREFUSED` | MySQL está apagado: `sudo systemctl status mysql` |
| phpMyAdmin da 502 | PHP-FPM está detenido: `sudo systemctl restart php8.3-fpm` |
| `Your password does not satisfy the current policy` | La validación de claves de MySQL está en MEDIUM: usa mayúscula, minúscula, número y símbolo |
| Node-RED o la VM van muy lentos | La VM tiene 887 MB de RAM y usa swap. Detén las instancias de Node-RED que no se usen: `pm2 stop nodered-<nombre>` |
| El ESP32 no recibe la respuesta | `MQTT_USER` de `secrets.h` debe ser tu usuario (`planta/<nombre>/...`) y tu flujo debe estar desplegado en **tu** Node-RED |
| El Reto 3 no reacciona al Enter | En el Monitor Serie elige **Nueva línea** (no "Sin ajuste de línea") |
| El servo tiembla o reinicia el ESP32 | Alimenta el servo con 5 V (VIN o una fuente externa) y une las tierras (GND común) |
