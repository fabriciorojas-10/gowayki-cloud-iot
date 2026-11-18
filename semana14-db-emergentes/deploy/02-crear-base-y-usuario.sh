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

echo "La clave no se ve al escribirla. Debe tener 8 o más caracteres, con MAYÚSCULA, minúscula,"
echo "número y símbolo (política MEDIUM de MySQL). Ejemplo del formato: Planta#2026"
read -rsp "Clave para el usuario MySQL '$DB_USER': " CLAVE; echo
FALTA=()
[ ${#CLAVE} -ge 8 ]           || FALTA+=("8 caracteres o más")
[[ "$CLAVE" =~ [A-Z] ]]       || FALTA+=("una MAYÚSCULA")
[[ "$CLAVE" =~ [a-z] ]]       || FALTA+=("una minúscula")
[[ "$CLAVE" =~ [0-9] ]]       || FALTA+=("un número")
[[ "$CLAVE" =~ [^A-Za-z0-9] ]] || FALTA+=("un símbolo (# ! @ . - _ ...)")
[ "$CLAVE" != "$DB_USER" ]    || FALTA+=("que no sea igual al nombre de usuario")
if [ ${#FALTA[@]} -gt 0 ]; then
  echo "A la clave le falta: $(IFS=','; echo "${FALTA[*]}" | sed 's/,/, /g'). No se cambió nada."
  exit 1
fi
read -rsp "Repite la clave: " CLAVE2; echo
[ "$CLAVE" = "$CLAVE2" ] || { echo "Las claves no coinciden. No se cambió nada."; exit 1; }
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
