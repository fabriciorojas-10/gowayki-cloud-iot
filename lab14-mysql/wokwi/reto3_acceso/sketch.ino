/*
 * Semana 14 — Reto 3: Control de acceso con credenciales validadas en MySQL
 *
 *   LED Verde   GPIO 27  (con resistencia de 220 Ω a GND)
 *   LED Rojo    GPIO 14  (con resistencia de 220 Ω a GND)
 *   Servomotor  GPIO 13  señal (naranja/amarillo); rojo a 5 V (VIN) y marrón a GND común
 *
 * 1. El Monitor Serie pide Usuario y Contraseña (115200 baudios, fin de línea "Nueva línea").
 * 2. Al pulsar Enter se publica  planta/<MQTT_USER>/acceso/req  {"usuario":"...","clave":"..."}
 * 3. Node-RED consulta la tabla usuarios de MySQL y responde en  planta/<MQTT_USER>/acceso/resp
 *      "PERMITIDO;<nombre>" -> LED verde + servo a 90° (puerta abierta)
 *      "DENEGADO;<motivo>"  -> LED rojo  + servo a 0°  (puerta cerrada)
 *
 * Librerías: PubSubClient (Nick O'Leary) y ESP32Servo (Kevin Harrington).
 */
#include <WiFi.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>
// ---- secrets.h del simulador Wokwi (en el ESP32 real va en secrets.h, con el bróker MQTTS del curso) ----
#define WIFI_SSID   "Wokwi-GUEST"
#define WIFI_PASS   ""
#define MQTT_HOST   "public.cloud.shiftr.io"   // bróker público de pruebas: usuario y clave "public"
#define MQTT_PORT   1883
#define MQTT_USER   "public"
#define MQTT_PASS   "public"
#define MQTT_ID     "sebastian"                // tópicos planta/sebastian/... (los mismos que en la VM)
// ----------------------------------------------------------------------------------------------------------

const int PIN_VERDE = 27;
const int PIN_ROJO  = 14;
const int PIN_SERVO = 13;

const int ANGULO_CERRADO = 0;
const int ANGULO_ABIERTO = 90;

// Tiempo que la barrera queda abierta / el LED rojo encendido. 0 = no volver solo al estado de reposo.
const unsigned long TIEMPO_ABIERTO_MS  = 5000;
const unsigned long TIEMPO_DENEGADO_MS = 3000;
const unsigned long ESPERA_RESPUESTA_MS = 8000;

WiFiClient net;  // sin TLS en el simulador
PubSubClient mqtt(net);
Servo barrera;
String tReq, tResp;

enum Estado { PIDE_USUARIO, PIDE_CLAVE, ESPERANDO, MOSTRANDO };
Estado estado = PIDE_USUARIO;
String linea, usuario, respuesta;
bool hayRespuesta = false;
unsigned long tEstado = 0, tMostrar = 0;

void reposo() {
  digitalWrite(PIN_VERDE, LOW);
  digitalWrite(PIN_ROJO, LOW);
  barrera.write(ANGULO_CERRADO);
}

void permitir(const String& nombre) {
  digitalWrite(PIN_ROJO, LOW);
  digitalWrite(PIN_VERDE, HIGH);
  barrera.write(ANGULO_ABIERTO);
  Serial.printf("\n>>> ACCESO PERMITIDO. Bienvenido(a), %s. Barrera abierta (%d°)\n", nombre.c_str(), ANGULO_ABIERTO);
  tMostrar = TIEMPO_ABIERTO_MS;
}

void denegar(const String& motivo) {
  digitalWrite(PIN_VERDE, LOW);
  digitalWrite(PIN_ROJO, HIGH);
  barrera.write(ANGULO_CERRADO);
  Serial.printf("\n>>> ACCESO DENEGADO: %s. Barrera cerrada (%d°)\n", motivo.c_str(), ANGULO_CERRADO);
  tMostrar = TIEMPO_DENEGADO_MS;
}

void pedirUsuario() {
  estado = PIDE_USUARIO;
  Serial.print("\nUsuario: ");
}

// La respuesta llega dentro de mqtt.loop(); se guarda y se procesa en loop()
void callback(char* topic, byte* payload, unsigned int len) {
  respuesta = "";
  for (unsigned int i = 0; i < len; i++) respuesta += (char)payload[i];
  hayRespuesta = true;
}

