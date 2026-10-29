# 🦊 GoWayki Cloud IoT Enterprise — Azure Platform (`v1.0.0`)

Plataforma de infraestructura IoT desplegada en una máquina virtual Azure con Ubuntu 24.04. Diseñada para supervisar sensores analógicos y controlar actuadores en tiempo real mediante MQTT sobre TLS (MQTTS), con una interfaz web inspirada en Apple macOS Liquid Glass.

---

## 🏗️ Arquitectura de red y seguridad Zero Trust

```text
[ ESP32 DevKit V1 ] (Campo / Hardware)
          |
          | MQTTS - TCP 8883 / TLS / LWT
          v
[ Firewall UFW + Fail2ban ]
          |
          v
[ Mosquitto Broker ]
          |
          |-- TCP 8883: MQTT sobre TLS para clientes externos
          |
          |-- TCP 1883: solo localhost (127.0.0.1)
          |
          v
[ Node.js Backend ]
[ Express + Sessions + EJS ]
          |
          | HTTP local
          v
[ Nginx Reverse Proxy ]
[ HTTPS 443 / Let's Encrypt ]
          |
          v
[ Dashboard Web GoWayki ]
[ Liquid Glass / AMOLED Dark / Apple Light ]
```

### Flujo de comunicación

1. La ESP32 se conecta al broker Mosquitto mediante MQTTS en el puerto TCP 8883.
2. Mosquitto recibe los mensajes y aplica las reglas de autenticación y autorización configuradas.
3. El backend Node.js consume los tópicos MQTT para actualizar el dashboard y gestionar los actuadores.
4. Nginx publica la aplicación web mediante HTTPS en el puerto 443.
5. El mecanismo Last Will and Testament (LWT) permite comunicar el estado `OFFLINE` si la ESP32 pierde inesperadamente su conexión MQTT.

> La arquitectura descrita representa el diseño previsto. La exposición de puertos, las reglas de firewall, el cifrado y el estado de los servicios deben comprobarse directamente en el servidor.

---

## 🛡️ Auditoría y matriz de mitigación de seguridad

| Brecha o vulnerabilidad | Riesgo identificado | Medida de mitigación | Verificación requerida |
|---|---|---|---|
| MQTT sin cifrado en el puerto 1883 | Exposición de datos y credenciales en redes no confiables | Restringir el listener a `127.0.0.1` si solo lo necesita el backend local | Verificar listeners y puertos publicados |
| Comunicación de la ESP32 | Interceptación de datos si se utiliza MQTT sin TLS | Configurar MQTTS en el puerto `8883` con validación del certificado del servidor | Probar la cadena de certificados desde el dispositivo |
| Puertos del servidor | Exposición innecesaria de servicios | Configurar UFW con política de entrada predeterminada `deny` y permitir únicamente los servicios necesarios | Revisar UFW, NSG de Azure y listeners |
| Acceso SSH | Intentos automatizados de fuerza bruta | Configurar Fail2ban y políticas de autenticación SSH seguras | Revisar la jail `sshd` y sus registros |
| Acceso web | Interceptación de tráfico HTTP | Publicar la aplicación mediante HTTPS con certificado válido | Verificar certificado, renovación y redirección HTTP a HTTPS |
| Credenciales | Divulgación de secretos en el código fuente | Usar variables de entorno y archivos protegidos, excluidos de Git | Revisar configuración, permisos e historial del repositorio |
| Control de actuadores | Acciones no autorizadas sobre dispositivos físicos | Aplicar ACL de MQTT y validar la autorización de cada operación | Probar permisos de publicación y suscripción |

### Política de puertos propuesta

| Puerto | Servicio | Exposición recomendada |
|---|---|---|
| TCP 22 | SSH | Restringir por IP cuando sea posible |
| TCP 80 | HTTP / validación y redirección | Público si se requiere |
| TCP 443 | Dashboard HTTPS | Público |
| TCP 8883 | Broker MQTTS | Solo clientes autorizados |
| TCP 1883 | MQTT sin TLS | Solo `127.0.0.1` si se utiliza localmente |

La política debe aplicarse tanto en UFW como en el Network Security Group (NSG) de Azure. No debe bloquearse SSH antes de comprobar que existe una vía de administración alternativa.

---

## 🔌 Implementación MQTTS para ESP32

Ejemplo de integración mediante Arduino IDE, `WiFiClientSecure` y `PubSubClient`.

### Configuración de conexión

