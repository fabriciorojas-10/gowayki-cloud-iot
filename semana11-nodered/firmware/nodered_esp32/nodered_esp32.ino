/*
 * Semana 11 — Node-RED + HTTP Request: firmware ESP32 DevKit V1
 *
 * - Potenciómetro  GPIO 34 -> casa/potenciometro (0-100 %, cada 500 ms)
 * - LED 1          GPIO 23 <- casa/led  (ON/OFF), confirma en casa/led/estado
 * - LED 2          GPIO 22 <- casa/led2 (ON/OFF), confirma en casa/led2/estado
 * - Estado         casa/status (ONLINE / OFFLINE por Last Will)
 *
 * Conexión MQTTS (TLS, puerto 8883) al bróker del servidor, verificando su certificado.
 * Librería necesaria: PubSubClient (Nick O'Leary).
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include "secrets.h"
#include "root_ca.h"

// Un LED directo se enciende con HIGH; la mayoría de módulos relé, con LOW.
#define SALIDA_ACTIVA_EN_BAJO false

const int PIN_POT = 34;

struct Led {
  int pin;
  const char* topicOrden;
  const char* topicEstado;
};
Led leds[] = {
  { 23, "casa/led",  "casa/led/estado"  },
  { 22, "casa/led2", "casa/led2/estado" },
};
const int NUM_LEDS = sizeof(leds) / sizeof(leds[0]);

const char* T_POT    = "casa/potenciometro";
const char* T_STATUS = "casa/status";
const char* T_ALUMNO = "casa/alumno";

WiFiClientSecure net;
PubSubClient mqtt(net);
unsigned long tPot = 0;

void aplicarLed(int i, bool on) {
  digitalWrite(leds[i].pin, (on != SALIDA_ACTIVA_EN_BAJO) ? HIGH : LOW);
  mqtt.publish(leds[i].topicEstado, on ? "ON" : "OFF", true);
  Serial.printf("[LED %d] GPIO %d -> %s\n", i + 1, leds[i].pin, on ? "ON" : "OFF");
}

void callback(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();
  msg.toUpperCase();
  if (msg != "ON" && msg != "OFF") return;

  for (int i = 0; i < NUM_LEDS; i++) {
    if (strcmp(topic, leds[i].topicOrden) == 0) aplicarLed(i, msg == "ON");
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
    String id = "esp32-" + String((uint32_t)ESP.getEfuseMac(), HEX);
    Serial.printf("[MQTT] Conectando a %s:%d como %s... ", MQTT_HOST, MQTT_PORT, MQTT_USER);
    if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS, T_STATUS, 1, true, "OFFLINE")) {
      Serial.println("OK (TLS)");
      mqtt.publish(T_STATUS, "ONLINE", true);
      mqtt.publish(T_ALUMNO, ALUMNO, true);
      for (int i = 0; i < NUM_LEDS; i++) mqtt.subscribe(leds[i].topicOrden, 1);
    } else {
      // rc 5 = usuario/clave incorrectos; rc -2 = sin conexión TCP/TLS
      Serial.printf("fallo rc=%d, reintento en 3 s\n", mqtt.state());
      delay(3000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < NUM_LEDS; i++) {
    pinMode(leds[i].pin, OUTPUT);
    digitalWrite(leds[i].pin, SALIDA_ACTIVA_EN_BAJO ? HIGH : LOW);  // arrancan apagados
  }
  analogReadResolution(12);

  conectarWiFi();
  net.setCACert(ROOT_CA);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setKeepAlive(30);
}

void loop() {
  if (!mqtt.connected()) conectarMQTT();
  mqtt.loop();

  // Telemetría continua del potenciómetro (Reto 2)
  if (millis() - tPot >= 500) {
    tPot = millis();
    long suma = 0;
    for (int i = 0; i < 8; i++) suma += analogRead(PIN_POT);
    int pct = map(suma / 8, 0, 4095, 0, 100);
    mqtt.publish(T_POT, String(pct).c_str(), true);
    Serial.printf("[POT] %d %%\n", pct);
  }
}
