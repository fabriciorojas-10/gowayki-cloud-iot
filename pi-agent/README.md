# Agente GoWayki para Raspberry Pi

Programa que convierte una Raspberry Pi en un **paradero digital**:

- Se vincula con el backend (Django) mediante un código de 6 dígitos generado en el Panel IoT.
- Cada `INTERVALO` segundos envía un **latido** con la temperatura de la CPU, la versión, las lecturas de los pines y el estado de presencia. En la respuesta recibe la configuración de pines, la automatización y los comandos del panel (`recargar`, `reiniciar`, `desvincular`). Si cambia la presencia, el latido sale enseguida.
- **Paradero smart**: con los PIR maneja el brillo de los LED (presencia → brillo alto, vacío → ahorro). Guarda la última configuración en `/var/lib/gowayki/config.json`, así las luces funcionan aunque arranque sin internet.
- Abre la pantalla del paradero (`url_pantalla`, entregada por el backend) en Chromium en modo kiosco.
- Si el servidor no responde, sigue reintentando con espera creciente (de 5 s hasta 60 s) sin caerse. Si el token deja de ser válido (401), borra la sesión y espera un código nuevo.

## Archivos

| Archivo | Uso |
|---|---|
| `gowayki_pi.py` | El agente. Solo usa la biblioteca estándar, más gpiozero/lgpio para los pines. |
| `install.sh` | Instalador para Raspberry Pi OS Bookworm: apt, venv, servicio systemd. |
| `probar_cableado.py` | Prueba de los 3 LED y los 2 PIR sin internet ni panel (antes de instalar el agente). |
| `tests/` | Pruebas automáticas del agente y del instalador (`python3 -m unittest discover -s pi-agent/tests`). |
| `gowayki-pi.service` | Servicio systemd (`Restart=always`). Corre como root. |
| `agent.env.example` | Plantilla de `/etc/gowayki/agent.env`. |
| `requirements.txt` | Driver opcional del DHT22 (`adafruit-circuitpython-dht`). |

## Paradero smart: 2 sensores PIR y 3 LED

La Raspberry es el cerebro del paradero: lee los dos PIR varias veces por segundo y decide sola el brillo de los
LED, así sigue funcionando aunque se corte internet. Desde el Panel IoT (pestaña **Raspberry Pi**, tarjeta
**Paradero smart**) se ve en vivo si hay gente y se cambia el modo, los brillos y el tiempo de espera.

| Modo | Qué hace |
|---|---|
| Automático | Si cualquiera de los PIR detecta a alguien, los 3 LED van al *brillo con gente*. Si nadie se mueve durante *pasar a ahorro tras* (30 s por defecto), bajan al *brillo en ahorro* (15 % por defecto; 0 % = apagados). |
| Encendido / Ahorro / Apagado | Fija los LED a ese brillo sin mirar los sensores (los PIR se siguen mostrando en el panel). |
| Manual | Cada LED se prende y apaga con su botón en "Pines en uso", como antes. |

### Cableado (Raspberry Pi 4)

| Componente | GPIO (BCM) | Pin físico | Conexión |
|---|---|---|---|
| PIR 1 HC-SR501 (paso de gente) | GPIO17 | 11 | OUT del sensor |
| PIR 2 HC-SR501 (gente sentada) | GPIO27 | 13 | OUT del sensor |
| VCC de ambos PIR | 5 V | 2 | |
| GND de ambos PIR y de los LED | GND | 6 | tierra común por la protoboard |
| LED 1 | GPIO22 | 15 | GPIO → 220 Ω → ánodo (pata larga); cátodo → GND |
| LED 2 | GPIO23 | 16 | igual que el LED 1 |
| LED 3 | GPIO24 | 18 | igual que el LED 1 |

- Cablea con la Raspberry apagada. Los GPIO son de 3,3 V: **nunca** conectes 5 V a un GPIO. La salida OUT del
  HC-SR501 es de 3,3 V aunque el sensor se alimente con 5 V, así que va directo al GPIO.
