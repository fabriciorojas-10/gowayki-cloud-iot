#!/usr/bin/env bash
# Cambia la clave de UN usuario del editor de Node-RED (adminAuth) sin tocar a los demás.
# Uso en la VM, SIN sudo:
#   bash semana14-db-emergentes/deploy/cambiar-clave-editor.sh sebastian_admin            (Node-RED principal, ~/.node-red)
#   bash semana14-db-emergentes/deploy/cambiar-clave-editor.sh avril ~/.node-red-avril nodered-avril
# Guarda un respaldo settings.js.bak-<fecha> y reinicia esa instancia con PM2.
set -euo pipefail
[ "$(id -u)" -ne 0 ] || { echo "Ejecútalo SIN sudo."; exit 1; }

USUARIO="${1:-}"
NR_HOME="${2:-$HOME/.node-red}"
NR_PM2="${3:-nodered}"
SETTINGS="$NR_HOME/settings.js"
[ -n "$USUARIO" ] || { echo "Uso: bash $0 <usuario_editor> [carpeta_node_red] [nombre_pm2]"; exit 1; }
[ -f "$SETTINGS" ] || { echo "No existe $SETTINGS"; exit 1; }
grep -qE "username: *\"$USUARIO\"" "$SETTINGS" || {
  echo "El usuario '$USUARIO' no está en $SETTINGS. Usuarios:"; grep -oP 'username:\s*"\K[^"]+' "$SETTINGS"; exit 1; }

read -rsp "Clave nueva para '$USUARIO' en el editor de Node-RED: " C1; echo
read -rsp "Repítela: " C2; echo
[ "$C1" = "$C2" ] || { echo "No coinciden. No se cambió nada."; exit 1; }
[ ${#C1} -ge 6 ]  || { echo "Usa al menos 6 caracteres. No se cambió nada."; exit 1; }

# bcryptjs viene incluido con Node-RED: se busca en la instalación global y en la del usuario
RAIZ_GLOBAL="$(npm root -g 2>/dev/null || true)"
export C1 RAIZ_GLOBAL NR_HOME NODE_RED_DIR="${NODE_RED_DIR:-}"
HASH="$(node -e '
  const p = [process.env.NODE_RED_DIR, process.env.RAIZ_GLOBAL + "/node-red", process.env.NR_HOME + "/node_modules"].filter(Boolean)
    .flatMap((d) => [d, d + "/node_modules/@node-red/editor-api", d + "/node_modules/@node-red/runtime"]);
  let b; for (const m of ["bcryptjs", "bcrypt"]) { try { b = require(require.resolve(m, { paths: p })); break; } catch {} }
  if (!b) { console.error("No encontré bcrypt de Node-RED"); process.exit(1); }
  process.stdout.write(b.hashSync(process.env.C1, 8));
')"
[[ "$HASH" == \$2* ]] || { echo "No se pudo generar la clave cifrada. No se cambió nada."; exit 1; }

RESPALDO="$SETTINGS.bak-$(date +%Y%m%d-%H%M%S)"
cp "$SETTINGS" "$RESPALDO"
export USUARIO HASH SETTINGS
node -e '
  const fs = require("fs"); const f = process.env.SETTINGS; let s = fs.readFileSync(f, "utf8");
  const re = new RegExp("(username:\\s*\"" + process.env.USUARIO + "\"\\s*,\\s*password:\\s*\")[^\"]*(\")");
  if (!re.test(s)) { console.error("No encontré la línea de " + process.env.USUARIO); process.exit(1); }
  s = s.replace(re, (_, a, b) => a + process.env.HASH + b);
  fs.writeFileSync(f, s);
'
node -e "require('$SETTINGS')" || { cp "$RESPALDO" "$SETTINGS"; echo "settings.js quedó inválido: se restauró el respaldo."; exit 1; }

echo "  ✔ Clave de '$USUARIO' cambiada (respaldo: $RESPALDO)"
pm2 restart "$NR_PM2" >/dev/null && echo "  ✔ $NR_PM2 reiniciado. Entra con '$USUARIO' y la clave nueva."
