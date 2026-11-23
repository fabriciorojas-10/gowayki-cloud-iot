#!/usr/bin/env bash
# Instala el Paradero Digital GoWayki en la VM (Ubuntu), junto al panel IoT que ya existe.
# Uso, desde la raíz del repo y en la rama feat/paradero-digital:
#   sudo bash deploy/paradero/instalar-paradero.sh
# Se puede volver a correr para actualizar: no borra datos ni regenera claves existentes.
set -euo pipefail

DOMINIO="172-214-154-175.sslip.io"
BASE="paradero.$DOMINIO"
INTEGRANTES=(sebastian nicolas leonardo avril sharon)
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
USUARIO="${SUDO_USER:-$(stat -c %U "$REPO")}"
PANEL_DIR="${PANEL_DIR:-/home/$USUARIO/iot-dashboard}"
como() { sudo -u "$USUARIO" -H bash -c "$*"; }
token() { python3 -c 'import secrets; print(secrets.token_urlsafe(40))'; }
paso() { echo; echo "==> $*"; }

[ "$(id -u)" = 0 ] || { echo "Ejecuta con sudo."; exit 1; }

# Modo ahorro: en una VM de 1 GB (B1s, gratis en Azure for Students) se crea swap y se usa menos memoria
RAM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$RAM_MB" -lt 1800 ]; then AHORRO=1; else AHORRO=0; fi

if [ "$AHORRO" = 1 ] && ! swapon --show | grep -q .; then
  paso "VM con ${RAM_MB} MB de RAM: creando 3 GB de swap"
  fallocate -l 3G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -q vm.swappiness=20 && echo 'vm.swappiness=20' > /etc/sysctl.d/99-gowayki.conf
fi

paso "Paquetes del sistema (PostgreSQL, Python, Java 17, Maven)"
apt-get update -qq
apt-get install -y -qq postgresql python3-venv python3-dev libpq-dev openjdk-17-jdk-headless maven nginx certbot python3-certbot-nginx >/dev/null

paso "Claves (se generan solo la primera vez)"
ENV_DJ="$REPO/backend-django/.env"
if [ ! -f "$ENV_DJ" ]; then
  PG_CLAVE="$(token)"; INTERNO="$(token)"; PANEL="$(token)"
  cat > "$ENV_DJ" <<EOT
DJANGO_SECRET_KEY=$(python3 -c 'import secrets; print(secrets.token_urlsafe(50))')
DJANGO_DEBUG=0
DJANGO_ALLOWED_HOSTS=$BASE,.$BASE,127.0.0.1,localhost
DJANGO_CSRF_TRUSTED_ORIGINS=https://$BASE,https://*.$BASE
DATABASE_URL=postgres://gowayki:$PG_CLAVE@127.0.0.1:5432/gowayki
PUBLIC_URL=https://$BASE
CORS_ALLOWED_ORIGINS=https://$BASE
PAGOS_INTERNAL_TOKEN=$INTERNO
PAGOS_SERVICE_URL=http://127.0.0.1:8081
PANEL_IOT_TOKEN=$PANEL
DJANGO_MEDIA_ROOT=/opt/gowayki/media
DEMO_PASSWORD=$(python3 -c 'import secrets; print(secrets.token_urlsafe(12))')
EOT
  CLAVES_NUEVAS=1
  chown "$USUARIO": "$ENV_DJ"; chmod 600 "$ENV_DJ"
fi
leer() { grep "^$1=" "$ENV_DJ" | cut -d= -f2-; }
PG_CLAVE="$(leer DATABASE_URL | sed -E 's|.*://gowayki:([^@]+)@.*|\1|')"

paso "PostgreSQL: usuario y base gowayki"
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='gowayki'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE ROLE gowayki LOGIN PASSWORD '$PG_CLAVE'"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='gowayki'" | grep -q 1 \
  || sudo -u postgres createdb -O gowayki gowayki

