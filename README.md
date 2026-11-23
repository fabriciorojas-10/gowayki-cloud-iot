# 🚀 GoWayki Cloud Hub — Enterprise IoT System

Plataforma IoT desplegada en la nube (VM Linux en Azure) que integra telemetría de hardware en tiempo real con **ESP32**, bróker **Mosquitto** con autenticación y **MQTTS (TLS, puerto 8883)**, un dashboard en **Node.js/Express + EJS + Socket.IO** publicado con **NGINX + Let's Encrypt (HTTPS/WSS)**, puente serial entre placas (**UART2**) y un cliente en **Python**.

---

## 📁 Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `server.js` | Backend Express: login contra Mosquitto, API REST y canal en tiempo real (Socket.IO) |
| `views/login.ejs` | Pantalla de acceso (usuario y clave **MQTT** de cada integrante) |
| `views/index.ejs` | Panel: potenciómetro, MQ-2, 5 LEDs con brillo y escenas, Digital Twin, actividad en vivo y consola MQTT |
| `firmware/gowayki_esp32/` | Firmware del ESP32 (Arduino IDE) |
| `python/ejercicio3.py` | Cliente MQTTS en Python (suscriptor + publicador) |
| `arduino-ide.js`, `public/` | ARDUINO-IDE del panel (servidor y cliente) y recursos estáticos |
| `deploy/` | Configuración de referencia de NGINX y Mosquitto, y scripts de instalación |
| `deploy/nodered/` | Plantilla y script que actualizan el dashboard `/ui/` de Node-RED |
| `.env.example` | Variables de entorno del servidor |
| `backend-django/` | **Paradero Digital**: API REST (Django + DRF + JWT) de rutas, paraderos, anuncios, campañas, órdenes y Raspberry Pi |
| `backend-spring/` | **Paradero Digital**: microservicios Spring Boot (pagos hexagonal+MVC :8081, boletas :8082, agente :8083). Informe Beeck en `backend-spring/docs/` |
| `frontend-react/` | **Paradero Digital**: portal de empresas, panel GoWayki, espacio por integrante y pantalla del paradero (React + Vite) |
| `pi-agent/` | Agente de la Raspberry Pi: vinculación, latidos, GPIO, paradero smart (PIR → LED) y Chromium en modo kiosco. Instalación y cableado en `pi-agent/README.md` |
| `deploy/paradero/` | NGINX, servicios systemd e instalador del Paradero Digital |
| `semana14-db-emergentes/` | Semana 14: MySQL 8 + phpMyAdmin en la VM, CRUD con 4 botones del ESP32 y control de acceso validado en la base de datos (Node-RED) |

---

## 📌 Implementación por Retos

### 🔹 Reto 1: Bróker Mosquitto autenticado con registro de logs

- `allow_anonymous false` + `password_file`: solo entran usuarios creados con `mosquitto_passwd`.
- Log permanente en `/var/log/mosquitto/mosquitto.log` con `connection_messages true`.
- Referencia: `deploy/mosquitto-gowayki.conf`.
- **El login del dashboard se valida contra el propio Mosquitto**: cada integrante entra con su usuario MQTT y el servidor abre una conexión al bróker a su nombre. En el `mosquitto.log` aparece cada conexión con su usuario (`u'sharon'`, etc.) y los intentos rechazados (`not authorised`).

### 🔹 Reto 2: Web IoT en NGINX con dominio y HTTPS

- Dominio `172-214-154-175.sslip.io` (registro A hacia la IP pública de la VM).
- NGINX como proxy inverso hacia Node (puerto 3000), certificado de Let's Encrypt con Certbot y redirección 80 → 443.
- Referencia: `deploy/nginx-gowayki.conf` (incluye las cabeceras `Upgrade` para el WebSocket).

### 🔹 Reto 3: Control bidireccional seguro (Web HTTPS ↔ ESP32)

- El navegador recibe la telemetría por **WebSocket sobre HTTPS (WSS)** con Socket.IO, sin recargar ni consultar periódicamente. El panel "Parámetros de Servidor Cloud" muestra el canal usado.
- Botón ON/OFF → `casa/led` (retenido). El ESP32 acciona GPIO 23 y confirma en `casa/led/estado`, y el dashboard muestra "Confirmado por el ESP32".
- Potenciómetro (GPIO 34) y MQ-2 (GPIO 35) se actualizan en vivo.
- Consola MQTT: suscribirse/desuscribirse a cualquier tópico (`+` y `#` permitidos), publicar mensajes y ver el tráfico entrante y saliente. Por defecto escucha `casa/mensaje` y `grupo/#`.
- El ESP32 reenvía `casa/mensaje` a una segunda placa por **UART2** (GPIO 17 TX2 / GPIO 16 RX2, 9600 baudios) y publica en `casa/uart` lo que recibe por RX2.

