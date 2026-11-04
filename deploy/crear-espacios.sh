#!/usr/bin/env bash
# Crea un subdominio HTTPS por integrante: <usuario>.172-214-154-175.sslip.io
# Cada uno con su bloque de NGINX y su propio certificado de Let's Encrypt.
# Uso en la VM:  sudo bash deploy/crear-espacios.sh
set -euo pipefail

DOMINIO="172-214-154-175.sslip.io"
USUARIOS=(sebastian nicolas leonardo avril sharon)

for u in "${USUARIOS[@]}"; do
  sub="$u.$DOMINIO"
  cat > "/etc/nginx/sites-available/$sub" <<EOF
# Espacio de $u
server {
    listen 80;
    server_name $sub;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
    }
}
EOF
  ln -sf "/etc/nginx/sites-available/$sub" "/etc/nginx/sites-enabled/$sub"
  echo "  ✔ NGINX: $sub"
done

nginx -t
systemctl reload nginx

for u in "${USUARIOS[@]}"; do
  sub="$u.$DOMINIO"
  echo "== Certificado para $sub"
  certbot --nginx -d "$sub" --redirect --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring
done

systemctl reload nginx
echo
echo "Listo. Espacios:"
for u in "${USUARIOS[@]}"; do echo "  https://$u.$DOMINIO"; done