paso "Carpetas públicas"
mkdir -p /opt/gowayki/frontend /opt/gowayki/static /opt/gowayki/media /etc/gowayki
chown -R "$USUARIO": /opt/gowayki

paso "Django: dependencias, migraciones, archivos estáticos y datos"
como "cd '$REPO/backend-django' && [ -d .venv ] || python3 -m venv .venv"
como "cd '$REPO/backend-django' && .venv/bin/pip install -q -r requirements.txt"
como "cd '$REPO/backend-django' && set -a && . ./.env && set +a && .venv/bin/python manage.py migrate --noinput \
  && .venv/bin/python manage.py collectstatic --noinput -v0 && rm -rf /opt/gowayki/static/* && cp -r staticfiles/. /opt/gowayki/static/"
if [ "$(como "cd '$REPO/backend-django' && set -a && . ./.env && set +a && .venv/bin/python manage.py shell -c 'from transporte.models import Paradero; print(Paradero.objects.count())'")" = "0" ]; then
  como "cd '$REPO/backend-django' && set -a && . ./.env && set +a && .venv/bin/python manage.py importar_gtfs && .venv/bin/python manage.py sembrar_demo"
elif [ "$(como "cd '$REPO/backend-django' && set -a && . ./.env && set +a && .venv/bin/python manage.py shell -c 'from transporte.models import Ruta; print(Ruta.objects.filter(servicio_inicio__isnull=False).count())'")" = "0" ]; then
  # Bases creadas antes del horario de servicio: se vuelve a importar (no borra pantallas ni responsables)
  como "cd '$REPO/backend-django' && set -a && . ./.env && set +a && .venv/bin/python manage.py importar_gtfs"
fi

paso "Spring Boot: compilar microservicios (pagos + boletas + agente)"
como "cd '$REPO/backend-spring' && MAVEN_OPTS='-Xmx384m' mvn -q -DskipTests package"
TOKEN_PAGOS=$(leer PAGOS_INTERNAL_TOKEN)
if [ ! -f /etc/gowayki/pagos.env ]; then
  cat > /etc/gowayki/pagos.env <<EOT
PORT=8081
SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:5432/gowayki
SPRING_DATASOURCE_USERNAME=gowayki
SPRING_DATASOURCE_PASSWORD=$PG_CLAVE
DJANGO_URL=http://127.0.0.1:8000
PAGOS_INTERNAL_TOKEN=$TOKEN_PAGOS
BOLETAS_URL=http://127.0.0.1:8082
CULQI_PUBLIC_KEY=
CULQI_SECRET_KEY=
EOT
  chown root:"$USUARIO" /etc/gowayki/pagos.env; chmod 640 /etc/gowayki/pagos.env
fi
if [ ! -f /etc/gowayki/boletas.env ]; then
  cat > /etc/gowayki/boletas.env <<EOT
PORT=8082
EOT
  chown root:"$USUARIO" /etc/gowayki/boletas.env; chmod 640 /etc/gowayki/boletas.env
fi
if [ ! -f /etc/gowayki/agente.env ]; then
  cat > /etc/gowayki/agente.env <<EOT
PORT=8083
PAGOS_URL=http://127.0.0.1:8081
PAGOS_INTERNAL_TOKEN=$TOKEN_PAGOS
AGENTE_INTERVALO_MS=15000
EOT
  chown root:"$USUARIO" /etc/gowayki/agente.env; chmod 640 /etc/gowayki/agente.env
fi

