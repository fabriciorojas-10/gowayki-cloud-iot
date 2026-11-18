#!/usr/bin/env bash
# Reto 1 — Crea la base de un integrante (tablas y datos de prueba) y su usuario MySQL dedicado,
# que usan su Node-RED y su phpMyAdmin. Funciona en MySQL 8 y en MariaDB.
# Uso:  sudo DB_NAME=iot_planta_sebastian DB_USER=nodered_sebastian bash deploy/02-crear-base-y-usuario.sh
#       (normalmente lo llama crear-espacio-integrante.sh)
# La clave se pide por teclado; no queda guardada en ningún archivo.
# Si el usuario ya existe, se mantiene su clave (salvo que se pida cambiarla) y solo se le dan permisos.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Ejecutar con sudo."; exit 1; }

DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB_NAME="${DB_NAME:-iot_planta}"
DB_USER="${DB_USER:-nodered}"
[[ "$DB_NAME" =~ ^[a-z0-9_]+$ && "$DB_USER" =~ ^[a-z0-9_]+$ ]] || { echo "DB_NAME y DB_USER: solo minúsculas, números y _"; exit 1; }

pedir_clave() {
  echo "La clave no se ve al escribirla. Debe tener 8 o más caracteres, con MAYÚSCULA, minúscula,"
  echo "número y símbolo (política MEDIUM de MySQL). Ejemplo del formato: Planta#2026"
  read -rsp "Clave para el usuario MySQL '$DB_USER': " CLAVE; echo
  FALTA=()
  [ ${#CLAVE} -ge 8 ]            || FALTA+=("8 caracteres o más")
  [[ "$CLAVE" =~ [A-Z] ]]        || FALTA+=("una MAYÚSCULA")
  [[ "$CLAVE" =~ [a-z] ]]        || FALTA+=("una minúscula")
  [[ "$CLAVE" =~ [0-9] ]]        || FALTA+=("un número")
  [[ "$CLAVE" =~ [^A-Za-z0-9] ]] || FALTA+=("un símbolo (# ! @ . - _ ...)")
  [ "$CLAVE" != "$DB_USER" ]     || FALTA+=("que no sea igual al nombre de usuario")
  if [ ${#FALTA[@]} -gt 0 ]; then
    echo "A la clave le falta: $(IFS=','; echo "${FALTA[*]}" | sed 's/,/, /g'). No se cambió nada."
    exit 1
  fi
  read -rsp "Repite la clave: " CLAVE2; echo
  [ "$CLAVE" = "$CLAVE2" ] || { echo "Las claves no coinciden. No se cambió nada."; exit 1; }
  CLAVE_SQL="${CLAVE//\\/\\\\}"; CLAVE_SQL="${CLAVE_SQL//\'/\\\'}"
}

CLAVE=""
EXISTE=$(mysql -N -e "SELECT COUNT(*) FROM mysql.user WHERE user='$DB_USER' AND host='localhost'")
if [ "$EXISTE" -gt 0 ]; then
  read -rp "El usuario '$DB_USER' ya existe. ¿Cambiar su clave? (s/N): " R
  if [[ "$R" =~ ^[sS] ]]; then pedir_clave; fi
else
  pedir_clave
fi

# Base y tablas (el .sql usa el nombre iot_planta; aquí se cambia por el de cada integrante)
sed "s/\biot_planta\b/$DB_NAME/g" "$DIR/sql/iot_planta.sql" | mysql

if [ "$EXISTE" -eq 0 ]; then
  mysql -e "CREATE USER '$DB_USER'@'localhost' IDENTIFIED BY '$CLAVE_SQL';"
elif [ -n "$CLAVE" ]; then
  mysql -e "ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$CLAVE_SQL';"
fi
mysql -e "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, CREATE VIEW, SHOW VIEW
          ON \`$DB_NAME\`.* TO '$DB_USER'@'localhost'; FLUSH PRIVILEGES;"

echo
echo "Base '$DB_NAME' lista para '$DB_USER'."
if [ -n "$CLAVE" ]; then
  echo "Comprobación entrando como '$DB_USER':"
  MYSQL_PWD="$CLAVE" mysql --default-character-set=utf8mb4 -u "$DB_USER" "$DB_NAME" \
    -e "SHOW TABLES; SELECT usuario, nombre, activo FROM usuarios;"
else
  mysql --default-character-set=utf8mb4 "$DB_NAME" -e "SHOW TABLES;"
fi
