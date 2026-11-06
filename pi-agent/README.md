# Agente GoWayki para Raspberry Pi

Programa que convierte una Raspberry Pi en un **paradero digital**:

- Se vincula con el backend (Django) mediante un código de 6 dígitos generado en el Panel IoT.
- Cada `INTERVALO` segundos envía un **latido** con la temperatura de la CPU, la versión y las lecturas de los pines. En la respuesta recibe la configuración de pines y los comandos del panel (`recargar`, `reiniciar`, `desvincular`).
- Abre la pantalla del paradero (`url_pantalla`, entregada por el backend) en Chromium en modo kiosco.
- Si el servidor no responde, sigue reintentando con espera creciente (de 5 s hasta 60 s) sin caerse. Si el token deja de ser válido (401), borra la sesión y espera un código nuevo.

## Archivos

| Archivo | Uso |
|---|---|
| `gowayki_pi.py` | El agente. Solo usa la biblioteca estándar, más gpiozero/lgpio para los pines. |
| `install.sh` | Instalador para Raspberry Pi OS Bookworm: apt, venv, servicio systemd. |
| `gowayki-pi.service` | Servicio systemd (`Restart=always`). Corre como root. |
| `agent.env.example` | Plantilla de `/etc/gowayki/agent.env`. |
| `requirements.txt` | Driver opcional del DHT22 (`adafruit-circuitpython-dht`). |

## Conexiones (5 pines)

La configuración de los pines (modo y GPIO) se define en el Panel IoT y llega en cada latido. Este es el cableado de referencia:

| Componente | GPIO (BCM) | Pin físico | Notas |
|---|---|---|---|
| Sensor PIR (movimiento) | GPIO4 | 7 | VCC a 5 V (pin 2), GND (pin 6) |
| LED | GPIO17 | 11 | Con resistencia de 220 Ω en serie; cátodo a GND |
| Buzzer | GPIO27 | 13 | Buzzer activo; GND a GND |
| Botón SOS | GPIO22 | 15 | Entre el pin y GND; el agente activa el pull-up interno |
| DHT22 (temperatura/humedad) | GPIO23 | 16 | VCC a 3,3 V (pin 1); resistencia de 10 kΩ entre DATA y 3,3 V |

## Instalación en la Raspberry

Requisitos: Raspberry Pi OS Bookworm con escritorio (para el kiosco), conectada a internet.

1. Copia la carpeta `pi-agent` a la Raspberry (con `git clone` del repositorio o con `scp`) y ejecuta:

   ```sh
   cd pi-agent
   sudo bash install.sh
   ```

   Otra opción, sin clonar el repositorio:

   ```sh
   curl -fsSL <URL_RAW>/pi-agent/install.sh | sudo GOWAYKI_RAW_URL=<URL_RAW>/pi-agent bash
   ```

2. Revisa la configuración en `/etc/gowayki/agent.env` (sobre todo `API_BASE_URL`) y, si la cambiaste, reinicia el servicio:

   ```sh
   sudo nano /etc/gowayki/agent.env
   sudo systemctl restart gowayki-pi
   ```

3. Vincula la Raspberry:
   1. En el Panel IoT, abre la pestaña **Raspberry Pi**, elige el dispositivo y pulsa **Código de vinculación**.
   2. En la Raspberry, escribe el código de 6 dígitos:

      ```sh
      echo 123456 | sudo tee /etc/gowayki/pair.code
      ```

   3. Al vincularse, el agente borra el código, guarda la sesión en `/var/lib/gowayki/session.json` y abre la pantalla del paradero.

## Variables de `/etc/gowayki/agent.env`

| Variable | Por defecto | Descripción |
|---|---|---|
| `API_BASE_URL` | `https://paradero.172-214-154-175.sslip.io` | URL del backend |
| `INTERVALO` | `5` | Segundos entre latidos (mínimo 2) |
| `ENABLE_KIOSK` | `1` | `1` abre Chromium en modo kiosco; `0` funciona sin pantalla |
| `KIOSK_USER` | (vacío) | Usuario del escritorio que mostrará Chromium; vacío = el usuario con uid 1000 |
| `MOCK_GPIO` | `0` | `1` simula los pines (sirve para probar en una PC) |
| `PAIR_CODE` | — | Código de vinculación por variable, en lugar del archivo `pair.code` |
| `SESSION_FILE` / `PAIR_CODE_FILE` | `/var/lib/gowayki/session.json` / `/etc/gowayki/pair.code` | Rutas de la sesión y del código |
| `NO_REBOOT` | — | `1` ignora el comando `reiniciar` (para pruebas) |

Las variables de entorno tienen prioridad sobre el archivo. `CONFIG_FILE` cambia la ruta del archivo.

## Logs y operación

```sh
journalctl -u gowayki-pi -f          # logs en vivo
sudo systemctl status gowayki-pi     # estado
sudo systemctl restart gowayki-pi    # reiniciar el agente
```

Para volver a vincular la Raspberry desde cero, usa **Desvincular** en el panel, o bien:

```sh
sudo rm /var/lib/gowayki/session.json && sudo systemctl restart gowayki-pi
```

## Prueba en una PC (sin Raspberry)

```sh
MOCK_GPIO=1 ENABLE_KIOSK=0 NO_REBOOT=1 API_BASE_URL=http://127.0.0.1:8000 \
SESSION_FILE=/tmp/gw/session.json PAIR_CODE_FILE=/tmp/gw/pair.code \
CONFIG_FILE=/dev/null python3 gowayki_pi.py
```

## Problemas frecuentes

| Síntoma | Qué revisar |
|---|---|
| "Esperando código de vinculación" sin avanzar | Que `pair.code` tenga los 6 dígitos y que el código no haya vencido; si venció, genera otro en el panel. |
| "✖ Código rechazado" | El código es de otro dispositivo, ya se usó o venció: genera uno nuevo. Tras varios intentos fallidos el agente espera un minuto. |
| "Sin conexión con el servidor" repetido | Revisa `API_BASE_URL` y prueba con `curl -I $API_BASE_URL/api/`. El agente reintenta solo. |
| La pantalla no se abre ("aún no tiene paradero asignado") | Asigna un paradero al dispositivo en el panel. Si no es eso, verifica que haya una sesión de escritorio iniciada (autologin), que `KIOSK_USER` sea correcto y que Chromium esté instalado (`which chromium chromium-browser`). |
| El DHT22 no muestra lecturas | Instala el driver: `sudo /opt/gowayki-pi/venv/bin/pip install adafruit-circuitpython-dht`. Revisa también la resistencia de 10 kΩ. |
| `lgpio` / "GPIO busy" | Otro programa usa el pin; detenlo o cambia el GPIO en el panel. |
| El panel muestra la Raspberry desconectada | `journalctl -u gowayki-pi -f`; si aparece "El servidor ya no reconoce este dispositivo", vuelve a vincular. |