---

## 🛠️ Mapeo de Hardware (ESP32 DevKit V1)

| Componente | Pin ESP32 | Tipo / Modo | Tópico MQTT |
|---|---|---|---|
| Potenciómetro | GPIO 34 (D34) | ADC1_CH6 | 0–100 % → `casa/potenciometro` |
| Detector de gas MQ-2 | GPIO 35 (D35) | ADC1_CH7 | RAW 0–4095 → `casa/humo` |
| LED 1 | GPIO 23 (D23) | Salida PWM (brillo 0-100 %) | `casa/led` → `casa/led/estado` |
| LED 2 | GPIO 22 (D22) | Salida PWM (brillo 0-100 %) | `casa/led2` → `casa/led2/estado` |
| LED 3 | GPIO 21 (D21) | Salida PWM (brillo 0-100 %) | `casa/led3` → `casa/led3/estado` |
| LED 4 | GPIO 19 (D19) | Salida PWM (brillo 0-100 %) | `casa/led4` → `casa/led4/estado` |
| LED 5 | GPIO 18 (D18) | Salida PWM (brillo 0-100 %) | `casa/led5` → `casa/led5/estado` |
| UART2 TX | GPIO 17 (TX2) | Serial 9600 | `casa/mensaje` → segunda placa |
| UART2 RX | GPIO 16 (RX2) | Serial 9600 | segunda placa → `casa/uart` |

El brillo de cada LED se ordena en `casa/ledN/brillo` (0-100) y el ESP32 lo confirma en `casa/ledN/brillo/estado` (para el LED 1, `casa/led/brillo`). El LED 1 es el **rojo**: también lo usa la alarma de gas.

**Nota eléctrica:** las entradas del ESP32 son de 3.3 V. La salida analógica del MQ-2 y las señales UART de placas de 5 V deben adaptarse (divisor resistivo o conversor de niveles). Si alguna salida maneja un relé, poner `pwm` en `false` para ese pin en la tabla `leds[]` del firmware (un relé no admite PWM) y, si se activa con LOW, `SALIDA_ACTIVA_EN_BAJO` en `true`.

---

## 💻 Arquitectura

```text
  Navegador (cada integrante)          PC (cada integrante)
  https://172-214-154-175.sslip.io     mosquitto_sub / ejercicio3.py
            │  HTTPS + WSS                       │  MQTTS 8883
            ▼                                    │
  NGINX + Let's Encrypt (443)                    │
            │  proxy → 127.0.0.1:3000            │
            ▼                                    ▼
  Node.js/Express + Socket.IO ──MQTTS──►  MOSQUITTO (allow_anonymous false,
  (una sesión MQTT por usuario)            password_file, mosquitto.log)
                                                 ▲
                                                 │  MQTTS 8883
                                          ESP32 DevKit V1 ──UART2──► Placa 2
```

---

## 🖥️ Funciones del panel

| Sección | Qué ofrece |
|---|---|
| **Barra superior** | Estado del ESP32 (ONLINE / OFFLINE / **SIN DATOS** si no envía lecturas en 15 s), usuario, 🎙️ control por voz, 🌙/☀️ modo oscuro (AMOLED) o claro, ARDUINO-IDE y cierre de sesión |
| **Potenciómetro** | Dial con aguja, voltaje y gráfico de los últimos 5 minutos |
| **Sensor de humo (MQ-2)** | Lectura, gráfico de 5 minutos con la línea del umbral, alarma visual y sonora con umbral configurable, e interruptor de la **alarma en el ESP32** |
| **Actuadores LED** | 5 LEDs con ON/OFF confirmado por el ESP32, **brillo** 0-100 % y escenas: solo pares, solo impares, ambiente 30 %, secuencia, 🎛️ **perilla** y 🎉 **fiesta** |
| **Actividad en vivo** | Mensajes recibidos, LEDs encendidos, pico de humo, tiempo en línea y lista de eventos |
| **Digital Twin** | Placa DevKit V1 con sus 30 pines: se iluminan los conectados (D34, D35, LEDs, UART2, VIN, 3V3 y GND) y el módulo muestra la red Wi-Fi con su señal |
| **Parámetros del servidor** | Bróker, cifrado, sesión MQTT, canal web, firmware, red Wi-Fi (dBm), IP y alumno |
| **Consola MQTT** | Suscribirse a tópicos, publicar mensajes y ver el tráfico |

