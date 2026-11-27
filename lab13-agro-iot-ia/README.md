# Laboratorio 13: Agro-IoT con Node-RED, Gemini IA y Telegram

Un ESP32 pide por el Monitor Serie la **temperatura**, la **humedad ambiental**, la **humedad de suelo** y el **tipo de cultivo**. Publica esos datos en JSON por MQTT. Node-RED los valida, los muestra en el dashboard y consulta a **Gemini** por HTTP POST. La recomendación llega al dashboard, a **Telegram** y al Monitor Serie del ESP32. La ventilación (LED) y el riego (servo) se controlan desde el dashboard, desde una página web propia o desde el chat.

```text
ESP32 (Monitor Serie) ──MQTT agro/sebastian/datos──► Node-RED ──HTTP POST──► Gemini (generateContent)
   ▲  LED GPIO 26 / servo GPIO 13                       │  ├─► /ui      dashboard (gauges, histórico, botones)
   │                                                    │  ├─► /prompt  prompt exacto (http in + template)
   └──── agro/sebastian/led | servo ◄───────────────────┤  ├─► /agro    página web con fetch
         agro/sebastian/estado (confirmación) ─────────►│  └─► Telegram sendMessage / getUpdates (/abrir_servo …)
```

| Archivo | Para qué |
|---|---|
| `firmware/agro_esp32/` | Firmware del ESP32 real (MQTTS 8883 al bróker del grupo). Copiar `secrets.example.h` como `secrets.h` |
| `wokwi/` | Mismo firmware para el simulador Wokwi (`sketch.ino`, `diagram.json`, `libraries.txt`) |
| `generar-flujo.py` | Genera el flujo de Node-RED. El código de cada nodo function está aquí |
| `flows/flows-lab13-sebastian.json` | Flujo listo para importar (pestaña **Lab 13**, 71 nodos) |
| `web/prompt.html`, `web/agro.html` | Plantillas de `/prompt` y `/agro` (van dentro del flujo) |
| `deploy/instalar-lab13.js` | Instala el flujo en la VM con un comando y guarda las claves cifradas |
| `informe/` | Informe del laboratorio (`.docx`), sus capturas y el script que lo genera |
| `../test/lab13-flujo.test.js` | 14 pruebas de los nodos function (`npm test`) |

## Tópicos MQTT

| Tópico | Sentido | Valor |
|---|---|---|
| `agro/<usuario>/datos` | ESP32 → Node-RED | `{"temp":28,"hum_amb":65,"hum_suelo":30,"cultivo":"Tomate"}` |
| `agro/<usuario>/led` | Node-RED → ESP32 | `ON`, `OFF`, `TOGGLE` |
| `agro/<usuario>/servo` | Node-RED → ESP32 | `ABRIR` (90°), `CERRAR` (0°), `TOGGLE` o un ángulo |
| `agro/<usuario>/estado` | ESP32 → Node-RED | `{"led":"ON","servo":90}` (retenido) |
| `agro/<usuario>/status` | ESP32 | `ONLINE` / `OFFLINE` (Last Will) |
| `agro/<usuario>/ia` | Node-RED → ESP32 | Texto de la recomendación (se imprime en el Monitor Serie) |

## HTTP (Node-RED)

| Ruta | Qué hace |
|---|---|
| `GET /prompt` | Página con el texto exacto del último prompt enviado a Gemini |
| `GET /agro` | Página web personalizada (Actividad 3) |
| `GET /api/agro/estado` | `{lectura, actuadores, recomendacion}` |
| `POST /api/agro/recomendacion` | Consulta a Gemini con la última lectura y devuelve `{ok, texto, ms, modelo}` |
| `POST /api/agro/servo` | `{"accion":"abrir"\|"cerrar"\|"toggle"}` → `202 {ok, topic, orden}` |
| `POST /api/agro/ventilacion` | `{"accion":"on"\|"off"\|"toggle"}` |

## Claves: Gemini y Telegram

Las claves **no** van en el flujo ni en el repositorio. Son variables de entorno de la pestaña *Lab 13*: doble clic en la pestaña → ícono de lista (*Environment Variables*).

| Variable | Tipo | De dónde sale |
|---|---|---|
| `GEMINI_API_KEY` | credencial (cifrada) | <https://aistudio.google.com/apikey> → *Create API key* |
| `GEMINI_MODEL` | texto | `gemini-2.5-flash` (la de la consigna) |
| `TELEGRAM_TOKEN` | credencial (cifrada) | En Telegram, habla con **@BotFather** → `/newbot` → copia el token |
| `TELEGRAM_CHAT_ID` | texto | Opcional. Si está vacío, el primer chat que escriba `/start` queda registrado. Con un valor, el bot solo obedece a ese chat |

