#!/usr/bin/env bash
# Instalador del agente GoWayki para Raspberry Pi OS (Bookworm).
#   sudo bash install.sh                        (desde la carpeta pi-agent del repo)
#   curl -fsSL <URL>/pi-agent/install.sh | sudo bash   (descarga el agente desde GOWAYKI_RAW_URL)
#
# Si en la Raspberry ya hay otro agente (el de /iot, con main.py) o el servicio gpio-monitor
# (que también usa los pines de los LED y los PIR), no se toca nada salvo que se pida:
#   sudo GOWAYKI_REEMPLAZAR=1 bash install.sh   → lo detiene y deja un respaldo para volver atrás
set -euo pipefail

RAW_URL="${GOWAYKI_RAW_URL:-}"   # base desde donde bajar los archivos si no se ejecuta dentro del repo
RAIZ="${RAIZ:-}"                 # solo para las pruebas (tests/test_instalador.py): instala dentro de esa carpeta
DESTINO="$RAIZ/opt/gowayki-pi"
CONF="$RAIZ/etc/gowayki"
ESTADO="$RAIZ/var/lib/gowayki"
SYSTEMD="$RAIZ/etc/systemd/system"
REEMPLAZAR="${GOWAYKI_REEMPLAZAR:-0}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Ejecuta con sudo: sudo bash install.sh"; exit 1
fi

ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" 2>/dev/null && pwd || echo .)"
obtener() {  # obtener <archivo> <destino>
  if [ -f "$ORIGEN/$1" ]; then
    cp "$ORIGEN/$1" "$2"
  elif [ -n "$RAW_URL" ]; then
    curl -fsSL "$RAW_URL/$1" -o "$2"
  else
    echo "No encuentro $1. Ejecuta el instalador desde la carpeta pi-agent o define GOWAYKI_RAW_URL."; exit 1
  fi
}

# ---------------------------------------------------------------- ¿hay otro programa usando la Raspberry?
OTROS=()
if [ -f "$DESTINO/main.py" ] || { [ -f "$CONF/agent.env" ] && grep -qE '^(MQTT_TOPIC_PREFIX|MQTT_PASSWORD|ENABLE_KIOSK_DISPLAY)=' "$CONF/agent.env"; }; then
  OTROS+=("el agente de /iot (main.py en $DESTINO)")
fi
GPIO_MONITOR=0
if systemctl list-unit-files --no-legend gpio-monitor.service 2>/dev/null | grep -q gpio-monitor; then
  GPIO_MONITOR=1
  OTROS+=("el servicio gpio-monitor (usa los GPIO de los LED y los PIR)")
fi

if [ "${#OTROS[@]}" -gt 0 ] && [ "$REEMPLAZAR" != 1 ]; then
  echo "✖ Esta Raspberry ya tiene instalado:"
  for o in "${OTROS[@]}"; do echo "   - $o"; done
  cat <<AVISO

No cambié nada. Este agente usa los mismos pines (GPIO17, 27, 22, 23 y 24) y el mismo servicio
gowayki-pi, así que no pueden funcionar los dos a la vez. Pónganse de acuerdo en el equipo y, si
quieren usar este, vuelve a correr el instalador así (deja un respaldo para volver atrás):

  sudo GOWAYKI_REEMPLAZAR=1 bash install.sh
AVISO
  exit 2
fi