- **Escenas.** Las de LEDs las ejecuta el navegador con órdenes normales. La **fiesta** y la **perilla** las resuelve el ESP32, así que el panel envía una sola orden. Cualquier orden manual de LED o de brillo las detiene.
- **Alarma en el ESP32.** El umbral se guarda en la memoria de la placa (`Preferences`). Si el MQ-2 lo supera, el LED 1 (rojo) parpadea aunque no haya Internet. Se apaga al bajar 50 por debajo del umbral.
- **Control por voz** (Chrome o Edge, en HTTPS o `localhost`). Ejemplos: «enciende el LED dos», «apaga los LEDs 3 y 5», «apaga todo», «brillo cincuenta», «brillo 70 en el LED 4», «fiesta», «para la fiesta», «activa la perilla», «solo pares», «secuencia».
- **Preferencias del navegador.** El tema, el umbral y el sonido de la alarma se guardan en cada navegador.

### API del panel

Todas las rutas requieren sesión iniciada y responden JSON.

| Método y ruta | Cuerpo | Acción |
|---|---|---|
| `GET /api/sensor` | — | Estado actual (lecturas, LEDs, red, escena, perilla, alarma) |
| `POST /api/control` | `{ "led": 1-5, "state": "ON" \| "OFF" }` | Enciende o apaga un LED |
| `POST /api/brillo` | `{ "led": 1-5, "brillo": 0-100 }` | Brillo de un LED |
| `POST /api/escena` | `{ "nombre": "fiesta" \| "off" }` | Inicia o detiene la fiesta |
| `POST /api/perilla` | `{ "on": true \| false }` | El potenciómetro controla el brillo |
| `POST /api/gas-auto` | `{ "on": true, "umbral": 50-4095 }` o `{ "on": false }` | Alarma de gas en el ESP32 |
| `POST /api/subscribe`, `/api/unsubscribe` | `{ "topic": "..." }` | Suscripciones de la consola |
| `POST /api/publish` | `{ "topic": "...", "message": "..." }` | Publica desde la consola |

---

## 📡 Tópicos MQTT

| Tópico | Quién publica | Función |
|---|---|---|
| `casa/potenciometro` | ESP32 (retenido) | Porcentaje del potenciómetro |
| `casa/humo` | ESP32 | Lectura analógica del MQ-2 |
| `casa/led`, `casa/led2` … `casa/led5` | Web / Node-RED / Python (retenido) | Orden ON/OFF de cada LED |
| `casa/led/estado` … `casa/led5/estado` | ESP32 (retenido) | Estado real de cada LED |
| `casa/led/brillo` … `casa/led5/brillo` | Web (retenido) | Brillo 0-100 % (PWM) |
| `casa/led/brillo/estado` … `casa/led5/brillo/estado` | ESP32 (retenido) | Brillo aplicado por el ESP32 |
| `casa/escena` → `casa/escena/estado` | Web → ESP32 (estado retenido) | `fiesta` / `off`: ola de brillo animada por el ESP32 |
| `casa/perilla` → `casa/perilla/estado` | Web → ESP32 (estado retenido) | `on` / `off`: el potenciómetro fija el brillo de los LEDs |
| `casa/gas/auto` → `casa/gas/auto/estado` | Web → ESP32 (estado retenido) | `on:<umbral>` / `off`: alarma de gas resuelta en el ESP32 |
| `casa/gas/alarma` | ESP32 (retenido) | `ON` / `OFF`: el LED 1 parpadea por gas |
| `casa/status` | ESP32 (retenido, Last Will) | `ONLINE` / `OFFLINE` |
| `casa/alumno` | ESP32 (retenido) | Nombre ingresado en el Monitor Serie |
| `casa/version` | ESP32 (retenido) | Fecha y hora de compilación del firmware |
| `casa/wifi`, `casa/ip` | ESP32 (retenido) | Red Wi-Fi (SSID) e IP local del ESP32 |
| `casa/wifi/rssi` | ESP32 (cada 5 s) | Señal Wi-Fi en dBm |
| `casa/ota` → `casa/ota/estado` | Panel → ESP32 | URL del firmware por OTA y avance de la actualización |
| `casa/mensaje` | Web / Python / PC | Mensajes hacia el ESP32 y su UART2 |
| `casa/uart` | ESP32 | Líneas recibidas por UART2 |
| `grupo/<usuario>` | PC de cada integrante | Pruebas desde consola (las ve el dashboard) |

---

## 🚀 Despliegue en la VM

```bash
cd ~/iot-dashboard            # carpeta del proyecto en la VM
git pull
cp -n .env.example .env       # editar SESSION_SECRET y, si hace falta, MQTT_URL
npm install
pm2 restart server            # o la primera vez: pm2 start server.js --name server
pm2 logs server               # debe decir "[HTTP] Servidor listo en puerto 3000"
```

Para que el canal en tiempo real use WebSocket (WSS) a través de NGINX, el `location /` debe tener las cabeceras `Upgrade` y `Connection` de `deploy/nginx-gowayki.conf`:

```bash
sudo nano /etc/nginx/sites-available/<sitio>   # agregar las 2 líneas proxy_set_header Upgrade/Connection
sudo nginx -t && sudo systemctl reload nginx
```

