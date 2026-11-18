#!/usr/bin/env bash
# Reto 1 — Paso 1: instala MariaDB Server en la VM y lo deja arrancando con el sistema.
# NO hace falta en la VM del grupo: ya tiene MySQL 8.0. Solo sirve para un servidor sin motor de base de datos.
# Uso:  sudo bash deploy/01-instalar-mariadb.sh
# Después ejecutar a mano:  sudo mysql_secure_installation   (ver README)
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y mariadb-server mariadb-client
systemctl enable --now mariadb

# Solo escucha en la propia VM (Node-RED y phpMyAdmin corren aquí). El 3306 no se abre a Internet.
if grep -Rqs '^bind-address' /etc/mysql/mariadb.conf.d/50-server.cnf; then
  sed -i 's/^bind-address.*/bind-address            = 127.0.0.1/' /etc/mysql/mariadb.conf.d/50-server.cnf
  systemctl restart mariadb
fi

mariadb --version
systemctl --no-pager --lines=0 status mariadb
echo
echo "MariaDB instalado. Ahora:  sudo mysql_secure_installation"
