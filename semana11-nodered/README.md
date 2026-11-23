# Semana 11 — Node-RED y HTTP Request ("IoT-Core")

Node-RED corre en la misma VM que Mosquitto y el dashboard de la semana 10 (`172-214-154-175.sslip.io`), y usa los mismos usuarios MQTT del grupo.

| Archivo | Para qué |
|---|---|
| `deploy/activar-adminauth.sh` | Activa el login del editor (adminAuth) para los 5 integrantes, con la clave cifrada |
| `flows-semana11.json` | Flujos de los Retos 2 y 3, listos para importar |
| `web/luces.html` | Página web (también va incluida en el flujo, servida en `/luces`) |
| `firmware/nodered_esp32/` | Firmware ESP32 unificado (igual a `firmware/gowayki_esp32/`): potenciómetro (GPIO 34), MQ-2 (GPIO 35), LED 1 (GPIO 23), LED 2 (GPIO 22), LED 3 (GPIO 21), LED 4 (GPIO 19), LED 5 (GPIO 18) y UART2. Sirve para la semana 10 y la 11 |

## Arquitectura

```text
Navegador ──HTTP GET──► Node-RED :1880 ──MQTTS 8883──► Mosquitto ──► ESP32
  /luces                 /api/luces                       casa/led, casa/led2
                         /api/luces/cambiar              ◄── casa/potenciometro, casa/+/estado
                                                                 casa/led3, casa/led4, casa/led5
```

## Tópicos

| Tópico | Sentido | Valor |
|---|---|---|
| `casa/led` … `casa/led5` | Node-RED → ESP32 | `ON` / `OFF` (retenido) |
| `casa/led/estado` … `casa/led5/estado` | ESP32 → Node-RED | estado real de cada LED |
| `casa/potenciometro` | ESP32 → Node-RED | 0–100 % cada 500 ms |
| `casa/status` | ESP32 | `ONLINE` / `OFFLINE` (Last Will) |

## API REST

| Petición | Respuesta |
|---|---|
| `GET /api/luces` | `{"led1":"ON","led2":"OFF","led3":"OFF","led4":"ON","led5":"OFF","potenciometro":48,"esp32":"ONLINE","actualizado":"..."}` |
| `GET /api/luces/cambiar?led=1..5&estado=ON` | `{"ok":true,"led":1,"estado":"ON","topic":"casa/led"}` y publica la orden por MQTT |
| `GET /luces` | Página web de control |

## Reto 1 — Node-RED persistente con PM2 y adminAuth

```bash
sudo npm install -g --unsafe-perm node-red
pm2 start "$(which node-red)" --name nodered
pm2 save
pm2 startup          # copiar y ejecutar la línea "sudo env PATH=..." que imprime
```

```bash
bash deploy/activar-adminauth.sh     # pide la clave por teclado
pm2 restart nodered
pm2 status
pm2 logs nodered --lines 20 --nostream
```

Abrir el puerto 1880 en el firewall de Azure (y `sudo ufw allow 1880/tcp` si UFW está activo).

## Retos 2 y 3 — Importar los flujos

1. `http://172-214-154-175.sslip.io:1880` → iniciar sesión.
2. Menú ☰ → **Import** → **select a file to import** → `flows-semana11.json` → **Import**.
3. Doble clic en un nodo MQTT → lápiz junto a **Bróker de la clase (MQTTS)** → pestaña **Security** → usuario y clave MQTT → **Update**.
4. **Deploy**.

## Espacio de cada integrante

Cada integrante importa **su propio archivo** de `flows-integrantes/` y trabaja en su pestaña:

| Integrante | Archivo | API | Página |
|---|---|---|---|
| Sebastian | `flows-sebastian.json` | `/sebastian/api/luces` | `/sebastian/luces` |
| Nicolás | `flows-nicolas.json` | `/nicolas/api/luces` | `/nicolas/luces` |
| Leonardo | `flows-leonardo.json` | `/leonardo/api/luces` | `/leonardo/luces` |
| Avril | `flows-avril.json` | `/avril/api/luces` | `/avril/luces` |
| Sharon | `flows-sharon.json` | `/sharon/api/luces` | `/sharon/luces` |

Cada pestaña tiene su propio bróker (conectado con el usuario MQTT del integrante), los botones del Reto 2, el debug del potenciómetro, la API REST y la página del Reto 3. Todos controlan el mismo ESP32 y sus **5 LEDs** (`casa/led` … `casa/led5`).

Para agregar el LED 5 a flujos que ya están importados en Node-RED (sin volver a importarlos): `node deploy/nodered/agregar-led5-flujos.js` desde la carpeta del proyecto. Guarda un respaldo antes y no toca los demás nodos.

Pasos: entrar con su usuario → ☰ Import → su archivo → abrir su pestaña → doble clic en un nodo MQTT → lápiz del bróker → Security: su usuario y su clave MQTT → Update → Done → **Deploy**. Hacer Deploy de a uno.

## Claves y secretos

Los valores no se guardan en este repositorio (el `secrets.h` del ESP32 se crea a partir de `secrets.example.h` y queda fuera de Git). Dónde está cada cosa y cómo cambiarla: ver la sección **Node-RED (semana 11)** del README principal. Los flujos de `flows-integrantes/` no traen credenciales: al importar hay que escribir el usuario y la clave MQTT en el nodo bróker, y Node-RED las guarda cifradas en `~/.node-red/flows_cred.json` (fuera de Git).
