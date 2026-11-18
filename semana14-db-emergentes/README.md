# Semana 14: Bases de datos con MySQL, phpMyAdmin y Node-RED

La VM de Azure (`172-214-154-175.sslip.io`) **ya tiene MySQL 8.0** y phpMyAdmin, así que no se instala MariaDB. MariaDB es un derivado de MySQL: los comandos, `mysql_secure_installation`, phpMyAdmin y el nodo `node-red-node-mysql` funcionan igual con los dos. Instalar MariaDB obligaría a quitar MySQL y pondría en riesgo las bases que ya existen (`PETCLINIC_DB`, `iot_lab`), porque los dos motores usan el puerto 3306. Además, la VM tiene poca RAM (887 MB).

El ESP32 no se conecta directo a la base de datos: le habla a Node-RED por **MQTTS** con los mismos usuarios del grupo, y Node-RED es el único que consulta MySQL.

```text
ESP32 (botonera / barrera) ──MQTTS 8883──► Mosquitto ──► Node-RED ──127.0.0.1:3306──► MySQL 8 (iot_planta)
        ▲                                                   │                              ▲
        └────────── respuesta planta/<usuario>/…/resp ◄─────┘          Navegador ──HTTPS──► phpMyAdmin
```

### Lo que ya hay en la VM (revisado el 18/11/2026)

| Qué | Estado |
|---|---|
| MySQL 8.0.46 | Activo, solo en `127.0.0.1:3306`, con `root` por `auth_socket` (sin contraseña, solo con `sudo mysql`) |
| Bases | `PETCLINIC_DB` (Jenkins, **no tocar**) e `iot_lab` (de Sharon: tablas `usuarios`, `accesos` y `eventos`) |
| Usuarios MySQL | `admin` (todos los permisos) y `nodered_sharon` (solo `iot_lab`) |
| phpMyAdmin | `https://db-sharon.172-214-154-175.sslip.io/` (NGINX + PHP 8.3-FPM, en `/var/www/db-sharon`) |
| Node-RED | `nodered` (principal, editor en `https://172-214-154-175.sslip.io/admin/`) y una instancia por integrante: `nodered-sharon` :1881, `nodered-nico` :1882, `nodered-leonardo` :1885, `nodered-avril` :1886 |
| `node-red-node-mysql` | Instalado solo en `~/.node-red-sharon` |
| Apache | Inactivo (no choca con NGINX) |

| Archivo | Para qué |
|---|---|
| `deploy/02-crear-base-y-usuario.sh` | Reto 1: crea `iot_planta`, sus tablas y un usuario dedicado (funciona en MySQL 8 y en MariaDB) |
| `sql/iot_planta.sql` | Tablas `registros`, `usuarios` y `accesos`, y credenciales de prueba |
| `flows-semana14.json` | Flujos de Node-RED de los Retos 2 y 3, listos para importar |
| `generar-flujos.py` | Genera `flows-semana14.json` (ahí está el código de cada nodo function) |
| `firmware/reto2_crud_esp32/` | ESP32 con los 4 pulsadores CRUD |
| `firmware/reto3_acceso_esp32/` | ESP32 con LED verde, LED rojo y servo (barrera) |
| `deploy/01-instalar-mariadb.sh` | **No hace falta en esta VM.** Solo para un servidor sin motor de base de datos |
| `deploy/03-instalar-phpmyadmin.sh`, `deploy/nginx-phpmyadmin.conf` | **Opcional:** publicar phpMyAdmin también en `/phpmyadmin/` del dominio principal |

---

## Reto 1: MySQL y phpMyAdmin en la VM

En la VM, dentro de la carpeta del repositorio (`~/iot-dashboard`), en esta rama:

```bash
cd ~/iot-dashboard && git fetch origin semana14-DB-EMERGENTES && git checkout semana14-DB-EMERGENTES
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
| VALIDATE PASSWORD component? | `y` y nivel `1` (MEDIUM). Las claves deberán tener 8 caracteres o más, con mayúscula, minúscula, número y símbolo |
| Change the password for root? | No la pide, porque `root` entra por `auth_socket` (solo con `sudo`). Es lo más seguro |
| Remove anonymous users? | `y` |
| Disallow root login remotely? | `y` |
| Remove test database and access to it? | `y` |
| Reload privilege tables now? | `y` |

**3. Crear la base `iot_planta` y un usuario dedicado.** Cada integrante usa su propio usuario: `nodered_<nombre>`. El script pide la clave por teclado; con la validación MEDIUM debe ser del tipo `Planta#2026`.

```bash
sudo DB_USER=nodered_sebastian bash semana14-db-emergentes/deploy/02-crear-base-y-usuario.sh
```