Sin esas cabeceras el dashboard también funciona en tiempo real, pero Socket.IO usa *long-polling* en vez de WebSocket.

### Actualizar el panel

`firmware/gowayki_esp32/secrets.h` no está en el repositorio: si la carpeta de la VM todavía tiene el que venía versionado, `git pull` lo elimina. Se guarda antes y se repone después:

```bash
cd ~/iot-dashboard
cp firmware/gowayki_esp32/secrets.h ~/secrets-gowayki.h 2>/dev/null   # solo si existe
git pull
[ -f firmware/gowayki_esp32/secrets.h ] || cp ~/secrets-gowayki.h firmware/gowayki_esp32/secrets.h
pm2 restart server                                                    # reinicia solo el panel
```

Para volver a la versión anterior: `git checkout <commit>` y `pm2 restart server`.

### Probar cambios sin tocar el panel publicado

Una copia de prueba de una rama en el puerto 3001 (solo local, sin NGINX), con las mismas librerías y `.env`:

```bash
cd ~/iot-dashboard && git fetch origin <rama>
git worktree add ~/iot-dashboard-prueba origin/<rama>
ln -s ~/iot-dashboard/node_modules ~/iot-dashboard-prueba/node_modules
cp ~/iot-dashboard/.env ~/iot-dashboard-prueba/.env
cd ~/iot-dashboard-prueba && PORT=3001 pm2 start server.js --name panel-prueba
```

Desde la PC se abre con un túnel SSH (`ssh -L 3001:127.0.0.1:3001 usuario@vm`) en `http://localhost:3001`. Para quitarla: `pm2 delete panel-prueba && git -C ~/iot-dashboard worktree remove --force ~/iot-dashboard-prueba`.

> La subida por Wi-Fi (OTA) solo funciona desde el panel publicado: el ESP32 descarga el `.bin` del dominio público.

### Usuarios de cada integrante

Usuarios MQTT del grupo: `sebastian`, `nicolas`, `leonardo`, `avril` y `sharon`. Se crean todos de una vez (la clave se pide por teclado y no se guarda en el repo):

```bash
sudo bash deploy/crear-usuarios.sh
```

Para agregar uno suelto: `sudo mosquitto_passwd /etc/mosquitto/passwd <usuario>` (**sin `-c`**, que borraría los existentes) y `sudo systemctl restart mosquitto`.

Con ese usuario y clave cada integrante entra al dashboard y se conecta desde su PC. El ESP32 puede usar cualquiera de ellos en su `secrets.h` local (ver más abajo).

---

## 🌐 Espacio propio por integrante (subdominios HTTPS)

Cada integrante tiene su subdominio, con su propio certificado de Let's Encrypt. En su subdominio solo puede entrar ese usuario:

| Integrante | Espacio |
|---|---|
| Sebastian | `https://sebastian.172-214-154-175.sslip.io` |
| Nicolás | `https://nicolas.172-214-154-175.sslip.io` |
| Leonardo | `https://leonardo.172-214-154-175.sslip.io` |
| Avril | `https://avril.172-214-154-175.sslip.io` |
| Sharon | `https://sharon.172-214-154-175.sslip.io` |

El DNS ya resuelve (sslip.io responde cualquier `<nombre>.172-214-154-175.sslip.io` con la IP de la VM). En la VM:

```bash
cd ~/iot-dashboard && git pull && pm2 restart server
sudo bash deploy/crear-espacios.sh
```

---

## 🧪 Demostración desde la PC de cada integrante (Windows)

Instalar Mosquitto para Windows y descargar la CA de Let's Encrypt:

```powershell
cd "C:\Program Files\mosquitto"
curl.exe -o $HOME\isrgrootx1.pem https://letsencrypt.org/certs/isrgrootx1.pem
```

```powershell
# 1. Sin usuario -> "not authorised"
.\mosquitto_sub.exe -h 172-214-154-175.sslip.io -p 8883 --cafile $HOME\isrgrootx1.pem -t "grupo/#" -v

# 2. Con usuario -> queda escuchando
.\mosquitto_sub.exe -h 172-214-154-175.sslip.io -p 8883 --cafile $HOME\isrgrootx1.pem -t "grupo/#" -v -u <usuario> -P "<clave>"

# 3. En otra ventana: el mensaje aparece en la ventana 2 y en la consola del dashboard
.\mosquitto_pub.exe -h 172-214-154-175.sslip.io -p 8883 --cafile $HOME\isrgrootx1.pem -t "grupo/<usuario>" -m "Hola desde mi PC" -u <usuario> -P "<clave>"
```

En la VM: `sudo tail -f /var/log/mosquitto/mosquitto.log` muestra las conexiones en vivo.

---

## 🐍 Cliente Python (`python/ejercicio3.py`)

