#!/usr/bin/env bash
# Instala arduino-cli + el paquete ESP32 + PubSubClient para el botón ARDUINO-IDE del panel.
# Ejecutar en la VM con el MISMO usuario que corre el panel con PM2 (sin sudo):
#   cd ~/iot-dashboard && bash deploy/instalar-arduino-cli.sh
# Ocupa unos 2.5 GB en disco y tarda varios minutos (descarga el compilador del ESP32).
set -euo pipefail

if [ "$(id -u)" -eq 0 ]; then
  echo "No lo ejecutes con sudo: debe instalarse para el usuario que corre PM2."; exit 1
fi

BIN="$HOME/.local/bin"
CLI="$BIN/arduino-cli"
mkdir -p "$BIN"

echo "== Espacio libre en disco"
df -h "$HOME" | tail -1

if [ ! -x "$CLI" ]; then
  echo "== Descargando arduino-cli (instalador oficial de Arduino)"
  curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh | BINDIR="$BIN" sh
fi
"$CLI" version

echo "== Configurando el gestor de placas ESP32 (Espressif)"
"$CLI" config init --overwrite >/dev/null
"$CLI" config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
"$CLI" core update-index

echo "== Instalando el paquete esp32 (es lo que más tarda)"
"$CLI" core install esp32:esp32

echo "== Instalando la librería PubSubClient"
"$CLI" lib install PubSubClient

echo "== Compilación de prueba del firmware del grupo"
TMP=$(mktemp -d)
cp -r "$(dirname "$0")/../firmware/gowayki_esp32" "$TMP/"
# secrets.h no está en el repositorio: para la compilación de prueba basta la plantilla
[ -f "$TMP/gowayki_esp32/secrets.h" ] || cp "$TMP/gowayki_esp32/secrets.example.h" "$TMP/gowayki_esp32/secrets.h"
"$CLI" compile --fqbn esp32:esp32:esp32 "$TMP/gowayki_esp32" | tail -3
rm -rf "$TMP"

echo
echo "Listo. Reinicia el panel para que detecte el compilador:  pm2 restart server"