RESPALDO=""
if [ "${#OTROS[@]}" -gt 0 ]; then
  RESPALDO="$DESTINO.respaldo-$(date +%Y%m%d-%H%M%S)"
  echo "== Reemplazando lo anterior (respaldo en $RESPALDO)"
  systemctl stop gowayki-pi.service 2>/dev/null || true
  if [ "$GPIO_MONITOR" = 1 ]; then
    systemctl stop gpio-monitor.service || true
    systemctl disable gpio-monitor.service || true
  fi
  if [ -d "$DESTINO" ]; then mv "$DESTINO" "$RESPALDO"; else mkdir -p "$RESPALDO"; fi
  # La configuración y la sesión del otro agente no sirven para este (otro servidor y otro token)
  [ -f "$CONF/agent.env" ] && mv "$CONF/agent.env" "$RESPALDO/agent.env"
  [ -f "$ESTADO/session.json" ] && mv "$ESTADO/session.json" "$RESPALDO/session.json"
  [ -f "$SYSTEMD/gowayki-pi.service" ] && cp "$SYSTEMD/gowayki-pi.service" "$RESPALDO/gowayki-pi.service"
  echo "   gpio-monitor: $([ "$GPIO_MONITOR" = 1 ] && echo detenido y desactivado || echo no estaba)"
fi

echo "== Instalando dependencias (apt)"
apt-get update -y
# Lo esencial: sin esto el agente no puede manejar los pines (si falta, el instalador se detiene)
apt-get install -y python3 python3-venv python3-pip python3-gpiozero python3-lgpio curl
# Opcional: oculta el cursor en la pantalla del paradero (puede no existir en algunas versiones del sistema)
apt-get install -y unclutter || echo "Aviso: no se instaló unclutter (opcional, solo oculta el cursor)"
apt-get install -y python3-paho-mqtt || echo "Aviso: no se instaló paho-mqtt (opcional, solo para el control por MQTT)"
apt-get install -y chromium-browser 2>/dev/null || apt-get install -y chromium || echo "Aviso: no se pudo instalar Chromium"

echo "== Copiando el agente a $DESTINO"
mkdir -p "$DESTINO" "$CONF" "$ESTADO" "$SYSTEMD"
obtener gowayki_pi.py "$DESTINO/gowayki_pi.py"
obtener requirements.txt "$DESTINO/requirements.txt"
obtener probar_cableado.py "$DESTINO/probar_cableado.py"
obtener gowayki-pi.service "$SYSTEMD/gowayki-pi.service"
if [ ! -f "$CONF/agent.env" ]; then
  obtener agent.env.example "$CONF/agent.env"
  echo "   Configuración creada en $CONF/agent.env"
fi
chmod 700 "$ESTADO"

echo "== Entorno de Python (usa gpiozero/lgpio del sistema)"
python3 -m venv --system-site-packages "$DESTINO/venv"
"$DESTINO/venv/bin/pip" install -q -r "$DESTINO/requirements.txt" || echo "Aviso: no se instaló el driver del DHT22 (opcional)"

echo "== Servicio systemd"
systemctl daemon-reload
systemctl enable gowayki-pi.service
# restart (no solo start): al volver a correr el instalador para actualizar, toma el código nuevo
systemctl restart gowayki-pi.service

cat <<FIN

✔ Agente GoWayki instalado y corriendo.

Para vincular esta Raspberry:
  1. Panel IoT → pestaña "Raspberry Pi" → elige la Raspberry → botón "Código de vinculación".
  2. Aquí, con el código de 6 dígitos:
       echo 123456 | sudo tee /etc/gowayki/pair.code
  3. Mira cómo se vincula:
       journalctl -u gowayki-pi -f

Servidor configurado: $(grep -E '^API_BASE_URL=' "$CONF/agent.env" | cut -d= -f2-)
FIN

if [ -n "$RESPALDO" ]; then
  cat <<VOLVER

Respaldo de lo anterior: $RESPALDO
Para volver atrás:
  sudo systemctl stop gowayki-pi
  sudo rm -r /opt/gowayki-pi && sudo mv $RESPALDO /opt/gowayki-pi
  sudo cp /opt/gowayki-pi/agent.env /etc/gowayki/agent.env
  sudo cp /opt/gowayki-pi/session.json /var/lib/gowayki/session.json 2>/dev/null
  sudo cp /opt/gowayki-pi/gowayki-pi.service /etc/systemd/system/ 2>/dev/null; sudo systemctl daemon-reload
  sudo systemctl enable --now gpio-monitor gowayki-pi
VOLVER
fi