paso "React: compilar el frontend"
if [ "$AHORRO" = 1 ]; then pm2_parar=1; como "pm2 stop node-red >/dev/null 2>&1 || true"; fi  # libera RAM mientras compila
como "cd '$REPO/frontend-react' && npm ci --no-audit --no-fund --loglevel=error && NODE_OPTIONS=--max-old-space-size=512 npm run build"
[ "${pm2_parar:-0}" = 1 ] && como "pm2 start node-red >/dev/null 2>&1 || true"
rm -rf /opt/gowayki/frontend/*
cp -r "$REPO/frontend-react/dist/." /opt/gowayki/frontend/

paso "Panel IoT kiosco (JenniferTS/gowayki-iot) bajo /iot"
IOT_DIR="${IOT_DIR:-/home/$USUARIO/gowayki-iot}"
IOT_REPO_URL="${IOT_REPO_URL:-https://github.com/JenniferTS/gowayki-iot.git}"
if [ ! -d "$IOT_DIR/.git" ]; then
  como "git clone --depth 1 '$IOT_REPO_URL' '$IOT_DIR'"
else
  como "git -C '$IOT_DIR' fetch --depth 1 origin && git -C '$IOT_DIR' reset --hard origin/main"
fi
como "cd '$IOT_DIR' && [ -d .venv ] || python3 -m venv .venv"
como "cd '$IOT_DIR' && .venv/bin/pip install -q -r requirements.txt"
mkdir -p /opt/gowayki/iot-data /opt/gowayki/iot-gtfs
chown -R "$USUARIO": /opt/gowayki/iot-data /opt/gowayki/iot-gtfs
# GTFS local (Trufi) si aún no hay feed
if [ ! -f /opt/gowayki/iot-gtfs/stops.txt ]; then
  paso "Descargando GTFS Arequipa (Trufi) para el panel /iot"
  TMP_GTFS=$(mktemp -d)
  curl -fsSL -o "$TMP_GTFS/gtfs.zip" \
    "https://raw.githubusercontent.com/trufi-association/trufi-arequipa/main/GTFS-Peru-Arequipa/out/city.gtfs.zip" \
    || true
  if [ -f "$TMP_GTFS/gtfs.zip" ]; then
    python3 - <<PY
import zipfile
z = zipfile.ZipFile("$TMP_GTFS/gtfs.zip")
z.extractall("/opt/gowayki/iot-gtfs")
PY
    chown -R "$USUARIO": /opt/gowayki/iot-gtfs
  else
    echo "  (no pude bajar el GTFS; el panel /iot arrancará sin rutas hasta que pongas GTFS_LOCAL_DIR)"
  fi
  rm -rf "$TMP_GTFS"
fi
if [ ! -f /etc/gowayki/iot.env ]; then
  cat > /etc/gowayki/iot.env <<EOT
BASE_URL=https://$BASE/iot
ROOT_PATH=/iot
APP_DB_PATH=/opt/gowayki/iot-data/iot.db
GTFS_LOCAL_DIR=/opt/gowayki/iot-gtfs
ADMIN_TOKEN=$(token)
SECRET_KEY=$(token)
PORT=8002
MQTT_HOST=$DOMINIO
MQTT_PORT=1883
MQTT_TOPIC_PREFIX=gowayki
MQTT_GPIO_PREFIX=paradero
MQTT_PUBLIC_HOST=$DOMINIO
MQTT_PUBLIC_PORT=1883
EOT
  chown root:"$USUARIO" /etc/gowayki/iot.env; chmod 640 /etc/gowayki/iot.env
  echo "  Token admin /iot (ADMIN_TOKEN) quedó en /etc/gowayki/iot.env"
else
  # Asegura prefijo /iot en actualizaciones
  grep -q '^ROOT_PATH=' /etc/gowayki/iot.env || echo 'ROOT_PATH=/iot' >> /etc/gowayki/iot.env
  sed -i 's|^ROOT_PATH=.*|ROOT_PATH=/iot|' /etc/gowayki/iot.env
  grep -q '^BASE_URL=' /etc/gowayki/iot.env || echo "BASE_URL=https://$BASE/iot" >> /etc/gowayki/iot.env
  sed -i "s|^BASE_URL=.*|BASE_URL=https://$BASE/iot|" /etc/gowayki/iot.env
fi

paso "Servicios systemd"
for s in gowayki-django gowayki-pagos gowayki-boletas gowayki-agente; do
  sed -e "s|__REPO__|$REPO|g" -e "s|__USUARIO__|$USUARIO|g" "$REPO/deploy/paradero/$s.service" > "/etc/systemd/system/$s.service"
done
sed -e "s|__IOT_DIR__|$IOT_DIR|g" -e "s|__USUARIO__|$USUARIO|g" \
  "$REPO/deploy/paradero/gowayki-iot.service" > /etc/systemd/system/gowayki-iot.service
if [ "$AHORRO" = 1 ]; then
  # 1 proceso de Gunicorn con hilos y Java con menos heap: ~250 MB menos en total
  sed -i 's|--workers 2|--workers 1 --threads 4|' /etc/systemd/system/gowayki-django.service
  sed -i 's|-Xmx256m|-Xmx160m|; s|MemoryMax=400M|MemoryMax=320M|' /etc/systemd/system/gowayki-pagos.service
fi
systemctl daemon-reload
systemctl enable -q gowayki-django gowayki-pagos gowayki-boletas gowayki-agente gowayki-iot
systemctl restart gowayki-django gowayki-pagos gowayki-boletas gowayki-agente gowayki-iot

paso "NGINX y certificado HTTPS (un certificado para los 6 nombres)"
cp "$REPO/deploy/paradero/nginx-paradero.conf" /etc/nginx/sites-available/paradero
ln -sf /etc/nginx/sites-available/paradero /etc/nginx/sites-enabled/paradero
nginx -t && systemctl reload nginx
DOMINIOS=(-d "$BASE"); for u in "${INTEGRANTES[@]}"; do DOMINIOS+=(-d "$u.$BASE"); done
certbot --nginx "${DOMINIOS[@]}" --redirect --non-interactive --agree-tos --register-unsafely-without-email \
  --keep-until-expiring --expand --cert-name "$BASE"
systemctl reload nginx

paso "Panel IoT: conectar las pestañas Raspberry Pi y Paradero"
if [ -f "$PANEL_DIR/.env" ]; then
  for kv in "DJANGO_URL=http://127.0.0.1:8000" "PANEL_IOT_TOKEN=$(leer PANEL_IOT_TOKEN)" "PARADERO_PUBLIC_URL=https://$BASE"; do
    k="${kv%%=*}"
    sed -i "/^$k=/d" "$PANEL_DIR/.env"; echo "$kv" >> "$PANEL_DIR/.env"
  done
  como "cd '$PANEL_DIR' && npx pm2 restart server --update-env >/dev/null 2>&1 || pm2 restart server --update-env >/dev/null 2>&1 || true"
else
  echo "  (no encontré $PANEL_DIR/.env; agrega a mano DJANGO_URL, PANEL_IOT_TOKEN y PARADERO_PUBLIC_URL)"
fi

paso "Comprobación"
sleep 25
curl -fsS "https://$BASE/api/health/" && echo
curl -fsS "https://$BASE/api/pagos/config" && echo
curl -fsS "https://$BASE/iot/health" && echo
echo
echo "Listo:"
echo "  Portal        https://$BASE"
echo "  Admin Django  https://$BASE/admin/   (usuario admin)"
echo "  Panel IoT     https://$BASE/iot/admin   (token en /etc/gowayki/iot.env → ADMIN_TOKEN)"
if [ "${CLAVES_NUEVAS:-0}" = 1 ]; then
  echo "  Clave de las cuentas demo (admin, cafemisti e integrantes): $(leer DEMO_PASSWORD)"
  echo "  Anótala: no se vuelve a mostrar. Queda en $ENV_DJ (DEMO_PASSWORD)."
else
  echo "  Clave de las cuentas demo: la de DEMO_PASSWORD en $ENV_DJ"
fi
for u in "${INTEGRANTES[@]}"; do echo "  Espacio       https://$u.$BASE"; done
echo "  Logs: journalctl -u gowayki-django -f | journalctl -u gowayki-iot -f | journalctl -u gowayki-pagos -f"
echo "  Backoffice MVC: https://$BASE/backoffice/login (token interno)"