```powershell
py -m pip install "paho-mqtt>=2"
py python\ejercicio3.py
```

Pide usuario y clave MQTT, se conecta por TLS al 8883, muestra el potenciómetro en vivo, publica cada 10 s en `casa/mensaje` y acepta `ON`/`OFF` por teclado para el LED.

---

## 🔌 Firmware ESP32 (`firmware/gowayki_esp32/`)

El mismo firmware sirve para la **semana 10** y la **semana 11**: potenciómetro, MQ-2, 5 LEDs con brillo (PWM), UART2, OTA y las funciones del panel.

| Función | Cómo está hecha |
|---|---|
| LEDs y brillo | Tabla `leds[]` (pin, tópicos y si admite PWM); `analogWrite` para el brillo |
| Escena fiesta | Ola senoidal de brillo cada 20 ms en el `loop()`, sin publicar por MQTT en cada paso |
| Perilla | El potenciómetro fija el brillo de los LEDs con PWM mientras está activa |
| Alarma de gas | Tarea FreeRTOS `tareaGas`: lee el MQ-2 cada 250 ms y hace parpadear el LED 1; no usa la red |
| Conexión | Wi-Fi y MQTT se reintentan cada 5 s sin bloquear el `loop()`; la alarma sigue funcionando sin red |
| Telemetría | Potenciómetro al cambiar (mín. cada 5 s), humo cada 1 s, señal Wi-Fi cada 5 s |