```cpp
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>

const char* ssid = "TU_RED_WIFI";
const char* wifi_password = "TU_CONTRASENA_WIFI";

const char* mqtt_server = "172-214-154-175.sslip.io";
const int mqtt_port = 8883;

const char* mqtt_user = "TU_USUARIO_MQTT";
const char* mqtt_password = "TU_CONTRASENA_MQTT";

WiFiClientSecure espClient;
PubSubClient client(espClient);

// Certificado raíz CA en formato PEM.
// Sustituir por la CA que valida el certificado del broker.
const char* root_ca = R"EOF(
-----BEGIN CERTIFICATE-----
PEGA_AQUI_EL_CERTIFICADO_RAIZ_CA
-----END CERTIFICATE-----
)EOF";

void setup() {
  Serial.begin(115200);

  WiFi.begin(ssid, wifi_password);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.println("Conectando a Wi-Fi...");
  }

  Serial.println("Wi-Fi conectado.");

  // Valida el certificado TLS del servidor.
  espClient.setCACert(root_ca);

  client.setServer(mqtt_server, mqtt_port);
}

void reconnect() {
  while (!client.connected()) {
    // LWT: el broker publica OFFLINE si la sesión
    // se pierde inesperadamente.
    bool connected = client.connect(
      "ESP32_GoWayki",
      mqtt_user,
      mqtt_password,
      "casa/status",
      1,
      true,
      "OFFLINE"
    );

    if (connected) {
      client.publish("casa/status", "ONLINE", true);
      Serial.println("Conectado al broker MQTTS.");
    } else {
      Serial.print("Error MQTT, estado: ");
      Serial.println(client.state());
      delay(2000);
    }
  }
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    return;
  }

  if (!client.connected()) {
    reconnect();
  }

  client.loop();
}
```

### Tópicos MQTT

| Tópico | Función | Ejemplo |
|---|---|---|
| `casa/potenciometro` | Lectura del sensor analógico | Valor ADC |
| `casa/led` | Control del actuador | `ON` / `OFF` |
| `casa/status` | Estado de conexión | `ONLINE` / `OFFLINE` |

**Requisitos de seguridad del firmware:**

- Instalar el certificado raíz CA correcto para el certificado presentado por el broker.
- No utilizar `setInsecure()` en una implementación de producción, ya que omite la validación del certificado del servidor.
- No almacenar contraseñas reales en un repositorio público.
- Configurar ACL en Mosquitto para limitar los tópicos que cada dispositivo puede leer o publicar.
- Implementar reconexión con espera progresiva y control de errores en una versión de producción.

> El ejemplo requiere completar el certificado CA y configurar las credenciales antes de compilarlo. El hostname debe coincidir con el nombre incluido en el certificado del broker.

---

## 🚀 Guía de operación y monitoreo del servidor

### 1. Verificar UFW

```bash
sudo ufw status numbered
```

### 2. Verificar Fail2ban

```bash
sudo fail2ban-client status
sudo fail2ban-client status sshd
```

### 3. Verificar Mosquitto

```bash
sudo systemctl status mosquitto
sudo journalctl -u mosquitto -n 100 --no-pager
```

### 4. Verificar Nginx y HTTPS

```bash
sudo nginx -t
sudo systemctl status nginx
sudo certbot certificates
```

### 5. Verificar el backend Node.js

```bash
npx pm2 status
npx pm2 logs iot-web --lines 100
```

### 6. Comprobar puertos en escucha

```bash
sudo ss -lntp
```

Comprobar que el puerto `1883`, si está destinado exclusivamente al backend local, escuche únicamente en `127.0.0.1:1883` y no en todas las interfaces.

---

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

La estructura representa los componentes principales de la aplicación; los archivos adicionales pueden variar según la configuración del proyecto.

---

## 🎨 Características de la interfaz UI/UX

- **Apple Liquid Glass:** superficies translúcidas, bordes suaves y desenfoque visual.
- **AMOLED Dark Mode:** fondo oscuro con énfasis en el contraste.
- **Apple Light Mode:** alternativa visual clara.
- **Selector dinámico de tema:** persistencia de preferencias mediante `localStorage`.
- **Digital Twin:** representación vectorial 2D de la ESP32.
- **Monitorización MQTT:** visualización de sensores y estado de conexión.
- **Control de actuadores:** envío de comandos mediante tópicos MQTT autorizados.

---

## 👨‍💻 Autoría

**Desarrollado por:** Fabricio Sebastian Rojas Agüero

**Institución:** Tecsup — Arequipa, Perú

**Proyecto:** GoWayki Cloud IoT Enterprise

**Versión documentada:** `v1.0.0`