- Revisa el orden VCC / OUT / GND impreso en cada sensor; no lo deduzcas por cómo está girado.
- El HC-SR501 tarda de 30 a 60 s en estabilizarse al encenderlo: en ese rato puede dar falsos positivos.
  Conviene el puente en **H** (repetición) y el potenciómetro de tiempo al mínimo: el tiempo de espera lo maneja el panel.
- Los LED usan PWM por software (gpiozero), por eso el brillo de ahorro se puede regular en cualquier GPIO.

En el panel, el botón **Cargar cableado del paradero smart** registra estos 5 pines y activa el modo automático.
Reemplaza los pines que tuviera esa Raspberry (pide confirmación).

## Instalación en la Raspberry

**Cómo se conecta con la nube.** La Raspberry no necesita IP pública ni abrir puertos: ella llama por HTTPS al
backend del paradero en la VM (`API_BASE_URL`) cada pocos segundos (*latido*). En cada latido envía lo que miden
los sensores y recibe la configuración y las órdenes del panel. Funciona detrás de cualquier Wi-Fi o router.

```
Panel IoT (navegador) ──HTTPS──▶ VM: panel Node ──▶ Django ◀──HTTPS (latido cada 3 s)── Raspberry Pi (este agente)
```

Antes de empezar, la VM ya debe tener instalado el Paradero Digital y el panel en una versión con la pestaña
Raspberry Pi, y la Raspberry debe existir como dispositivo (la demo crea "Raspberry Pi · Goyeneche"; otras se
crean en el admin de Django → Dispositivos, tipo Raspberry Pi).

1. **Sistema.** Graba Raspberry Pi OS (Bookworm, con escritorio si quieres la pantalla del paradero) con Raspberry
   Pi Imager. En las opciones del Imager activa SSH, pon el Wi-Fi y un usuario. Enciende la Pi y entra desde tu PC:

   ```sh
   ssh usuario@raspberrypi.local
   ```

2. **Subir el código.** El repositorio es privado, así que la carpeta `pi-agent` se copia desde tu PC.
   En GitHub (con tu sesión iniciada) elige la rama `feat/paradero-digital` → **Code** → **Download ZIP**,
   descomprímelo y, en PowerShell, dentro de la carpeta descomprimida:

   ```sh
   scp -r pi-agent usuario@raspberrypi.local:~
   ```

   Antes de instalar, prueba el cableado (prende cada LED y muestra lo que ven los PIR):

   ```sh
   python3 ~/pi-agent/probar_cableado.py
   ```

   Luego instala el agente:

   ```sh
   cd ~/pi-agent && sudo bash install.sh
   ```

   El instalador deja el agente en `/opt/gowayki-pi`, lo registra como servicio (arranca solo al prender la Pi) y lo inicia.

3. Revisa la configuración en `/etc/gowayki/agent.env` (sobre todo `API_BASE_URL`) y, si la cambiaste, reinicia el servicio:

   ```sh
   sudo nano /etc/gowayki/agent.env
   sudo systemctl restart gowayki-pi
   ```

4. Vincula la Raspberry:
   1. En el Panel IoT, abre la pestaña **Raspberry Pi**, elige el dispositivo y pulsa **Código de vinculación**.
   2. En la Raspberry, escribe el código de 6 dígitos:

      ```sh
      echo 123456 | sudo tee /etc/gowayki/pair.code
      ```

   3. Al vincularse, el agente borra el código, guarda la sesión en `/var/lib/gowayki/session.json` y abre la pantalla del paradero.

5. En el panel pulsa **Cargar cableado del paradero smart**. En unos segundos la tarjeta muestra los PIR y los LED en vivo.

**Actualizar** (cuando cambie el código): vuelve a copiar la carpeta `pi-agent` con `scp` y corre otra vez el instalador:

```sh
cd ~/pi-agent && sudo bash install.sh
```

La sesión, el código de vinculación y la configuración no se borran al actualizar.

### Si la Raspberry ya tiene el agente de /iot o gpio-monitor

