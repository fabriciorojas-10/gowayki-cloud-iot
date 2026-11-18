#!/usr/bin/env bash
# Reto 1 — Paso 2: crea la base iot_planta (tablas y datos de prueba) en MySQL 8 o MariaDB, y el usuario dedicado
# que usan Node-RED y phpMyAdmin.
# Uso:  sudo bash deploy/02-crear-base-y-usuario.sh            (usuario: nodered)
#       sudo DB_USER=otro bash deploy/02-crear-base-y-usuario.sh
# La clave se pide por teclado; no queda guardada en ningún archivo.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB_USER="${DB_USER:-nodered}"

read -rsp "Clave para el usuario MariaDB '$DB_USER': " CLAVE; echo
[ ${#CLAVE} -ge 8 ] || { echo "La clave debe tener al menos 8 caracteres."; exit 1; }
CLAVE_SQL="${CLAVE//\\/\\\\}"; CLAVE_SQL="${CLAVE_SQL//\'/\\\'}"

mysql < "$DIR/sql/iot_planta.sql"

mysql <<SQL
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$CLAVE_SQL';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$CLAVE_SQL';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, CREATE VIEW, SHOW VIEW
  ON iot_planta.* TO '$DB_USER'@'localhost';
FLUSH PRIVILEGES;
SQL

echo
echo "Listo. Comprobación con el usuario '$DB_USER':"
MYSQL_PWD="$CLAVE" mysql --default-character-set=utf8mb4 -u "$DB_USER" iot_planta -e "SHOW TABLES; SELECT usuario, nombre, activo FROM usuarios;"
