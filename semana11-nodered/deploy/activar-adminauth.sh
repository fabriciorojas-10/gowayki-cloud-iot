#!/usr/bin/env bash
# Activa la autenticación del editor de Node-RED (adminAuth) para los usuarios del grupo.
# Uso:  bash deploy/activar-adminauth.sh            (edita ~/.node-red/settings.js)
#       bash deploy/activar-adminauth.sh <ruta/settings.js>
# La clave se pide por teclado y se guarda cifrada (bcrypt), nunca en texto plano.
set -euo pipefail

SETTINGS="${1:-$HOME/.node-red/settings.js}"
USUARIOS=(sebastian nicolas leonardo avril sharon)
NODE_RED="${NODE_RED_BIN:-node-red}"

[ -f "$SETTINGS" ] || { echo "No existe $SETTINGS. Arranca Node-RED una vez para que lo cree."; exit 1; }

read -rsp "Clave para el editor (${USUARIOS[*]}): " CLAVE; echo
[ -n "$CLAVE" ] || { echo "Clave vacía, cancelado."; exit 1; }

HASH=$(printf '%s\n' "$CLAVE" | "$NODE_RED" admin hash-pw | sed -n 's/^Password: //p')
[ -n "$HASH" ] || { echo "No se pudo generar el hash con '$NODE_RED admin hash-pw'."; exit 1; }

cp "$SETTINGS" "$SETTINGS.bak"
node - "$SETTINGS" "$HASH" "${USUARIOS[@]}" <<'JS'
const fs = require('fs');
const [file, hash, ...users] = process.argv.slice(2);
let s = fs.readFileSync(file, 'utf8');
const lista = users.map((u) => `            { username: "${u}", password: "${hash}", permissions: "*" }`).join(',\n');
const bloque = `    adminAuth: {\n        type: "credentials",\n        users: [\n${lista}\n        ]\n    },\n`;

const comentado = /^[ \t]*\/\/adminAuth: \{[\s\S]*?^[ \t]*\/\/\},\n/m;
const activo = /^[ \t]*adminAuth: \{[\s\S]*?^[ \t]{4}\},\n/m;
if (activo.test(s)) s = s.replace(activo, () => bloque);
else if (comentado.test(s)) s = s.replace(comentado, () => bloque);
else { console.error('No encontré el bloque adminAuth en ' + file); process.exit(1); }

fs.writeFileSync(file, s);
console.log('adminAuth activado para: ' + users.join(', '));
JS

node -e "require('$SETTINGS')" && echo "settings.js válido (respaldo en $SETTINGS.bak)"