1. Arduino IDE → placa **ESP32 Dev Module** (core esp32 de Espressif).
2. Gestor de librerías → instalar **PubSubClient** (Nick O'Leary).
3. Copiar `secrets.example.h` como `secrets.h` (misma carpeta) y completar el Wi-Fi y el usuario MQTT. `secrets.h` **no se sube a GitHub** (está en `.gitignore`). En el panel, el ARDUINO-IDE guarda su propia copia en el servidor (`data/arduino/`).
4. Compilar, cargar y abrir el Monitor Serie a **115200 baudios**.
5. Escribir el nombre del alumno (10 s) y verificar `[MQTT] ... OK (TLS)`.

El firmware verifica el certificado del bróker con la raíz ISRG Root X1 (`root_ca.h`).

---

## 🔴 Node-RED (semana 11) — guía para agentes y para el equipo

Todo está en `semana11-nodered/` (detalle y pasos en `semana11-nodered/README.md`). Resumen para quien (persona o agente) tenga que retomarlo:

**Qué hay desplegado.** Node-RED corre en la misma VM que Mosquitto, bajo PM2 (`pm2 status` → `nodered`), en `http://172-214-154-175.sslip.io:1880`. El editor pide login (adminAuth) y habla con el bróker por MQTTS 8883.

**Flujos.** Cada integrante tiene su pestaña y su propio archivo en `semana11-nodered/flows-integrantes/flows-<usuario>.json` (`sebastian`, `nicolas`, `leonardo`, `avril`, `sharon`). Todos controlan el mismo ESP32 y sus 5 LEDs. Cada flujo trae:

| Pieza | Qué hace |
|---|---|
| Nodos `inject` + `mqtt out` | Botones ON/OFF de `casa/led`, `casa/led2`, `casa/led3`, `casa/led4` (retenidos) |
| `mqtt in` + `debug` | Escuchan `casa/potenciometro` y `casa/+/estado` |
| `http in` `/<usuario>/api/luces` | Devuelve el estado de los LEDs, el potenciómetro y `ONLINE/OFFLINE` del ESP32 en JSON |
| `http in` `/<usuario>/api/luces/cambiar?led=1..4&estado=ON` | Publica la orden por MQTT |
| `http in` `/<usuario>/luces` | Página web de control (`semana11-nodered/web/luces.html`) |
| `http request` | Consume la propia API (Reto 3) |

`flows-semana11.json` es la versión general (sin prefijo de usuario) de los Retos 2 y 3.

**Para importar un flujo:** editor → ☰ Import → archivo del integrante → doble clic en un nodo MQTT → lápiz del bróker → pestaña *Security* → usuario y clave MQTT → *Update* → *Deploy* (de a uno).

**Claves: dónde viven (los valores NO están en este README).**

| Qué | Dónde está | Cómo se cambia |
|---|---|---|
| Login del editor de Node-RED (5 usuarios, misma clave) | `~/.node-red/settings.js` en la VM, bloque `adminAuth`, guardada con bcrypt | `bash semana11-nodered/deploy/activar-adminauth.sh` (pide la clave por teclado) y `pm2 restart nodered` |
| Usuario y clave MQTT de cada integrante | `password_file` de Mosquitto en la VM | `mosquitto_passwd` (ver sección de instalación del bróker) |
| Clave MQTT dentro de los flujos | **No está en los JSON**: se escribe en el nodo bróker al importar y Node-RED la guarda cifrada en `~/.node-red/flows_cred.json` (no se sube a Git) | Editar el nodo bróker → *Security* → *Deploy* |
| Wi-Fi y usuario MQTT del ESP32 | `secrets.h` local de cada firmware, creado a partir de `secrets.example.h`; **no está en el repo** (`.gitignore`) | Editar la copia local y volver a cargar el firmware |
| Panel IoT (dashboard) | `.env` de la VM (`SESSION_SECRET`, `MQTT_URL`, `PANEL_IOT_TOKEN`…); plantilla en `.env.example` | Editar `.env` y `pm2 restart` del panel |

Las claves de la clase las tiene Sebastian; pídeselas por un canal privado. **Regla para agentes:** no escribir contraseñas ni tokens en el README, en commits ni en issues; si hace falta una, pedirla al dueño de la VM.

**Comprobaciones rápidas** (con el usuario y clave MQTT propios):

```bash
curl http://172-214-154-175.sslip.io:1880/<usuario>/api/luces
curl "http://172-214-154-175.sslip.io:1880/<usuario>/api/luces/cambiar?led=1&estado=ON"
mosquitto_sub -h 172-214-154-175.sslip.io -p 8883 --cafile isrgrootx1.pem -t "casa/#" -v -u <usuario> -P "<clave>"
```

---

## 📊 Dashboard de Node-RED (`/ui/`)

El dashboard `/ui/` de cada integrante (node-red-dashboard, detrás de NGINX con HTTPS y usuario/contraseña) tiene el mismo estilo del panel: 5 LEDs con brillo, escenas (pares, impares, ambiente 30 %, secuencia, perilla y fiesta), gráficos de 5 minutos, alarma de gas con umbral, interruptor de la alarma en el ESP32, red Wi-Fi, señal e IP. Las órdenes pasan por un nodo que solo deja salir tópicos y valores válidos hacia el ESP32. Para aplicar o actualizar ese diseño en los 5 integrantes:

```bash
node deploy/nodered/actualizar-dashboard-ui.js     # pide el usuario y la clave del editor de Node-RED
```

El script guarda un respaldo de los flujos en `~/lab-backups/`, comprueba que existan las pestañas y los brókers de cada integrante y reemplaza solo los nodos `gw_<usuario>_panel`, `_estado` y `_guard`. La plantilla está en `deploy/nodered/dashboard-ui.html`.

Los flujos "Semana 11" de cada integrante (Reto 2 y Reto 3) también manejan el LED 5. En un Node-RED donde ya estaban importados con 4 LEDs se agrega sin reimportar:

```bash
node deploy/nodered/agregar-led5-flujos.js         # inyectores, mqtt out, API /api/luces y página /luces
```

Busca los nodos por nombre dentro de cada pestaña, guarda respaldo, no toca los demás nodos y se puede correr más de una vez.

---

## 🚏 Paradero Digital GoWayki (proyecto final)

Publicidad y rutas en pantallas de paraderos de Arequipa. Las empresas contratan campañas y pagan con tarjeta;
cada pantalla es una Raspberry Pi que abre `/paradero/<id>` en modo kiosco.

La pantalla muestra, junto a los anuncios, los micros que pasan por ese paradero con la ilustración y
los colores de cada empresa (C-2 Cono Norte, C-4 Unión AQP, C-10 MegaBus, Albotran…), el trazado real
de la ruta en un mapa esquemático que funciona sin internet, las calles por las que sigue y la próxima
pasada estimada según la frecuencia del GTFS. Detalles en `backend-django/README.md` (Tablero del paradero).

```
Navegador ──HTTPS──▶ NGINX ─┬─ /                → React (frontend-react/dist)
                            ├─ /iot/            → FastAPI gowayki-iot :8002 (strip /iot)
                            ├─ /api/pagos/      → Spring Boot :8081 ──▶ Culqi
                            └─ /api /admin /r   → Django :8000 ──▶ PostgreSQL
Raspberry Pi (pi-agent) ──latidos──▶ /api/kiosco/   ·   Panel IoT ──X-Panel-Token──▶ Django
```

| Dirección | Para quién |
|---|---|
| `https://paradero.172-214-154-175.sslip.io` | Portada, planes, registro y panel de empresas |
| `https://paradero.172-214-154-175.sslip.io/admin-panel` | Panel GoWayki (ventas, aprobación de anuncios, pantallas) |
| `https://paradero.172-214-154-175.sslip.io/iot/admin` | Panel IoT kiosco (FastAPI, repo público `JenniferTS/gowayki-iot`): pairing, anuncios demo, GPIO/remote |
| `https://<integrante>.paradero.172-214-154-175.sslip.io` | Espacio de cada integrante con sus paraderos y anuncios |
| `https://paradero.172-214-154-175.sslip.io/paradero/<id>` | Pantalla del paradero React (la abre la Raspberry / portal) |
| `https://paradero.172-214-154-175.sslip.io/paradero/<id>?pantalla=tablet&espera=15` | **Modo tablet**: solo rutas; tras `espera` s (5–600) sin tocarla, los anuncios salen a pantalla completa y un toque vuelve a las rutas |

**Instalación en la VM** (rama `feat/paradero-digital`):

```bash
# En una carpeta aparte, para no tocar el panel IoT que corre desde ~/iot-dashboard (rama main)
git clone -b feat/paradero-digital https://github.com/fabriciorojas-10/gowayki-cloud-iot.git ~/gowayki-paradero
cd ~/gowayki-paradero && sudo bash deploy/paradero/instalar-paradero.sh
# Para actualizar después:  cd ~/gowayki-paradero && git pull && sudo bash deploy/paradero/instalar-paradero.sh
```

Funciona en la VM **B1s de 1 GB** (gratis en Azure for Students): si detecta menos de 1,8 GB de RAM, el instalador
crea 3 GB de swap, usa 1 proceso de Gunicorn y limita Java a 160 MB. La primera instalación tarda más (compila con swap).

Pagos: sin llaves de Culqi funciona en **modo simulado** (tarjeta `4111 1111 1111 1111` aprobada,
`4000 0000 0000 0002` rechazada). Para Culqi de prueba se ponen `CULQI_PUBLIC_KEY` y `CULQI_SECRET_KEY` en
`/etc/gowayki/pagos.env` y `sudo systemctl restart gowayki-pagos`.

Cuentas demo: `admin`, `cafemisti` (empresa) y los 5 integrantes. La clave la genera el instalador la primera vez y queda en
`backend-django/.env` (`DEMO_PASSWORD`); para cambiar la de una cuenta: `python manage.py changepassword <usuario>`.
**Tablet del paradero con esta pantalla.** La app de la tablet (de `/iot`) abre la dirección que le indica `/iot`, así que se
cambia sin reinstalarla. En la VM, con el `ADMIN_TOKEN` de `/etc/gowayki/iot.env` en el encabezado `X-Admin-Token`:

```bash
curl -s -X POST http://127.0.0.1:8002/api/admin/devices/<id-de-la-tablet>/command -H "X-Admin-Token: $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"command": "reload", "display_url": "https://paradero.172-214-154-175.sslip.io/paradero/2313?pantalla=tablet&espera=15"}'
```

La tablet la toma en su siguiente latido (o al reabrir la app). Para volver a la pantalla de `/iot` se manda la misma orden con
`.../iot/paradero/<id-de-la-tablet>`. El portal se publica copiando `frontend-react/dist` en `/opt/gowayki/frontend` (con respaldo):
así no hace falta compilar en la VM de 1 GB.

**Anuncios de demostración** (`deploy/anuncios-demo/`): 5 videos animados de 8 s en vertical, de negocios inventados, y
`subir_anuncios_demo.py`, que los crea aprobados en el paradero 2313 sin duplicarlos
(`python manage.py shell -c "exec(open('subir_anuncios_demo.py').read())"`, con el usuario y el entorno de `gowayki-django`).
Se regeneran con `node deploy/anuncios-demo/generar-videos.js` (Playwright) y `ffmpeg`. Para quitarlos:
`Anuncio.objects.filter(titulo__startswith='[Demo] ').delete()`.

Datos de rutas: GTFS de [Trufi Association](https://github.com/trufi-association/trufi-arequipa) (ODbL), © colaboradores de OpenStreetMap.

---

## 🗂️ Pestañas del panel (paleta GoWayki)

| Pestaña | Qué tiene |
|---|---|
| **ESP32** | Potenciómetro, MQ-2, los 5 LEDs con brillo y escenas, alarma de gas, Digital Twin y parámetros del servidor |
| **Raspberry Pi** | **Paradero smart**: 2 PIR HC-SR501 y 3 LED en vivo, modo automático (gente → luz, vacío → ahorro), encendido, ahorro, apagado o manual, brillos y tiempo de espera; estado de cada Raspberry (en línea, último latido, red Wi-Fi, IP, temperatura de CPU, agente), conector de 40 pines dibujado con los pines en uso, libres, de alimentación y reservados; encender/apagar salidas, agregar o quitar pines, sugerencias de qué conectar, recargar/reiniciar y código de vinculación |
| **Paradero** | Paraderos con pantalla (abre el del integrante con sesión), vista previa de lo que se ve en la pantalla, cola de anuncios (pagados y predeterminados), rutas que pasan, pantallas en línea. **Tablets del paradero** (servicio `/iot`): en línea o no, batería, versión de la app, botón Recargar y "Mostrar este paradero" (le asigna el paradero y su parada GTFS, así muestra sus rutas y sus campañas pagadas) |
| **Consola MQTT** | Suscribirse, publicar y ver el tráfico |

Las pestañas Raspberry Pi y Paradero leen el backend **Django del Paradero Digital** (`backend-django/`) desde el servidor
con el token de servicio `X-Panel-Token`; el navegador nunca habla con Django directamente. Variables en el `.env` del panel:
`DJANGO_URL`, `PANEL_IOT_TOKEN` (el mismo valor que en el `.env` de Django) y `PARADERO_PUBLIC_URL`.
Las tablets se leen del servicio `/iot` (gowayki-iot) con su token de admin, también desde el servidor:
`IOT_URL`, `IOT_ADMIN_TOKEN` (el `ADMIN_TOKEN` de `/etc/gowayki/iot.env`) e `IOT_PUBLIC_URL`. Sin `IOT_ADMIN_TOKEN`
la tarjeta de tablets lo avisa y el resto de la pestaña sigue funcionando.

---

## 🧩 ARDUINO-IDE dentro del panel

El botón **ARDUINO-IDE** (barra superior del dashboard) abre un editor a pantalla completa para trabajar el firmware sin Arduino IDE. No carga nada hasta que se pulsa.

| Botón | Qué hace |
|---|---|
| ✓ Verificar (Ctrl+R) | Compila en el servidor con `arduino-cli` y muestra la salida y el tamaño |
| 📡 Subir por Wi-Fi | Compila si hay cambios y envía la orden OTA (`casa/ota`); el ESP32 descarga el `.bin` por HTTPS, se reinicia y confirma en `casa/ota/estado` y `casa/version` |
| 🔌 Subir por USB | Graba el ESP32 conectado a la PC desde el navegador (Chrome/Edge, Web Serial + esptool-js) |
| 📟 Monitor serie | Monitor a 115200 dentro del navegador, con envío de texto y reinicio de la placa |
| 💾 Guardar (Ctrl+S) / ↺ Restaurar original | Guarda los cambios en el servidor (`data/arduino/`) o vuelve al firmware del repositorio |

**Instalación en la VM (una sola vez, ~2.5 GB, sin sudo):**

```bash
cd ~/iot-dashboard && git pull && npm install
bash deploy/instalar-arduino-cli.sh
pm2 restart server
```

**Primera carga:** el ESP32 debe tener una vez el firmware con OTA; se graba con **Subir por USB** desde el mismo panel. Después se actualiza por Wi-Fi.

---

## ✅ Pruebas automáticas

GitHub corre todas las pruebas en cada push y en cada pull request (`.github/workflows/pruebas.yml`).
El resultado aparece en la pestaña **Actions** y como ✓ o ✗ junto a cada commit.

| Parte | Comando (desde la raíz del repo) | Qué prueba |
|---|---|---|
| Raspberry | `python3 -m unittest discover -s pi-agent/tests` | Reglas PIR → LED, latidos, arranque sin internet e instalador (sin Raspberry ni red) |
| Django | `cd backend-django && python manage.py test` | API del paradero: compras, pagos, anuncios, dispositivos, automatización |
| Spring Boot | `cd backend-spring && mvn verify` | Servicio de pagos |
| Panel IoT | `npm test` | Rutas de las pestañas Raspberry Pi y Paradero contra un Django y un `/iot` falsos (tablets, reintento ante conexiones cortadas) |
| Portal React | `cd frontend-react && npm test` | Colores y textos de las rutas, errores de la API, gráficos y métricas |

Forma de trabajo (TDD): antes de cambiar algo, escribe la prueba del comportamiento que quieres, comprueba que
falla, y recién entonces cambia el código hasta que pase. Un cambio sin prueba no se da por terminado.

## 🔐 Seguridad

- MQTT solo por TLS (8883) hacia afuera, sin acceso anónimo.
- El dashboard no guarda contraseñas: cada sesión se autentica en Mosquitto con las credenciales del usuario.
- `.env` y `secrets.h` del ESP32 fuera del repositorio. Hay una plantilla en `firmware/gowayki_esp32/secrets.example.h`.
- Versiones anteriores del repositorio incluían `secrets.h` con la clave del Wi-Fi y una clave MQTT: **cambiar esas claves** (siguen en el historial de Git).
- Los mensajes MQTT se muestran como texto en la consola web (no se interpretan como HTML).
- Las versiones anteriores de `server.js` tenían credenciales escritas en el código: **cambiar esas claves** en Mosquitto y en cualquier servicio donde se hayan reutilizado.
- Restringir puertos con el firewall (22, 80, 443, 8883).

---

## 👨‍💻 Autor

**Fabricio Sebastian Rojas Agüero**
**Tecsup — 2026**

Proyecto académico de integración IoT, servicios cloud, comunicación MQTT segura y sistemas embebidos.