- El usuario tiene permisos solo sobre `iot_planta.*`, igual que `nodered_sharon` sobre `iot_lab`. No ve `PETCLINIC_DB`.
- La base `iot_planta` es compartida: si otro integrante ya la creó, el script no borra nada y solo crea tu usuario.
- El puerto 3306 **no** se abre en Azure, porque Node-RED está en la misma VM.

**4. phpMyAdmin:** ya está instalado. Es un cliente web, así que entras con **tu** usuario de MySQL:

- Abre `https://db-sharon.172-214-154-175.sslip.io/`.
- Inicia sesión con `nodered_sebastian` y su clave.
- Deberías ver la base `iot_planta` con sus tablas `registros`, `usuarios` y `accesos`.

**Observable:** el inicio de sesión en phpMyAdmin desde el navegador, con la base `iot_planta` y sus tablas a la vista.

> Si prefieren una URL que no sea la de Sharon, `sudo bash semana14-db-emergentes/deploy/03-instalar-phpmyadmin.sh` lo publica también en `https://172-214-154-175.sslip.io/phpmyadmin/`. Usa PHP 8.3-FPM, que ya está, y agrega un `include` al sitio `iot` después de guardar un respaldo.

---

## Node-RED: instalar el nodo MySQL e importar los flujos

Cada uno lo hace en **su** instancia de Node-RED. Para la principal (`nodered`, editor en `/admin/`):

```bash
cd ~/.node-red && npm install node-red-node-mysql && pm2 restart nodered
```

Para la instancia de un integrante, cambia la carpeta y el nombre en PM2 (por ejemplo `~/.node-red-avril` y `nodered-avril`). La de Sharon ya lo tiene.

1. Abre el editor (`https://172-214-154-175.sslip.io/admin/` para la principal) → ☰ **Import** → `flows-semana14.json` → **Import**. Se crean dos pestañas: **S14 Reto 2** y **S14 Reto 3**.
   - Si Node-RED avisa que el nodo *Bróker de la clase (MQTTS)* ya existe, elige no reemplazarlo. Es el mismo de la semana 11 y ya tiene su usuario y clave.
2. Doble clic en cualquier nodo naranja de MySQL → lápiz de **MySQL iot_planta**.
   - Host `127.0.0.1`, puerto `3306`, base de datos `iot_planta`.
   - Tu usuario `nodered_<nombre>` y su clave → **Update**.
3. Si el bróker es nuevo, ponle el usuario y la clave MQTT en la pestaña **Security**.
4. **Deploy**. Los nodos MySQL deben quedar en verde (*connected* / *OK*).

Cada pestaña trae nodos **inject** que simulan el ESP32 (dispositivo `prueba`). Con ellos puedes probar todo desde el panel **Debug** antes de armar el circuito.

Los tópicos llevan el usuario MQTT del ESP32 (`planta/sharon/...`, `planta/avril/...`, etc.), así que cada uno recibe solo sus respuestas. **Ojo:** si dos instancias de Node-RED importan el flujo, las dos responden a todos los ESP32 y cada pedido se ejecuta dos veces. Cada integrante debe usar su propio usuario MQTT en el ESP32, o el grupo importa el flujo en una sola instancia.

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
========== Respuesta de MySQL ============
[READ] Últimos 2 registro(s):
  #2 | 18/11 16:30:06 | sharon | Línea 2 | Fuga de aceite | ABIERTA | valor=42
  #1 | 18/11 16:29:09 | admin | Línea 1 | Registro de prueba del Reto 1 | RESUELTA | valor=0
==========================================
```

**Observable:** presiona cada botón y refresca la tabla `registros` de `iot_planta` en phpMyAdmin (pestaña **Examinar**). Verás la fila nueva, el cambio de estado y la fila borrada.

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
| Nodo MySQL en rojo, `ER_ACCESS_DENIED_ERROR` | Usuario o clave mal puestos en *MySQL iot_planta*. Vuelve a escribirlos y haz **Deploy** |
| Nodo MySQL en rojo, `ECONNREFUSED` | MySQL está apagado: `sudo systemctl status mysql` |
| phpMyAdmin da 502 | PHP-FPM está detenido: `sudo systemctl restart php8.3-fpm` |
| `Your password does not satisfy the current policy` | La validación de claves de MySQL está en MEDIUM: usa mayúscula, minúscula, número y símbolo |
| Node-RED o la VM van muy lentos | La VM tiene 887 MB de RAM y usa swap. Detén las instancias de Node-RED que no se usen: `pm2 stop nodered-<nombre>` |
| El ESP32 no recibe la respuesta | `MQTT_USER` de `secrets.h` debe ser el mismo usuario con el que conecta, porque define el tópico |
| El Reto 3 no reacciona al Enter | En el Monitor Serie elige **Nueva línea** (no "Sin ajuste de línea") |
| El servo tiembla o reinicia el ESP32 | Alimenta el servo con 5 V (VIN o una fuente externa) y une las tierras (GND común) |
