# 🦊 GoWayki Cloud IoT Enterprise — Azure Platform (`v1.0.0`)

Plataforma IoT desplegada en una máquina virtual Azure con Ubuntu 24.04. Permite supervisar sensores analógicos y controlar actuadores en tiempo real mediante MQTT, con un dashboard web de estética Apple macOS Liquid Glass.

---

## 🏗️ Arquitectura del sistema

```text
[ ESP32 DevKit V1 ] (Dispositivo físico)
          |
          | MQTT / TCP 1883
          | TLS disponible según configuración
          v
[ Mosquitto Broker ]
          |
          | Cliente MQTT
          v
[ Node.js Backend ]
[ Express + Sessions + EJS ]
          |
          | HTTP local
          v
[ Nginx Reverse Proxy ]
[ HTTPS / Let's Encrypt ]
          |
          v
[ Dashboard Web GoWayki ]
[ Liquid Glass / AMOLED Dark / Apple Light ]
```

## 🛡️ Infraestructura y seguridad

- **Servidor:** Azure Virtual Machine con Ubuntu 24.04, identificada como `GoWaykiTEC`.
- **Memoria:** configuración de Swap de 2 GB, si permanece habilitada en el servidor.
- **Procesos:** PM2 para gestionar el backend Node.js y configuración de inicio persistente mediante `systemd`, si está habilitada.
- **HTTPS:** Nginx como proxy inverso y certificado de Let's Encrypt para el dominio:
  `https://172-214-154-175.sslip.io`
- **Autenticación web:** formulario `/login` y sesiones gestionadas mediante `express-session`.
- **Autenticación MQTT:** acceso mediante credenciales configuradas en Mosquitto. Las conexiones anónimas deben permanecer deshabilitadas.
- **Disponibilidad:** Last Will and Testament (LWT) para comunicar el estado de conexión de la ESP32.
- **Credenciales:** almacenar contraseñas y secretos en variables de entorno o archivos protegidos excluidos del control de versiones. No incluirlos en el README.

> La disponibilidad real de TLS, las reglas de acceso, el certificado, la persistencia de PM2 y la configuración de autenticación deben verificarse directamente en el servidor.

## 🔌 Ficha tecnológica de campo — ESP32

| Parámetro | Configuración |
|---|---|
| Broker MQTT | `172.214.154.175` |
| Puerto MQTT | `1883` |
| Usuario MQTT | `sebastian_r` |
| Contraseña MQTT | Variable de entorno o secreto protegido |
| Tópico del potenciómetro | `casa/potenciometro` |
| Entrada analógica | GPIO 34 |
| Tópico del relé/LED | `casa/led` |
| Salida del actuador | GPIO 2 |
| Tópico de estado | `casa/status` |
| Estados LWT | `ONLINE` / `OFFLINE` |

**Nota:** el puerto `1883` normalmente utiliza MQTT sin cifrado TLS. Para producción, se recomienda configurar MQTT sobre TLS, habitualmente en el puerto `8883`, o restringir el puerto existente mediante firewall y reglas de red adecuadas.

## 🎨 Características de la interfaz UI/UX

- **Apple Liquid Glass:** superficies translúcidas, bordes suaves, desenfoques y reflejos de luz.
- **Tema AMOLED Dark:** interfaz oscura con fondo `#000000`.
- **Apple Light Mode:** alternativa de apariencia clara.
- **Selector de tema:** persistencia de preferencias mediante `localStorage`.
- **Digital Twin:** representación vectorial 2D de la placa ESP32 sincronizada con los datos recibidos.
- **Monitorización en tiempo real:** visualización del valor del potenciómetro, estado de conexión y control del actuador mediante MQTT.

## 📂 Estructura del repositorio

```text
iot-dashboard/
├── public/
│   └── images/
│       └── logo.svg
├── views/
│   ├── login.ejs
│   └── index.ejs
├── server.js
├── package.json
└── README.md
```

## 🚀 Instalación y despliegue

### 1. Instalar dependencias

```bash
npm install
```

### 2. Configurar variables de entorno

Configurar las variables requeridas por la aplicación en un archivo de entorno protegido o en el gestor de secretos del servidor. Los nombres concretos deben coincidir con los que utiliza `server.js`.

No subir archivos `.env` con credenciales al repositorio.

### 3. Iniciar el backend con PM2

```bash
npx pm2 start server.js --name "iot-web"
npx pm2 save
```

La configuración de inicio automático de PM2 debe habilitarse y verificarse para el usuario que ejecuta el servicio.

### 4. Verificar los servicios

```bash
sudo systemctl status nginx
sudo systemctl status mosquitto
npx pm2 status
```

### 5. Consultar los registros

```bash
npx pm2 logs iot-web --lines 100
```

## 👨‍💻 Autoría

**Desarrollado por:** Fabricio Sebastian Rojas Agüero

**Institución:** Tecsup — Arequipa, Perú

**Proyecto:** GoWayki Cloud IoT Enterprise

**Versión documentada:** `v1.0.0`
