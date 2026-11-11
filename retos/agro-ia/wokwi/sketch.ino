/*
 * Reto IA · Riego inteligente (Wokwi) — GoWayki Cloud
 *
 * 1) Pide por el Monitor Serie, en orden: Temperatura, Humedad ambiental,
 *    Humedad de suelo y Tipo de cultivo. Valida cada dato.
 * 2) Empaqueta los 4 valores en JSON y los publica por MQTTS en gowayki/agro/datos.
 * 3) Escucha las órdenes de Node-RED:
 *      gowayki/agro/led   -> "ON" / "OFF"             LED de ventilación (GPIO 26)
 *      gowayki/agro/servo -> "abrir" / "cerrar" / 0-180  servomotor de riego (GPIO 13)
 *    y confirma el estado real en gowayki/agro/estado (JSON, retenido).
 * 4) Avisa si está en línea en gowayki/agro/status (ONLINE / OFFLINE por Last Will).
 *
 * Librerías (libraries.txt en Wokwi): PubSubClient, ESP32Servo.
 * En Wokwi la red es "Wokwi-GUEST" (sin clave). Para el circuito real cambia
 * WIFI_SSID / WIFI_PASS. Usa el usuario MQTT "wokwi", no el de un integrante:
 * los proyectos de Wokwi pueden quedar públicos.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>

// ---------------- Configuración ----------------
const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASS = "";
const char* MQTT_HOST = "172-214-154-175.sslip.io";
const int   MQTT_PORT = 8883;
const char* MQTT_USER = "wokwi";
const char* MQTT_PASS = "CLAVE_DEL_USUARIO_WOKWI";   // la que pusiste con mosquitto_passwd

const int PIN_LED   = 26;   // LED de ventilación (con resistencia de 220 Ω)
const int PIN_SERVO = 13;   // señal del servomotor de riego
const int ANGULO_CERRADO = 0;
const int ANGULO_ABIERTO = 90;
// Pulsos del TowerPro SG5010: 600-2400 us = 0-180° (90° reales al abrir). Si en tu servo
// 0° zumba contra el tope, sube PULSO_MIN_US a 700; si no llega a 90°, baja PULSO_MIN_US o sube PULSO_MAX_US.
const int PULSO_MIN_US = 600;
const int PULSO_MAX_US = 2400;

const char* T_DATOS  = "gowayki/agro/datos";
const char* T_LED    = "gowayki/agro/led";
const char* T_SERVO  = "gowayki/agro/servo";
const char* T_ESTADO = "gowayki/agro/estado";
const char* T_STATUS = "gowayki/agro/status";

// Raíz de Let's Encrypt (ISRG Root X1): verifica el certificado del bróker
static const char ROOT_CA[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----
)EOF";

WiFiClientSecure net;
PubSubClient mqtt(net);
Servo servo;

bool ledOn = false;
int anguloServo = ANGULO_CERRADO;
unsigned long tReintento = 0;

// ---------------- Ingreso manual por Monitor Serie ----------------
const char* PREGUNTAS[] = {
  "Temperatura (°C)",
  "Humedad ambiental (%)",
  "Humedad de suelo (%)",
  "Tipo de cultivo (ej. papa, maíz, quinua)"
};
const int NUM_PREGUNTAS = 4;
int paso = 0;
float temperatura = 0, humedadAmb = 0, humedadSuelo = 0;
String cultivo;
String linea;

void preguntar() {
  Serial.printf("\n[%d/4] %s: ", paso + 1, PREGUNTAS[paso]);
}

// Convierte el texto a número y verifica el rango; si no sirve, vuelve a preguntar
bool leerNumero(const String& txt, float minimo, float maximo, float& destino) {
  char* fin;
  String t = txt;
  t.replace(',', '.');
  float v = strtof(t.c_str(), &fin);
  if (t.length() == 0 || *fin != '\0' || v < minimo || v > maximo) {
    Serial.printf("\n  ✖ Valor inválido. Escribe un número entre %.0f y %.0f.", minimo, maximo);
    return false;
  }
  destino = v;
  return true;
}

void publicarDatos() {
  // Limpia el nombre del cultivo para que el JSON sea válido
  String c = cultivo;
  c.replace("\\", "");
  c.replace("\"", "");
  char json[256];
  snprintf(json, sizeof(json),
           "{\"temperatura\":%.1f,\"humedad_ambiental\":%.1f,\"humedad_suelo\":%.1f,\"cultivo\":\"%s\",\"dispositivo\":\"wokwi-esp32\"}",
           temperatura, humedadAmb, humedadSuelo, c.c_str());
  Serial.printf("\n\n  JSON -> %s\n", json);
  if (mqtt.connected() && mqtt.publish(T_DATOS, json)) {
    Serial.println("  ✔ Enviado a Node-RED por MQTTS (gowayki/agro/datos)");
  } else {
    Serial.println("  ✖ Sin conexión MQTT: no se pudo enviar. Revisa el Wi-Fi y el usuario wokwi.");
  }
}

void procesarLinea(String txt) {
  txt.trim();
  bool ok = false;
  switch (paso) {
    case 0: ok = leerNumero(txt, -20, 60, temperatura); break;
    case 1: ok = leerNumero(txt, 0, 100, humedadAmb); break;
    case 2: ok = leerNumero(txt, 0, 100, humedadSuelo); break;
    case 3:
      ok = txt.length() > 0 && txt.length() <= 40;
      if (ok) cultivo = txt;
      else Serial.print("\n  ✖ Escribe el nombre del cultivo (máx. 40 letras).");
      break;
  }
  if (ok) paso++;
  if (paso == NUM_PREGUNTAS) {
    publicarDatos();
    paso = 0;
    Serial.println("\n--- Nueva lectura ---");
  }
  preguntar();
}

void leerSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r' || c == '\n') {
      if (linea.length()) { procesarLinea(linea); linea = ""; }
    } else if (linea.length() < 60) {
      linea += c;
      Serial.print(c);   // eco de lo que se escribe
    }
  }
}

// ---------------- Actuadores ----------------
void publicarEstado() {
  char json[96];
  snprintf(json, sizeof(json), "{\"led\":\"%s\",\"servo\":\"%s\",\"angulo\":%d}",
           ledOn ? "ON" : "OFF", anguloServo > ANGULO_CERRADO ? "abierto" : "cerrado", anguloServo);
  mqtt.publish(T_ESTADO, json, true);
}

// Mueve el servo de forma suave hasta el ángulo pedido. Se queda conectado (sin detach):
// al reconectarlo, la librería lo manda primero al centro y da un salto raro.
void moverServo(int angulo) {
  int destino = constrain(angulo, 0, 180);
  if (!servo.attached()) servo.attach(PIN_SERVO, PULSO_MIN_US, PULSO_MAX_US);
  int paso = destino > anguloServo ? 2 : -2;
  for (int a = anguloServo; (paso > 0) ? (a < destino) : (a > destino); a += paso) {
    servo.write(a);
    delay(10);                       // ~0,5 s para 90°: giro suave y menos pico de corriente
  }
  servo.write(destino);
  anguloServo = destino;
  Serial.printf("\n  [SERVO] %d° (%s)\n", anguloServo, anguloServo > ANGULO_CERRADO ? "riego abierto" : "riego cerrado");
}

void callback(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();

  if (strcmp(topic, T_LED) == 0) {
    msg.toUpperCase();
    if (msg != "ON" && msg != "OFF") return;
    ledOn = (msg == "ON");
    digitalWrite(PIN_LED, ledOn ? HIGH : LOW);
    Serial.printf("\n  [LED] ventilación %s\n", ledOn ? "ENCENDIDA" : "APAGADA");
  } else if (strcmp(topic, T_SERVO) == 0) {
    msg.toLowerCase();
    if (msg == "abrir") moverServo(ANGULO_ABIERTO);
    else if (msg == "cerrar") moverServo(ANGULO_CERRADO);
    else {
      char* fin;
      long a = strtol(msg.c_str(), &fin, 10);
      if (msg.length() == 0 || *fin != '\0' || a < 0 || a > 180) return;
      moverServo((int)a);
    }
  } else {
    return;
  }
  publicarEstado();
  preguntar();
}

// ---------------- Conexión ----------------
void conectarWiFi() {
  Serial.printf("Conectando a %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) { delay(300); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " OK" : " sin conexión (se reintenta)");
}

void intentarMQTT() {
  if (WiFi.status() != WL_CONNECTED) { WiFi.reconnect(); return; }
  String id = "wokwi-agro-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.printf("\n[MQTT] Conectando a %s:%d como %s... ", MQTT_HOST, MQTT_PORT, MQTT_USER);
  if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS, T_STATUS, 1, true, "OFFLINE")) {
    Serial.println("OK (TLS)");
    mqtt.publish(T_STATUS, "ONLINE", true);
    mqtt.subscribe(T_LED, 1);
    mqtt.subscribe(T_SERVO, 1);
    publicarEstado();
    preguntar();
  } else {
    // rc 5 = usuario o clave incorrectos; rc -2 = sin conexión TCP/TLS
    char err[100] = "";
    net.lastError(err, sizeof(err));
    Serial.printf("fallo rc=%d %s (reintento en 5 s)\n", mqtt.state(), err);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);
  servo.setPeriodHertz(50);
  servo.attach(PIN_SERVO, PULSO_MIN_US, PULSO_MAX_US);
  servo.write(ANGULO_CERRADO);       // arranca cerrado
  anguloServo = ANGULO_CERRADO;
  Serial.printf("\n  [SERVO] %d° (riego cerrado)\n", anguloServo);

  Serial.println("\n=== Reto IA · Riego inteligente (GoWayki) ===");
  conectarWiFi();
  net.setCACert(ROOT_CA);
  net.setHandshakeTimeout(30);   // si TLS no responde, avisa en 30 s en vez de quedarse colgado
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(30);
  intentarMQTT();
  preguntar();
}

void loop() {
  if (!mqtt.connected()) {
    if (millis() - tReintento > 5000) { tReintento = millis(); intentarMQTT(); }
  } else {
    mqtt.loop();
  }
  leerSerial();
}
