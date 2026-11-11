# Reto IA · Riego inteligente (Wokwi + Node-RED + Gemini + Telegram)

Va separado del panel IoT: tiene su propia pestaña de Node-RED (`Reto IA · Agro`, nodos `agro_*`), su propio bróker y sus propios tópicos (`agro/*`).

| Reto | Dónde |
|---|---|
| 1. El ESP32 pide los datos por el Monitor Serie y los envía por MQTT. Node-RED arma el prompt, llama a Gemini y muestra el prompt en un endpoint. | `wokwi/`, `/agro/prompt`, `/ui/` → **Riego IA** |
| 2. Bot de Telegram: recibe el diagnóstico y acepta `/abrir_servo`, `/cerrar_servo` y `/estado`. | pestaña de Node-RED |
| 3. Página web con los botones **Consultar Recomendación IA** y **Activar Servomotor**. | `/agro/` |
| Bonus: Gemini devuelve `activar_servo` y `razon`, y Node-RED mueve el servo y el LED solo. | interruptor «IA autónoma» en `/ui/` |

## Tópicos MQTT
- `gowayki/agro/datos`: el ESP32 publica `{"temperatura","humedad_ambiental","humedad_suelo","cultivo"}`.
- `gowayki/agro/led`: recibe `ON` / `OFF`.
- `gowayki/agro/servo`: recibe `abrir` / `cerrar` / un ángulo de 0 a 180.
- `gowayki/agro/estado`: el ESP32 publica el estado del LED y del servo (retained).
- `gowayki/agro/status`: `ONLINE` / `OFFLINE` (LWT).

## Instalación en el servidor
Las claves van solo en variables de entorno, nunca en el repositorio.

1. Crear el usuario MQTT `wokwi`. No uses `-c`: borraría el archivo de contraseñas.
   ```bash
   sudo mosquitto_passwd /etc/mosquitto/passwd wokwi && sudo systemctl restart mosquitto
   ```
2. Cargar la API key de Gemini en Node-RED. La key no queda en el historial de la terminal.
   ```bash
   read -rsp "GEMINI_API_KEY: " GEMINI_API_KEY && export GEMINI_API_KEY && pm2 restart nodered --update-env && pm2 save && unset GEMINI_API_KEY
   ```
   Para el Reto 2, haz lo mismo con `TELEGRAM_BOT_TOKEN` (y opcionalmente `TELEGRAM_CHAT_ID`).
3. Copiar `nginx-agro.conf` dentro del bloque `server` 443, antes de `location /`. Luego ejecutar `sudo nginx -t && sudo systemctl reload nginx`.
4. Instalar el flujo con `git pull && node retos/agro-ia/instalar.js`. Antes de desplegar guarda un respaldo en `~/lab-backups/`.

## Wokwi
1. Crear un proyecto ESP32 nuevo.
2. Pegar `sketch.ino`, `diagram.json` y `libraries.txt`.
3. Poner la clave del usuario `wokwi` en `MQTT_PASS`.
4. En el Monitor Serie, responder: temperatura, humedad ambiental, humedad de suelo y cultivo.