void conectarWiFi() {
  Serial.printf("[WiFi] Conectando a %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.printf("\n[WiFi] OK, IP %s\n", WiFi.localIP().toString().c_str());
}

void conectarMQTT() {
  while (!mqtt.connected()) {
    if (WiFi.status() != WL_CONNECTED) conectarWiFi();
    String id = "esp32-acceso-" + String((uint32_t)ESP.getEfuseMac(), HEX);
    Serial.printf("[MQTT] Conectando a %s:%d como %s... ", MQTT_HOST, MQTT_PORT, MQTT_USER);
    if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS)) {
      Serial.println("OK");
      mqtt.subscribe(tResp.c_str(), 1);
    } else {
      Serial.printf("fallo rc=%d, reintento en 3 s\n", mqtt.state());
      delay(3000);
    }
  }
}

String jsonTexto(const String& s) {
  String r;
  for (unsigned int i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '"' || c == '\\') { r += '\\'; r += c; }
    else if ((uint8_t)c >= 0x20) r += c;
  }
  return r;
}

void enviarCredenciales(const String& clave) {
  String json = "{\"usuario\":\"" + jsonTexto(usuario) + "\",\"clave\":\"" + jsonTexto(clave) + "\"}";
  hayRespuesta = false;
  if (mqtt.publish(tReq.c_str(), json.c_str())) {
    Serial.println("Consultando a MySQL...");
    estado = ESPERANDO;
    tEstado = millis();
  } else {
    denegar("no se pudo enviar al servidor");
    estado = MOSTRANDO;
    tEstado = millis();
  }
}

// Lee el Monitor Serie sin bloquear; devuelve true cuando hay una línea completa
bool leerLinea() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r' || c == '\n') {
      if (linea.length()) return true;
    } else if (c == 8 || c == 127) {
      if (linea.length()) linea.remove(linea.length() - 1);
    } else if (linea.length() < 64) {
      linea += c;
    }
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\nSemana 14 - Reto 3: Control de acceso con MySQL");

  pinMode(PIN_VERDE, OUTPUT);
  pinMode(PIN_ROJO, OUTPUT);
  ESP32PWM::allocateTimer(0);
  barrera.setPeriodHertz(50);
  barrera.attach(PIN_SERVO, 500, 2400);
  reposo();

  tReq  = String("planta/") + MQTT_ID + "/acceso/req";
  tResp = String("planta/") + MQTT_ID + "/acceso/resp";

  conectarWiFi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setKeepAlive(30);
  conectarMQTT();

  Serial.println("\n=== BARRERA DE ACCESO - ZONA CRÍTICA ===");
  pedirUsuario();
}

void loop() {
  if (!mqtt.connected()) conectarMQTT();
  mqtt.loop();

  switch (estado) {
    case PIDE_USUARIO:
      if (leerLinea()) {
        usuario = linea; usuario.trim(); linea = "";
        Serial.println(usuario);
        if (usuario.length()) { estado = PIDE_CLAVE; Serial.print("Contraseña: "); }
        else pedirUsuario();
      }
      break;

    case PIDE_CLAVE:
      if (leerLinea()) {
        String clave = linea; linea = "";
        for (unsigned int i = 0; i < clave.length(); i++) Serial.print('*');
        Serial.println();
        enviarCredenciales(clave);
      }
      break;

    case ESPERANDO:
      if (hayRespuesta) {
        hayRespuesta = false;
        int sep = respuesta.indexOf(';');
        String resultado = sep >= 0 ? respuesta.substring(0, sep) : respuesta;
        String detalle   = sep >= 0 ? respuesta.substring(sep + 1) : "";
        if (resultado == "PERMITIDO") permitir(detalle);
        else denegar(detalle.length() ? detalle : "respuesta inválida");
        estado = MOSTRANDO;
        tEstado = millis();
      } else if (millis() - tEstado >= ESPERA_RESPUESTA_MS) {
        denegar("el servidor no respondió (¿Node-RED o MySQL caídos?)");
        estado = MOSTRANDO;
        tEstado = millis();
      }
      break;

    case MOSTRANDO:
      // Mientras la barrera está abierta / el LED rojo encendido se ignora lo que se escriba
      while (Serial.available()) Serial.read();
      if (tMostrar > 0 && millis() - tEstado >= tMostrar) {
        reposo();
        Serial.println("Barrera cerrada. Siguiente trabajador.");
        pedirUsuario();
      } else if (tMostrar == 0) {
        pedirUsuario();  // sin tiempo: se queda como está hasta el próximo intento
      }
      break;
  }
}