La Raspberry del grupo puede tener instalado el agente del panel `/iot` (repo `JenniferTS/gowayki-iot`, archivo
`main.py`) y el servicio `gpio-monitor`, que maneja los LED y los PIR. Usan los mismos pines y el mismo nombre de
servicio (`gowayki-pi`) que este agente, así que **no pueden funcionar a la vez**.

Por eso el instalador revisa primero y, si encuentra alguno, **no cambia nada** y se detiene con un aviso.
Cuando el equipo decida usar este agente:

```sh
sudo GOWAYKI_REEMPLAZAR=1 bash install.sh
```

Detiene y desactiva `gpio-monitor`, guarda el agente anterior, su `agent.env` y su sesión en
`/opt/gowayki-pi.respaldo-<fecha>` e instala este. Al terminar muestra los comandos para volver atrás.

Si algún pin queda tomado por otro programa, el panel lo muestra en la tarjeta Paradero smart
(por ejemplo "GPIO17 (PIR 1): GPIO busy").

## Pruebas automáticas

Las reglas del paradero smart, el latido y el instalador tienen pruebas que corren en cualquier PC, sin Raspberry
ni red (pines simulados, reloj simulado y `install.sh` dentro de una carpeta temporal):

```sh
python3 -m unittest discover -s pi-agent/tests -v
```

Antes de cambiar el agente, agrega o ajusta primero la prueba del comportamiento que quieres (TDD) y luego el código.

## Variables de `/etc/gowayki/agent.env`

| Variable | Por defecto | Descripción |
|---|---|---|
| `API_BASE_URL` | `https://paradero.172-214-154-175.sslip.io` | URL del backend |
| `INTERVALO` | `5` (`3` en la plantilla) | Segundos entre latidos: cada cuánto llegan las órdenes del panel (mínimo 2) |
| `LECTURA_PIR` | `0.2` | Segundos entre lecturas de los PIR |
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
| Los LED se encienden solos sin nadie | HC-SR501 recién encendido (espera 1 minuto), sensibilidad muy alta, o el sensor apunta a una ventana o fuente de calor. Baja el potenciómetro de sensibilidad. |
| El LED no prende | Polaridad: la pata larga (ánodo) va hacia la resistencia y el GPIO; el lado plano (cátodo) a GND. Prueba en modo **Manual** con su botón ON. |
| El panel dice "Aplicando el modo…" mucho rato | La Raspberry no está mandando latidos: revisa `journalctl -u gowayki-pi -f`. |
| El panel muestra la Raspberry desconectada | `journalctl -u gowayki-pi -f`; si aparece "El servidor ya no reconoce este dispositivo", vuelve a vincular. |
| La Pi tiene Wi-Fi pero el panel no la ve, y `systemctl is-active gowayki-pi` dice `inactive` | El agente no arrancó. Si se probó el cableado con `probar_cableado.py`, ese script detiene el agente: vuelve a arrancarlo con `sudo systemctl start gowayki-pi`. Si pasa en cada encendido, revisa que `/etc/systemd/system/gowayki-pi.service` tenga `After=network-online.target` (sin `graphical.target`, que formaba un ciclo de arranque) y haz `sudo systemctl daemon-reload && sudo systemctl reenable gowayki-pi`. |
| Los LED nunca bajan a ahorro | Un PIR quedó en "movimiento". Míralos en vivo sin detener el agente: `for i in $(seq 1 30); do echo "PIR1 $(pinctrl lev 17)  PIR2 $(pinctrl lev 27)"; sleep 1; done` (1 = movimiento). Con los sensores tapados deben quedar en 0. Si uno sigue en 1: perilla de tiempo al mínimo (toda a la izquierda), sensibilidad a la mitad, jumper en H, y revisa que su OUT vaya al pin correcto (no VCC). Mientras tanto, desmárcalo en "Sensores PIR" del panel (desde la versión 1.3.1 deja de contar en cuanto se quita). |
| Probar los sensores sin dejar el agente apagado | `sudo systemctl stop gowayki-pi; trap 'sudo systemctl start gowayki-pi' EXIT; python3 /opt/gowayki-pi/probar_cableado.py` (vuelve a arrancarlo aunque cortes con Ctrl+C). |
