/*
 * Laboratorio 13 — Nodo Agro-IoT con ESP32, Node-RED, Gemini IA y Telegram
 *
 *   LED ventilación  GPIO 26  (con resistencia de 220 Ω a GND)
 *   Servo de riego   GPIO 13  señal (naranja); rojo a 5 V (VIN) y marrón a GND común
 *
 * 1. Por el Monitor Serie (115200 baudios, fin de línea "Nueva línea") pide, uno por uno:
 *      Temperatura (°C), Humedad ambiental (%), Humedad de suelo (%) y Tipo de cultivo.
 *    Cada valor se valida (rango y número) y, si está mal, se vuelve a pedir.
 * 2. Empaqueta los 4 datos en JSON y los publica en  agro/<MQTT_ID>/datos
 *      {"temp":28,"hum_amb":65,"hum_suelo":30,"cultivo":"Tomate"}
 *    La misma línea sale por el Monitor Serie con el prefijo "JSON:" (camino Serie).
 * 3. Escucha las órdenes de Node-RED (dashboard, página web o Telegram):
 *      agro/<MQTT_ID>/led    ON | OFF | TOGGLE        -> LED de ventilación
 *      agro/<MQTT_ID>/servo  ABRIR | CERRAR | 0..180  -> servo de riego (abrir = 90°)
 *    y confirma el estado real en  agro/<MQTT_ID>/estado  {"led":"ON","servo":90} (retenido).
 * 4. Muestra en el Monitor Serie la recomendación de Gemini que llega por agro/<MQTT_ID>/ia
 *
 * Librerías: PubSubClient (Nick O'Leary) y ESP32Servo (Kevin Harrington).
 * Copia secrets.example.h como secrets.h y completa tus datos (secrets.h no se sube a Git).
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ESP32Servo.h>
// ---- secrets.h del simulador (en el ESP32 real va en secrets.h) ----
// Datos para el simulador Wokwi (no son claves reales: es un bróker público de pruebas).
// El firmware es el mismo de firmware/agro_esp32/; solo cambia este archivo.

#define WIFI_SSID   "Wokwi-GUEST"
#define WIFI_PASS   ""

// shiftr.io público: acepta el usuario y la clave "public". Sin TLS en el simulador.
#define MQTT_HOST   "public.cloud.shiftr.io"
#define MQTT_PORT   1883
#define MQTT_TLS    0
#define MQTT_USER   "public"
#define MQTT_PASS   "public"
#define MQTT_ID     "sebastian"   // mismos tópicos que en la VM: agro/sebastian/...
// ---------------------------------------------------------------------

#ifndef MQTT_TLS
#define MQTT_TLS 1
#endif
#ifndef MQTT_ID
#define MQTT_ID MQTT_USER   // nombre en los tópicos agro/<MQTT_ID>/...
#endif
#if MQTT_TLS
#include "root_ca.h"
WiFiClientSecure net;
#else
WiFiClient net;  // solo para el simulador con un bróker público de pruebas
#endif

const int PIN_LED   = 26;
const int PIN_SERVO = 13;
const int SERVO_CERRADO = 0;
const int SERVO_ABIERTO = 90;

PubSubClient mqtt(net);
Servo riego;
String tDatos, tLed, tServo, tEstado, tIa, tStatus;

bool ledOn = false;
int anguloServo = SERVO_CERRADO;

// ---------- Ingreso manual por el Monitor Serie ----------
struct Pregunta { const char* texto; float minimo; float maximo; };
const Pregunta PREGUNTAS[] = {
  { "Temperatura (°C) [-10 a 60]", -10, 60 },
  { "Humedad ambiental (%) [0 a 100]", 0, 100 },
  { "Humedad de suelo (%) [0 a 100]", 0, 100 },
  { "Tipo de cultivo (ej. Tomate)", 0, 0 },   // texto
};
const int NUM_PREGUNTAS = 4;
int paso = 0;
float valores[3];
String cultivo, linea;

// Orden recibida dentro del callback; se aplica en loop()
String ordenTopic, ordenValor, textoIa;
bool hayOrden = false, hayIa = false;

void publicarEstado() {
  char json[48];
  snprintf(json, sizeof(json), "{\"led\":\"%s\",\"servo\":%d}", ledOn ? "ON" : "OFF", anguloServo);
  mqtt.publish(tEstado.c_str(), json, true);
}

void aplicarLed(bool on) {
  ledOn = on;
  digitalWrite(PIN_LED, on ? HIGH : LOW);
  Serial.printf("\n[VENTILACIÓN] LED GPIO %d -> %s\n", PIN_LED, on ? "ENCENDIDO" : "APAGADO");
  publicarEstado();
}

void aplicarServo(int angulo) {
  anguloServo = constrain(angulo, 0, 180);
  riego.write(anguloServo);
  Serial.printf("\n[RIEGO] Servo GPIO %d -> %d° (%s)\n", PIN_SERVO, anguloServo,
                anguloServo >= SERVO_ABIERTO ? "válvula ABIERTA" : "válvula CERRADA");
  publicarEstado();
}

void callback(char* topic, byte* payload, unsigned int len) {
  String v;
  v.reserve(len);
  for (unsigned int i = 0; i < len; i++) v += (char)payload[i];
  if (tIa == topic) { textoIa = v; hayIa = true; return; }
  ordenTopic = topic;
  ordenValor = v;
  ordenValor.trim();
  ordenValor.toUpperCase();
  hayOrden = true;
}

void procesarOrden() {
  hayOrden = false;
  if (ordenTopic == tLed) {
    if (ordenValor == "ON" || ordenValor == "1") aplicarLed(true);
    else if (ordenValor == "OFF" || ordenValor == "0") aplicarLed(false);
    else if (ordenValor == "TOGGLE") aplicarLed(!ledOn);
  } else if (ordenTopic == tServo) {
    if (ordenValor == "ABRIR") aplicarServo(SERVO_ABIERTO);
    else if (ordenValor == "CERRAR") aplicarServo(SERVO_CERRADO);
    else if (ordenValor == "TOGGLE") aplicarServo(anguloServo >= SERVO_ABIERTO ? SERVO_CERRADO : SERVO_ABIERTO);
    else if (ordenValor.length() && isDigit(ordenValor[0])) aplicarServo(ordenValor.toInt());
  }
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
    String id = "esp32-agro-" + String((uint32_t)ESP.getEfuseMac(), HEX);
    Serial.printf("[MQTT] Conectando a %s:%d como %s... ", MQTT_HOST, MQTT_PORT, MQTT_USER);
    if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS, tStatus.c_str(), 1, true, "OFFLINE")) {
      Serial.println(MQTT_TLS ? "OK (TLS)" : "OK");
      mqtt.publish(tStatus.c_str(), "ONLINE", true);
      mqtt.subscribe(tLed.c_str(), 1);
      mqtt.subscribe(tServo.c_str(), 1);
      mqtt.subscribe(tIa.c_str(), 0);
      publicarEstado();
    } else {
      Serial.printf("fallo rc=%d, reintento en 3 s\n", mqtt.state());
      delay(3000);
    }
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
    } else if (linea.length() < 40) {
      linea += c;
    }
  }
  return false;
}

void preguntar() {
  Serial.printf("\n%d/%d  %s: ", paso + 1, NUM_PREGUNTAS, PREGUNTAS[paso].texto);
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

String numero(float v) {
  String s = String(v, 1);
  if (s.endsWith(".0")) s.remove(s.length() - 2);
  return s;
}

void enviarLectura() {
  String json = "{\"temp\":" + numero(valores[0]) + ",\"hum_amb\":" + numero(valores[1]) +
                ",\"hum_suelo\":" + numero(valores[2]) + ",\"cultivo\":\"" + jsonTexto(cultivo) + "\"}";
  Serial.println("\nJSON:" + json);
  if (mqtt.publish(tDatos.c_str(), json.c_str()))
    Serial.printf("[MQTT] Enviado a %s. Node-RED consulta a Gemini...\n", tDatos.c_str());
  else
    Serial.println("[MQTT] No se pudo enviar (¿bróker desconectado?)");
}

void atenderSerie() {
  if (!leerLinea()) return;
  String v = linea; v.trim(); linea = "";
  Serial.println(v);
  if (paso < 3) {
    char* fin;
    v.replace(',', '.');
    float n = strtof(v.c_str(), &fin);
    if (!v.length() || *fin != '\0' || n < PREGUNTAS[paso].minimo || n > PREGUNTAS[paso].maximo) {
      Serial.printf("  Valor no válido. Debe ser un número entre %.0f y %.0f.\n",
                    PREGUNTAS[paso].minimo, PREGUNTAS[paso].maximo);
      preguntar();
      return;
    }
    valores[paso++] = n;
  } else {
    if (!v.length()) { preguntar(); return; }
    cultivo = v;
    enviarLectura();
    paso = 0;
    Serial.println("\n--- Nueva lectura (Enter tras cada valor) ---");
  }
  preguntar();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\nLab 13 - Nodo Agro-IoT (ESP32 + Node-RED + Gemini + Telegram)");

  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);
  ESP32PWM::allocateTimer(0);
  riego.setPeriodHertz(50);
  riego.attach(PIN_SERVO, 500, 2400);
  riego.write(SERVO_CERRADO);

  String base = String("agro/") + MQTT_ID + "/";
  tDatos = base + "datos";  tLed = base + "led";  tServo = base + "servo";
  tEstado = base + "estado"; tIa = base + "ia";   tStatus = base + "status";

  conectarWiFi();
#if MQTT_TLS
  net.setCACert(ROOT_CA);
#endif
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setKeepAlive(30);
  mqtt.setBufferSize(1024);  // la recomendación de la IA puede ser larga
  conectarMQTT();

  Serial.println("\n=== INGRESO MANUAL DE DATOS AGRONÓMICOS ===");
  preguntar();
}

void loop() {
  if (!mqtt.connected()) conectarMQTT();
  mqtt.loop();
  if (hayOrden) procesarOrden();
  if (hayIa) {
    hayIa = false;
    Serial.println("\n\n[GEMINI IA] " + textoIa);
    preguntar();
  }
  atenderSerie();
}
