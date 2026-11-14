#!/usr/bin/env bash
# Laboratorio S13 (Integración Continua): JDK + Maven + MySQL + Jenkins en la VM de Azure.
# Jenkins queda escuchando solo en 127.0.0.1 y se publica por NGINX con HTTPS en
#   https://jenkins.172-214-154-175.sslip.io
# No toca el panel, Mosquitto ni Node-RED. Se puede ejecutar más de una vez.
# Uso en la VM:  sudo bash deploy/jenkins/instalar-jenkins.sh
set -euo pipefail

DOMINIO="jenkins.172-214-154-175.sslip.io"
PUERTO="${JENKINS_PORT:-8080}"
CRED="/root/lab-jenkins-credenciales.txt"
PETCLINIC_RAW="https://raw.githubusercontent.com/jgomezz/petclinic_integration_test/main/data"
export DEBIAN_FRONTEND=noninteractive

[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

paso() { echo; echo "== $*"; }

# El puerto de Jenkins no debe estar ocupado por otro servicio
if ! systemctl is-active --quiet jenkins && ss -ltn | grep -q ":$PUERTO "; then
  echo "El puerto $PUERTO ya está en uso. Reintentar con otro: sudo JENKINS_PORT=8081 bash $0"
  exit 1
fi

paso "Paso 3: actualizar el sistema"
apt-get update -y
apt-get upgrade -y

paso "Paso 4: JDK 17 (guía) y JDK 21 (lo exige el pom.xml de petclinic)"
apt-get install -y openjdk-17-jdk openjdk-21-jdk
JAVA21="/usr/lib/jvm/java-21-openjdk-$(dpkg --print-architecture)"
update-alternatives --set java "$JAVA21/bin/java"
update-alternatives --set javac "$JAVA21/bin/javac"
java --version

paso "Paso 5: Maven"
apt-get install -y maven
mvn --version

paso "Paso 6: MySQL Server"
if ! dpkg -s mysql-server >/dev/null 2>&1; then
  # Ajuste para una VM con poca RAM
  mkdir -p /etc/mysql/mysql.conf.d
  cat > /etc/mysql/mysql.conf.d/zz-lab-poca-ram.cnf <<EOF
[mysqld]
bind-address = 127.0.0.1
mysqlx-bind-address = 127.0.0.1
performance_schema = OFF
innodb_buffer_pool_size = 64M
EOF
  apt-get install -y mysql-server
fi
systemctl enable --now mysql

if ! mysql -e "SELECT 1" >/dev/null 2>&1; then
  echo "No se pudo entrar a MySQL como root por socket (¿root ya tiene clave?)."
  echo "Crear el usuario admin y cargar el esquema a mano (pasos 7 y 8 de la guía) y volver a ejecutar."
  exit 1
fi

paso "Paso 7: usuario admin de MySQL (equivalente a mysql_secure_installation + CREATE USER)"
touch "$CRED"; chmod 600 "$CRED"
if ! grep -q '^MYSQL_ADMIN_PASSWORD=' "$CRED"; then
  echo "MYSQL_ADMIN_PASSWORD=$(openssl rand -hex 16)" >> "$CRED"
fi
CLAVE_ADMIN="$(grep '^MYSQL_ADMIN_PASSWORD=' "$CRED" | cut -d= -f2)"
mysql <<EOF
DELETE FROM mysql.user WHERE User='';
DROP DATABASE IF EXISTS test;
CREATE USER IF NOT EXISTS 'admin'@'localhost' IDENTIFIED BY '$CLAVE_ADMIN';
ALTER USER 'admin'@'localhost' IDENTIFIED BY '$CLAVE_ADMIN';
GRANT ALL PRIVILEGES ON *.* TO 'admin'@'localhost' WITH GRANT OPTION;
FLUSH PRIVILEGES;
EOF

paso "Paso 8: esquema y datos de petclinic"
TMP="$(mktemp -d)"
wget -q -O "$TMP/schema-mysql.sql" "$PETCLINIC_RAW/schema-mysql.sql"
wget -q -O "$TMP/data-mysql.sql" "$PETCLINIC_RAW/data-mysql.sql"
MYSQL_PWD="$CLAVE_ADMIN" mysql -u admin < "$TMP/schema-mysql.sql"
MYSQL_PWD="$CLAVE_ADMIN" mysql -u admin < "$TMP/data-mysql.sql"
MYSQL_PWD="$CLAVE_ADMIN" mysql -u admin -e "SHOW TABLES" PETCLINIC_DB
rm -rf "$TMP"

paso "Paso 9: repositorio de Jenkins"
apt-get install -y gnupg curl
: > /usr/share/keyrings/jenkins-keyring.gpg
for anio in 2023 2026; do   # la clave de firma se renueva; se aceptan las publicadas
  if curl -fsSL "https://pkg.jenkins.io/debian-stable/jenkins.io-$anio.key" -o "/tmp/jenkins-$anio.key"; then
    gpg --dearmor < "/tmp/jenkins-$anio.key" >> /usr/share/keyrings/jenkins-keyring.gpg
    echo "  ✔ clave jenkins.io-$anio.key"
  fi
done
[ -s /usr/share/keyrings/jenkins-keyring.gpg ] || { echo "No se pudo descargar la clave de Jenkins."; exit 1; }
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.gpg] https://pkg.jenkins.io/debian-stable binary/" \
  > /etc/apt/sources.list.d/jenkins.list
apt-get update -y

paso "Paso 10: Jenkins (solo en 127.0.0.1:$PUERTO, memoria limitada)"
mkdir -p /etc/systemd/system/jenkins.service.d
cat > /etc/systemd/system/jenkins.service.d/override.conf <<EOF
[Service]
Environment="JAVA_HOME=$JAVA21"
Environment="JENKINS_LISTEN_ADDRESS=127.0.0.1"
Environment="JENKINS_PORT=$PUERTO"
Environment="JAVA_OPTS=-Djava.awt.headless=true -Xmx512m"
EOF
systemctl daemon-reload
apt-get install -y jenkins
systemctl enable jenkins
systemctl restart jenkins
systemctl is-enabled jenkins
ss -tunelp | grep ":$PUERTO " || true

paso "Paso 11: NGINX + HTTPS para $DOMINIO"
cat > "/etc/nginx/sites-available/$DOMINIO" <<EOF
# Jenkins (laboratorio S13)
server {
    listen 80;
    server_name $DOMINIO;

    location / {
        proxy_pass http://127.0.0.1:$PUERTO;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Port \$server_port;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_read_timeout 90s;
        client_max_body_size 10m;
    }
}
EOF
ln -sf "/etc/nginx/sites-available/$DOMINIO" "/etc/nginx/sites-enabled/$DOMINIO"
nginx -t
systemctl reload nginx
certbot --nginx -d "$DOMINIO" --redirect --non-interactive --agree-tos --register-unsafely-without-email --keep-until-expiring
systemctl reload nginx

echo
echo "Listo."
echo "  Jenkins:            https://$DOMINIO"
if [ -f /var/lib/jenkins/secrets/initialAdminPassword ]; then
  echo "  Clave inicial:      $(cat /var/lib/jenkins/secrets/initialAdminPassword)"
fi
echo "  JAVA_HOME (Tools):  $JAVA21"
echo "  MAVEN_HOME (Tools): $(dirname "$(dirname "$(readlink -f "$(which mvn)")")")"
echo "  Clave MySQL admin:  sudo cat $CRED"
echo "  Webhook de GitHub:  https://$DOMINIO/github-webhook/"
