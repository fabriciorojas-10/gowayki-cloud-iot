#!/usr/bin/env bash
# Reto 1 — Paso 3: instala phpMyAdmin con PHP-FPM y lo publica en NGINX en
#   https://<dominio>/phpmyadmin/   (dentro del mismo server HTTPS del panel)
# En la VM del grupo ya hay phpMyAdmin (sitio db-sharon). Usar este script solo si se quiere también en /phpmyadmin/.
# Uso:  sudo bash deploy/03-instalar-phpmyadmin.sh
#       sudo NGINX_SITE=/etc/nginx/sites-available/otro bash deploy/03-instalar-phpmyadmin.sh
# No instala Apache (chocaría con NGINX en el puerto 80).
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

DIR="$(cd "$(dirname "$0")" && pwd)"
NGINX_SITE="${NGINX_SITE:-/etc/nginx/sites-available/iot}"
[ -f "$NGINX_SITE" ] || { echo "No existe $NGINX_SITE (indica el sitio con NGINX_SITE=...)."; exit 1; }

# Respuestas del instalador: sin reconfigurar Apache/lighttpd y sin base de control (dbconfig)
debconf-set-selections <<'DEB'
phpmyadmin phpmyadmin/reconfigure-webserver multiselect
phpmyadmin phpmyadmin/dbconfig-install boolean false
DEB

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  php-fpm php-mysql php-mbstring php-zip php-gd php-curl php-xml php-bz2 phpmyadmin

SOCK="$(ls /run/php/php*-fpm.sock 2>/dev/null | grep -v '/php-fpm.sock$' | head -1 || true)"
[ -n "$SOCK" ] || SOCK=/run/php/php-fpm.sock
PHPV="$(basename "$SOCK" | sed -E 's/^php([0-9.]+)-fpm\.sock$/\1/')"
systemctl enable --now "php${PHPV}-fpm" 2>/dev/null || true
echo "PHP-FPM: $SOCK"

sed "s#__PHP_FPM_SOCK__#$SOCK#" "$DIR/nginx-phpmyadmin.conf" > /etc/nginx/snippets/phpmyadmin.conf

# Inserta el include en el server HTTPS (el que tiene "listen 443"), una sola vez
if ! grep -q 'snippets/phpmyadmin.conf' "$NGINX_SITE"; then
  cp "$NGINX_SITE" "$NGINX_SITE.bak-$(date +%Y%m%d%H%M%S)"
  awk '
    BEGIN { n = 0 }
    /server[ \t]*\{/ { n++ }
    { buf[n] = buf[n] $0 "\n" }
    END {
      for (i = 0; i <= n; i++) {
        b = buf[i]
        if (!hecho && b ~ /listen[ \t]+443/ && sub(/\n[ \t]*location \/ \{/, "\n    include snippets/phpmyadmin.conf;\n\n    location / {", b)) hecho = 1
        printf "%s", b
      }
      if (!hecho) exit 3
    }' "$NGINX_SITE" > "$NGINX_SITE.tmp" || { rm -f "$NGINX_SITE.tmp"; echo "No encontré 'location / {' en el server 443 de $NGINX_SITE. Agrega a mano: include snippets/phpmyadmin.conf;"; exit 1; }
  mv "$NGINX_SITE.tmp" "$NGINX_SITE"
fi

nginx -t
systemctl reload nginx
echo
echo "phpMyAdmin listo en https://$(grep -m1 -oP 'server_name\s+\K[^; ]+' "$NGINX_SITE")/phpmyadmin/"
echo "Entrar con el usuario creado en el paso 2 (nodered)."
