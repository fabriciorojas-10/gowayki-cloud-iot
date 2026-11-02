# 🚀 GoWayki Cloud Hub — Enterprise IoT System

Plataforma IoT integral desplegada en la nube sobre una arquitectura Linux Debian (Azure VM), que integra telemetría de hardware en tiempo real con **ESP32**, protocolo seguro **MQTTS (Mosquitto Broker)**, un dashboard interactivo en **Node.js/Express + EJS** (diseño AMOLED Liquid Glass / Monokai Dark), comunicación serial entre placas (**UART**) y scripts de automatización en **Python**.

---

## 📌 Resumen de Implementación por Retos (Semanas 10 y 11)

### 🔹 Reto / Ejercicio 1: Dashboard Web y Telemetría MQTTS

**Objetivo:** Monitoreo y control remoto de variables físicas con autenticación de usuarios y canal cifrado SSL/TLS.

**Dónde se implementa:**

- **Dashboard Web (`views/index.ejs`):** Visualización vectorial (gauges) del potenciómetro (%) y sensor de gas MQ-2 (RAW 0–4095), control de actuador LED en tiempo real y métricas del servidor.
- **Servidor Backend (`server.js`):** API REST (`/api/sensor`, `/api/control`) conectada con un cliente MQTT para transmitir datos al broker Mosquitto por el puerto seguro `8883`.
- **ESP32 Firmware:** Captura de credenciales por terminal serie, envío continuo de lecturas analógicas y control del relé/LED en GPIO 23.

---

### 🔹 Reto / Ejercicio 2: Suscriptor MQTTS y Puente Serial (ESP32 → Arduino)

**Objetivo:** Recibir comandos del broker MQTTS en el ESP32 y retransmitirlos físicamente por comunicación serial a una segunda placa o terminal.

**Dónde se implementa:**

- **Firmware ESP32:** Configuración del puerto serie secundario `Serial2` (Hardware UART2) mediante GPIO 16 (RX2) y GPIO 17 (TX2).
- **Función Callback (`callback`):** Al recibir un mensaje en el tópico `casa/mensaje`, procesa el payload, lo imprime en el Monitor Serie USB (115200 baudios) y lo transmite mediante `Serial2.println(message)`.
- **Consola Web Interactiva:** Módulo desplegable en el dashboard para enviar mensajes MQTT y gestionar suscripciones dinámicas.

---

### 🔹 Reto / Ejercicio 3: Cliente Publicador/Suscriptor Python y Control de Sensores

**Objetivo:** Integrar un cliente externo en Python para monitoreo de datos y comunicación bidireccional.

**Dónde se implementa:**

- **Script de PC (`ejercicio3.py`):** Utiliza `paho-mqtt` con TLS conectado al puerto `8883`, suscrito al tópico `casa/potenciometro` para recibir lecturas e imprimir logs en vivo, publicando mensajes de control periódicos.
- **Configuración TLS:** El uso de `ssl.CERT_NONE` desactiva la validación del certificado del broker. Debe limitarse a pruebas controladas; en producción se recomienda verificar el certificado TLS.
- **ESP32 Firmware:** Lee el potenciómetro analógico en GPIO 34, mapea la señal de 0–4095 a 0–100%, imprime los cambios en el Monitor Serie y los publica automáticamente en el broker.

---

## 🛠️ Mapeo de Hardware y Circuito (ESP32 DevKit V1)

| Componente | Pin ESP32 | Tipo / Modo | Descripción / Tópico MQTT |
|---|---|---|---|
| Potenciómetro | GPIO 34 (D34) | ADC1_CH6 | 0–100% → `casa/potenciometro` |
| Detector de Gas MQ-2 | GPIO 35 (D35) | ADC1_CH7 | RAW 0–4095 → `casa/humo` |
| Actuador LED / Relé | GPIO 23 (D23) | Salida digital | ON/OFF → `casa/led` |
| UART2 TX | GPIO 17 (TX2) | Serial 9600 baudios | Reenvío de datos a Arduino |
| UART2 RX | GPIO 16 (RX2) | Serial 9600 baudios | Recepción de datos seriales |

**Nota eléctrica:** Las entradas del ESP32 operan a 3.3 V. La salida analógica del módulo MQ-2 y las señales UART de placas de 5 V deben adaptarse a niveles compatibles antes de conectarse al ESP32.

---

## 💻 Arquitectura de Software y Terminales

```text
                     GOWAYKI CLOUD HUB
                             |
                   AZURE VM / DEBIAN
                             |
                   MOSQUITTO MQTTS
                         TCP 8883
                             |
           +-----------------+-----------------+
           |                 |                 |
           v                 v                 v
    DASHBOARD WEB      ESP32 FIRMWARE     PYTHON SCRIPT
    Node.js/Express     Arduino IDE        ejercicio3.py
           |                 |                 |
    - EJS Dashboard    - ADC GPIO 34/35   - Paho MQTT
    - Gauges 2D/3D     - LED GPIO 23      - Cliente TLS
    - Digital Twin     - Monitor USB      - Suscriptor
    - Terminal MQTT    - UART2 TX/RX      - Publicador
           |                 |
           v                 v
    NAVEGADOR WEB       ARDUINO / PLACA 2
                       Serial2 - 9600 baud
```

---

## 📡 Tópicos MQTT

| Tópico | Función |
|---|---|
| `casa/potenciometro` | Publicación del porcentaje del potenciómetro |
| `casa/humo` | Publicación de la lectura analógica del MQ-2 |
| `casa/led` | Control o estado del LED/relé |
| `casa/mensaje` | Mensajería MQTT hacia el ESP32 y UART2 |

---

## 🚀 Guía de Ejecución

### 1. Iniciar el servidor web (Azure VM)

```bash
cd ~/iot-dashboard
npm install
pm2 restart server
```

> El comando `pm2 restart server` presupone que el proceso se registró con el nombre `server`. Verificar primero mediante `pm2 list`. Para el arranque inicial se puede utilizar `pm2 start server.js --name server`.

### 2. Ejecutar el script cliente Python (PC local)

En Ubuntu:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install paho-mqtt
python ejercicio3.py
```

En Windows PowerShell:

```powershell
py -m pip install paho-mqtt
py ejercicio3.py
```

### 3. Cargar firmware en ESP32

1. Abrir el proyecto correspondiente en Arduino IDE.
2. Seleccionar la placa **ESP32 Dev Module**.
3. Seleccionar el puerto USB correspondiente.
4. Compilar y cargar el firmware.
5. Abrir el Monitor Serie a **115200 baudios**.
6. Ingresar los datos solicitados por el firmware durante el arranque.
7. Verificar la conexión al broker y la publicación de los sensores.

---

## 🔐 Seguridad y Recomendaciones

- Utilizar TLS para las conexiones MQTT por el puerto `8883`.
- Verificar certificados TLS válidos cuando se despliegue en producción.
- Mantener contraseñas, tokens y claves privadas fuera del repositorio.
- Restringir puertos y accesos mediante firewall.
- Validar los comandos recibidos antes de accionar los dispositivos.
- Configurar permisos mínimos para los clientes MQTT.

---

## 👨‍💻 Autor

**Fabricio Sebastian Rojas Agüero**  
**Tecsup — 2026**

Proyecto académico de integración IoT, servicios cloud, comunicación MQTT segura y sistemas embebidos.
