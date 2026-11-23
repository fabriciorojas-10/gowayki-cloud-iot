#!/usr/bin/env bash
# Semana 14 — Arma el espacio INDIVIDUAL de un integrante (Reto 1 completo + preparación de Node-RED):
#   1. Base iot_planta_<nombre> y usuario MySQL nodered_<nombre>
#   2. Su phpMyAdmin en https://db-<nombre>.172-214-154-175.sslip.io/ (NGINX + PHP-FPM + certificado)
#   3. node-red-node-mysql en SU instancia de Node-RED (y la reinicia)
#
# Uso en la VM, desde ~/iot-dashboard:
#   sudo bash semana14-db-emergentes/deploy/crear-espacio-integrante.sh sebastian
# Integrantes: sebastian nicolas leonardo avril sharon
# Se puede volver a ejecutar: no borra datos ni pisa lo que ya existe (el sitio db-sharon se respeta).
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

DIR="$(cd "$(dirname "$0")" && pwd)"
DOMINIO="172-214-154-175.sslip.io"
U="${1:-}"
case "$U" in
  sebastian) NR_DIR=.node-red;          NR_PM2=nodered ;;
  nicolas)   NR_DIR=.node-red-nico;     NR_PM2=nodered-nico ;;
  leonardo|avril|sharon) NR_DIR=".node-red-$U"; NR_PM2="nodered-$U" ;;
  *) echo "Uso: sudo bash $0 <sebastian|nicolas|leonardo|avril|sharon>"; exit 1 ;;
esac
DUENO="${SUDO_USER:-bastian}"
HOME_DUENO="$(getent passwd "$DUENO" | cut -d: -f6)"
SUB="db-$U.$DOMINIO"

echo "=================== 1/3  Base de datos y usuario MySQL ==================="
DB_NAME="iot_planta_$U" DB_USER="nodered_$U" bash "$DIR/02-crear-base-y-usuario.sh"

echo
echo "=================== 2/3  phpMyAdmin en https://$SUB/ ==================="
if [ ! -f /usr/share/phpmyadmin/index.php ]; then
  echo "Instalando phpMyAdmin (una sola vez para todos; sin Apache ni base de control)..."
  debconf-set-selections <<'DEB'
phpmyadmin phpmyadmin/reconfigure-webserver multiselect
phpmyadmin phpmyadmin/dbconfig-install boolean false
DEB
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    phpmyadmin php-mysql php-mbstring php-zip php-gd php-curl php-xml php-bz2 >/dev/null
fi
SOCK="$(ls /run/php/php*-fpm.sock 2>/dev/null | grep -v '/php-fpm.sock$' | head -1 || true)"
[ -n "$SOCK" ] || SOCK=/run/php/php-fpm.sock

SITIO=""
for f in "/etc/nginx/sites-available/db-$U" "/etc/nginx/sites-available/$SUB"; do [ -e "$f" ] && SITIO="$f" && break; done
if [ -z "$SITIO" ]; then
  SITIO="/etc/nginx/sites-available/$SUB"
  cat > "$SITIO" <<EOF
# phpMyAdmin de $U (semana 14). Certbot agrega el HTTPS.
server {
    listen 80;
    server_name $SUB;
    root /usr/share/phpmyadmin;
    index index.php;
    client_max_body_size 64m;

    location / { try_files \$uri \$uri/ =404; }
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:$SOCK;
    }
    location ~ ^/(libraries|setup|templates|vendor|sql|tmp|config)/ { deny all; }
}
EOF
  echo "Sitio NGINX creado: $SITIO"
else
  echo "Ya existe el sitio $SITIO: no se modifica."
fi
ln -sf "$SITIO" "/etc/nginx/sites-enabled/$(basename "$SITIO")"
nginx -t
systemctl reload nginx
if grep -q 'listen 443' "$SITIO"; then
  echo "HTTPS ya configurado."
else
  certbot --nginx -d "$SUB" --redirect --non-interactive --agree-tos \
    --register-unsafely-without-email --keep-until-expiring
  systemctl reload nginx
fi

echo
echo "=================== 3/3  Node-RED ($NR_PM2, ~/$NR_DIR) ==================="
if [ ! -d "$HOME_DUENO/$NR_DIR" ]; then
  echo "No existe ~/$NR_DIR: instala el nodo a mano en la carpeta de tu Node-RED (ver README)."
elif [ -d "$HOME_DUENO/$NR_DIR/node_modules/node-red-node-mysql" ]; then
  echo "node-red-node-mysql ya está instalado en ~/$NR_DIR."
else
  echo "Instalando node-red-node-mysql (puede tardar un par de minutos, la VM tiene poca RAM)..."
  sudo -u "$DUENO" -H bash -c "cd '$HOME_DUENO/$NR_DIR' && npm install --no-audit --no-fund node-red-node-mysql"
  sudo -u "$DUENO" -H bash -lc "pm2 restart '$NR_PM2'"
fi

cat <<EOF

========================================================================
Listo, espacio de $U:
  Base de datos : iot_planta_$U
  Usuario MySQL : nodered_$U   (la clave que acabas de escribir)
  phpMyAdmin    : https://$SUB/
  Node-RED      : instancia $NR_PM2 → importar semana14-db-emergentes/flows-integrantes/flows-$U.json
                  y poner usuario/clave en el nodo "MySQL iot_planta_$U"
  ESP32/Wokwi   : MQTT_USER "$U" (los tópicos son planta/$U/...)
========================================================================
EOF
