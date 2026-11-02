#!/usr/bin/env bash
# Crea (o actualiza) los usuarios MQTT del grupo en Mosquitto.
# Uso en la VM:  sudo bash deploy/crear-usuarios.sh
# La clave se pide por teclado: nunca se guarda en el repositorio.
set -euo pipefail

PASSWD_FILE=/etc/mosquitto/passwd
USUARIOS=(sebastian nicolas leonardo avril sharon)

read -rsp "Clave para los usuarios (${USUARIOS[*]}): " CLAVE; echo
[ -n "$CLAVE" ] || { echo "Clave vacía, cancelado."; exit 1; }

touch "$PASSWD_FILE"
for u in "${USUARIOS[@]}"; do
  mosquitto_passwd -b "$PASSWD_FILE" "$u" "$CLAVE"   # sin -c: conserva los usuarios existentes
  echo "  ✔ $u"
done

chown mosquitto:mosquitto "$PASSWD_FILE"
chmod 600 "$PASSWD_FILE"
systemctl restart mosquitto
echo "Listo. Usuarios en $PASSWD_FILE:"
cut -d: -f1 "$PASSWD_FILE"
