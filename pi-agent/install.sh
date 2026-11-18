#!/usr/bin/env bash
# Instalador del agente GoWayki para Raspberry Pi OS (Bookworm).
#   sudo bash install.sh                        (desde la carpeta pi-agent del repo)
#   curl -fsSL <URL>/pi-agent/install.sh | sudo bash   (descarga el agente desde GOWAYKI_RAW_URL)
set -euo pipefail

RAW_URL="${GOWAYKI_RAW_URL:-}"   # base desde donde bajar los archivos si no se ejecuta dentro del repo
DESTINO=/opt/gowayki-pi
CONF=/etc/gowayki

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

echo "== Instalando dependencias (apt)"
apt-get update -y
apt-get install -y python3 python3-venv python3-pip python3-gpiozero python3-lgpio unclutter curl
apt-get install -y chromium-browser 2>/dev/null || apt-get install -y chromium || echo "Aviso: no se pudo instalar Chromium"

echo "== Copiando el agente a $DESTINO"
mkdir -p "$DESTINO" "$CONF" /var/lib/gowayki
obtener gowayki_pi.py "$DESTINO/gowayki_pi.py"
obtener requirements.txt "$DESTINO/requirements.txt"
obtener gowayki-pi.service /etc/systemd/system/gowayki-pi.service
if [ ! -f "$CONF/agent.env" ]; then
  obtener agent.env.example "$CONF/agent.env"
  echo "   Configuración creada en $CONF/agent.env"
fi
chmod 700 /var/lib/gowayki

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
       echo 123456 | sudo tee $CONF/pair.code
  3. Mira cómo se vincula:
       journalctl -u gowayki-pi -f

Servidor configurado: $(grep -E '^API_BASE_URL=' "$CONF/agent.env" | cut -d= -f2-)
FIN