La consigna muestra la URL `...:generateContent?key=TU_API_KEY`. El flujo usa la misma URL, pero manda la clave en la cabecera `x-goog-api-key`. Google acepta las dos formas, y así la clave no queda en la URL ni en los logs.

## Instalar en la VM (Node-RED principal, `/admin`)

En la VM, **sin sudo**, desde `~/iot-dashboard`:

```bash
git fetch origin claude/elegant-faraday-864shi && git checkout claude/elegant-faraday-864shi && git pull
```

```bash
node lab13-agro-iot-ia/deploy/instalar-lab13.js sebastian
```

1. Pide el usuario y la clave del editor de Node-RED.
2. Pide la API key de Gemini, el token del bot y el chat_id (opcional).
3. Reemplaza solo la pestaña *Lab 13*. Reutiliza tu bróker `broker_sebastian` (semanas 11 y 14), que ya tiene tu usuario MQTT.
4. Se puede repetir. Si dejas una clave en blanco, conserva la que ya estaba guardada.

**Forma manual:** ☰ → *Import* → `flows/flows-lab13-sebastian.json`. Si avisa que el bróker ya existe, **no lo reemplaces**. Luego doble clic en la pestaña → *Environment Variables* → pega las claves → *Done* → **Deploy**.

Necesita `node-red-dashboard`, que ya está en el Node-RED principal (`/ui`). No hace falta `node-red-contrib-telegrambot`: Telegram se usa con nodos `http request`.

Para probar sin ESP32 están los nodos inject **Simular ESP32: Tomate / Palta**.

## ESP32

**Circuito:** LED + resistencia de 220 Ω entre GPIO 26 y GND (ventilación). Servo SG90: señal a GPIO 13, rojo a 5 V (VIN) y marrón a GND (riego).

**ESP32 real:** abre `firmware/agro_esp32/agro_esp32.ino` en el Arduino IDE. Instala las librerías **PubSubClient** y **ESP32Servo** y completa `secrets.h` con tu Wi-Fi y tu usuario MQTT. Monitor Serie a 115200 baudios, con *Nueva línea*.

**Wokwi (sin circuito):** crea un proyecto ESP32 en <https://wokwi.com/projects/new/esp32> y pega `wokwi/sketch.ino` y `wokwi/diagram.json`. En *Library Manager*, agrega PubSubClient y ESP32Servo y pulsa ▶.

En el simulador se usa el bróker público de pruebas `public.cloud.shiftr.io`, porque Wokwi no llega al MQTTS del curso con nuestras credenciales. Los tópicos son los mismos (`agro/sebastian/...`). Para que el Node-RED de la VM lo escuche, en el nodo bróker cambia el servidor a `public.cloud.shiftr.io`, puerto `1883`, sin TLS, con usuario y clave `public`. Para el ESP32 real, vuelve al bróker del grupo.

## Telegram: comandos del bot

| Comando | Acción |
|---|---|
| `/start` | Ayuda (y registra el chat si `TELEGRAM_CHAT_ID` está vacío) |
| `/abrir_servo`, `/cerrar_servo` | Mueve el servo de riego a 90° / 0° |
| `/ventilacion_on`, `/ventilacion_off` | Enciende o apaga el LED |
| `/estado` | Última lectura y estado de los actuadores |
| `/recomendacion` | Pide a Gemini un diagnóstico en ese momento |

Cada lectura nueva del ESP32 envía la recomendación de Gemini al chat.

## Informe

`informe/LAB13_HTTP_request_y_IA_Rojas.docx` es la plantilla del laboratorio llena con el código, las capturas y los comentarios.

Las capturas que necesitan las claves reales quedan marcadas como **PENDIENTE** en el informe:

- `13-gemini-respuesta-dashboard.jpg`
- `14-telegram-recomendacion-gemini.jpg`
- `15-telegram-comandos-servo.jpg`
- `16-web-recomendacion-ia.jpg`

Guarda esas capturas en `informe/capturas/` con esos nombres y vuelve a generar el informe:

```bash
python3 lab13-agro-iot-ia/informe/generar-informe.py
```

Si cambias el código de un nodo function, regenera el flujo:

```bash
python3 lab13-agro-iot-ia/generar-flujo.py
```

Después corre las pruebas con `npm test`.
