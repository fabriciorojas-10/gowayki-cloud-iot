#!/usr/bin/env bash
# Semana 14 — Importa y despliega el flujo de un integrante en SU Node-RED, sin abrir el editor:
#   - instala node-red-node-mysql si falta
#   - importa flows-integrantes/flows-<nombre>.json (Retos 2 y 3) por la API de Node-RED
#   - pone el usuario y la clave de MySQL en el nodo "MySQL iot_planta_<nombre>"
#   - respeta el bróker MQTT de la semana 11 si ya existe (con su usuario y clave)
#   - prueba el flujo: CREATE + DELETE (Reto 2) y un acceso correcto (Reto 3), mirando la base
#
# Uso en la VM, SIN sudo, desde ~/iot-dashboard:
#   bash semana14-db-emergentes/deploy/instalar-flujo-nodered.sh sebastian
# Se puede repetir: reemplaza las pestañas S14 de ese integrante y no toca sus otros flujos.
set -euo pipefail
[ "$(id -u)" -ne 0 ] || { echo "Ejecútalo SIN sudo (con el usuario que corre PM2)."; exit 1; }

DIR="$(cd "$(dirname "$0")/.." && pwd)"
U="${1:-}"
case "$U" in
  sebastian) NR_DIR=.node-red;       NR_PM2=nodered;          NR_PORT=1880 ;;
  nicolas)   NR_DIR=.node-red-nico;  NR_PM2=nodered-nico;     NR_PORT=1882 ;;
  sharon)    NR_DIR=.node-red-sharon;   NR_PM2=nodered-sharon;   NR_PORT=1881 ;;
  leonardo)  NR_DIR=.node-red-leonardo; NR_PM2=nodered-leonardo; NR_PORT=1885 ;;
  avril)     NR_DIR=.node-red-avril;    NR_PM2=nodered-avril;    NR_PORT=1886 ;;
  *) echo "Uso: bash $0 <sebastian|nicolas|leonardo|avril|sharon>"; exit 1 ;;
esac
NR_HOME="$HOME/$NR_DIR"
FLUJO="$DIR/flows-integrantes/flows-$U.json"
[ -f "$FLUJO" ] || { echo "No existe $FLUJO (haz git pull)."; exit 1; }
[ -d "$NR_HOME" ] || { echo "No existe $NR_HOME."; exit 1; }

ADMIN_ROOT="$(grep -oP "^\s*httpAdminRoot:\s*['\"]\K[^'\"]*" "$NR_HOME/settings.js" 2>/dev/null | head -1 || true)"
export NR_URL="${NR_URL:-http://127.0.0.1:$NR_PORT${ADMIN_ROOT%/}}"
echo "Node-RED de $U: $NR_PM2 → $NR_URL"

# 1) Nodo MySQL
if [ ! -d "$NR_HOME/node_modules/node-red-node-mysql" ]; then
  echo "Instalando node-red-node-mysql en ~/$NR_DIR (unos minutos)..."
  (cd "$NR_HOME" && npm install --no-audit --no-fund node-red-node-mysql)
  pm2 restart "$NR_PM2"
  echo -n "Esperando que Node-RED arranque"
  for _ in $(seq 1 60); do curl -s -o /dev/null "$NR_URL/" && break; echo -n "."; sleep 2; done; echo
fi

# 2) Datos (no se guardan en ningún archivo; van solo a Node-RED, que los cifra)
export DB_NAME="iot_planta_$U" DB_USER="nodered_$U"
read -rsp "Clave MySQL de $DB_USER: " DB_PASS; echo
MYSQL_PWD="$DB_PASS" mysql -u "$DB_USER" -e "SELECT 1" "$DB_NAME" >/dev/null 2>&1 \
  || { echo "Esa clave no entra a MySQL como $DB_USER (o no existe $DB_NAME). Revisa y repite."; exit 1; }
echo "  ✔ MySQL OK"
export DB_PASS

if curl -s "$NR_URL/auth/login" | grep -q '"credentials"'; then
  # Propone el primer usuario de adminAuth que empiece con el nombre (p. ej. sebastian_admin, nico)
  CORTO="${NR_DIR#.node-red}"; CORTO="${CORTO#-}"; CORTO="${CORTO:-$U}"
  SUGERIDO="$(grep -oP 'username:\s*"\K[^"]+' "$NR_HOME/settings.js" 2>/dev/null | grep -E "^($U|$CORTO)" | head -1 || true)"
  SUGERIDO="${SUGERIDO:-$U}"
  echo "Usuarios del editor en este Node-RED: $(grep -oP 'username:\s*"\K[^"]+' "$NR_HOME/settings.js" 2>/dev/null | paste -sd ' ' || echo '?')"
  read -rp  "Usuario del editor de Node-RED [$SUGERIDO]: " NR_USER; NR_USER="${NR_USER:-$SUGERIDO}"
  read -rsp "Clave del editor de Node-RED: " NR_PASS; echo
  export NR_USER NR_PASS
fi

export U FLUJO
node "$DIR/deploy/instalar-flujo-nodered.js"
