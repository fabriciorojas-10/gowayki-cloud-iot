# Demostrar MQTT: el profesor controla las luces desde su celular

El profesor se conecta **desde su propio dispositivo** al bróker Mosquitto por **MQTT con TLS (puerto 8883)**,
publica una orden y los LED del paradero cambian. Ve el estado de la Raspberry en vivo.

```
celular del profe ──MQTTS 8883──▶ Mosquitto (VM Azure) ──MQTTS──▶ Raspberry ──GPIO/PWM──▶ 3 LED
   publica gowayki/paradero/pi4/luces/set                  suscrita a ese tópico
   lee     gowayki/paradero/pi4/estado      ◀──────────── publica su estado (JSON)
```

## Tópicos

| Tópico | Quién publica | Contenido |
| --- | --- | --- |
| `gowayki/paradero/pi4/luces/set` | el profe (o un integrante) | `encendido`, `ahorro`, `apagado`, `auto` o un brillo `0`–`100` |
| `gowayki/paradero/pi4/estado` | la Raspberry (retenido) | JSON: modo, brillo, PIR, si hay gente y la orden MQTT vigente |
| `gowayki/paradero/pi4/online` | la Raspberry (retenido) | `1` conectada · `0` desconectada (última voluntad) |

Una orden dura **120 s** (`MQTT_FORZADO_SEG`) y luego las luces vuelven solas a lo que dice el panel.
`auto` devuelve el control al panel enseguida.

## Seguridad

| Riesgo | Cómo se evita | Probado |
| --- | --- | --- |
| Alguien sin cuenta se conecta | `allow_anonymous false` | «not authorised» |
| Clave adivinada o equivocada | contraseña aleatoria solo para la demo | «not authorised» |
| Espiar o modificar el tráfico | TLS en el 8883 (certificado Let's Encrypt) | conexión sin TLS cortada |
| El profe toca otra cosa (OTA del ESP32, escenas, otros tópicos) | ACL: solo escribe las luces (paradero y LED del ESP32) | publicaciones denegadas por el bróker |
| El profe lee datos de otros | ACL: solo lee el paradero y `casa/#` del laboratorio | no recibe nada más |
| Alguien finge ser la Raspberry | ACL: solo `paradero-pi` escribe `…/estado` | publicación denegada |
| Mandar comandos peligrosos (reiniciar, etc.) | la Pi solo acepta 5 palabras o un número 0–100; lo demás se ignora | `reboot` ignorado |
| Ráfagas de mensajes | la Pi descarta órdenes que llegan con menos de 0,5 s | prueba automática |
| Dejar las luces mal para siempre | la orden vence a los 120 s | prueba automática |
| La cuenta del profe en el panel web | entra como **invitado** (`PANEL_INVITADOS`): ve todo y controla luces, pero no reinicia, no vincula, no toca tablets, firmware ni publica | 403 probado contra el panel real |
| La cuenta queda viva después | se borra al terminar la demo (paso 4) | — |

Pruebas: `python3 -m unittest discover -s pi-agent/tests` (49) y `npm test` (22). Además se probó contra un
Mosquitto real con TLS y esta misma ACL, con paho-mqtt 1.6 (Raspberry Pi OS) y 2.x.

## 1. En la VM (lo hace el Claude del servidor)

1. Revisa si ya hay ACL: `grep -rn acl_file /etc/mosquitto/`. Si ya existe, **no la reemplaces**: agrega solo los
   bloques `paradero-pi` y `profe-demo`.
2. Lista los usuarios: `sudo cut -d: -f1 /etc/mosquitto/passwd`. Todos deben estar en el bloque
   «Integrantes y servicios» de `deploy/mosquitto-acl`.
3. Copia `deploy/mosquitto-acl` a `/etc/mosquitto/acl` (`chown root:mosquitto`, `chmod 640`) y agrega
   `acl_file /etc/mosquitto/acl` a la configuración de Mosquitto.
4. Crea las cuentas, con la clave por teclado (no en el comando):
   `sudo mosquitto_passwd /etc/mosquitto/passwd paradero-pi` y `… profe-demo`.
5. `sudo systemctl reload mosquitto` y comprueba con `journalctl -u mosquitto -n 20` que no hubo errores.
6. Comprueba que un integrante sigue entrando al Cloud Hub como antes.
7. Actualiza el panel (`server.js`, `acceso-panel.js`) y reinícialo con PM2.

## 2. En la Raspberry

```bash
sudo apt install -y python3-paho-mqtt
sudo cp gowayki_pi.py /opt/gowayki-pi/gowayki_pi.py
sudo nano /etc/gowayki/agent.env
```

Agrega al final (la clave es la de `paradero-pi`):

```
MQTT_HOST=172-214-154-175.sslip.io
MQTT_PORT=8883
MQTT_BASE=gowayki/paradero/pi4
MQTT_USER=paradero-pi
MQTT_PASS=la_clave_de_paradero-pi
```

```bash
sudo chmod 600 /etc/gowayki/agent.env
sudo systemctl restart gowayki-pi
journalctl -u gowayki-pi -n 20
```

Debe aparecer `MQTT: conectado; escucho órdenes en gowayki/paradero/pi4/luces/set`. Si MQTT falla o la red
bloquea el 8883, el agente sigue funcionando igual por HTTPS.

## 3. La demo

1. Dale al profe un papel con: servidor `172-214-154-175.sslip.io`, puerto `8883`, TLS activado, usuario
   `profe-demo` y la clave.
2. Él usa cualquier app cliente MQTT con TLS en su celular o laptop (por ejemplo IoT MQTT Panel en Android o
   MQTT Explorer en la laptop), o desde una terminal:
   ```bash
   mosquitto_pub -h 172-214-154-175.sslip.io -p 8883 --capath /etc/ssl/certs -u profe-demo -P 'CLAVE' -t gowayki/paradero/pi4/luces/set -m encendido
   ```
3. Que se suscriba a `gowayki/paradero/pi4/#` y publique `encendido`, `apagado`, `30` y `auto` en
   `gowayki/paradero/pi4/luces/set`. Los LED cambian al instante y el estado llega a su pantalla.
4. Para mostrar la seguridad, que intente publicar en `casa/led` o suscribirse a `#`: no pasa nada.
5. Si la red de Tecsup bloquea el 8883, que use los datos de su celular.

## 4. Después de la demo

```bash
sudo mosquitto_passwd -D /etc/mosquitto/passwd profe-demo
sudo systemctl reload mosquitto
```
