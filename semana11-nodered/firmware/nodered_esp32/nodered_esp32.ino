/*
 * GoWayki Cloud Hub — Firmware ESP32 DevKit V1 (sirve para la semana 10 y la semana 11)
 *
 * - Potenciómetro  GPIO 34 -> casa/potenciometro (0-100 %)
 * - Sensor MQ-2    GPIO 35 -> casa/humo (RAW 0-4095)
 * - LED 1 / Relé   GPIO 23 <- casa/led  (ON/OFF), confirma en casa/led/estado
 * - LED 2          GPIO 22 <- casa/led2 (ON/OFF), confirma en casa/led2/estado  (semana 11)
 * - Puente UART2   GPIO 17 (TX2) / GPIO 16 (RX2) a 9600 baudios:
 *     casa/mensaje -> Serial2,  líneas recibidas por Serial2 -> casa/uart
 * - Estado         casa/status (ONLINE / OFFLINE por Last Will)
 * - Versión        casa/version (fecha y hora de compilación)
 * - OTA            casa/ota <- URL HTTPS del .bin; avisa en casa/ota/estado y se reinicia
 *                  (lo usa el botón ARDUINO-IDE del panel para cargar firmware por Wi-Fi)
 *
 * Conexión MQTTS (TLS) al puerto 8883, verificando el certificado del bróker.
 * Librería necesaria: PubSubClient (Nick O'Leary) desde el Gestor de Librerías.
 * secrets.h ya trae el Wi-Fi y el usuario MQTT del grupo.
 */
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <HTTPUpdate.h>
#include "secrets.h"
#include "root_ca.h"

#define FW_VERSION __DATE__ " " __TIME__

// La mayoría de módulos relé se activan con LOW; un LED directo, con HIGH.
#define SALIDA_ACTIVA_EN_BAJO false

const int PIN_POT  = 34;
const int PIN_MQ2  = 35;
const int PIN_LED  = 23;
const int PIN_LED2 = 22;
const int PIN_RX2  = 16;
const int PIN_TX2  = 17;

const char* T_POT     = "casa/potenciometro";
const char* T_HUMO    = "casa/humo";
const char* T_LED     = "casa/led";
const char* T_LED_EST = "casa/led/estado";
const char* T_LED2     = "casa/led2";
const char* T_LED2_EST = "casa/led2/estado";
const char* T_STATUS  = "casa/status";
const char* T_ALUMNO  = "casa/alumno";
const char* T_MENSAJE = "casa/mensaje";
const char* T_UART    = "casa/uart";
const char* T_OTA     = "casa/ota";
const char* T_OTA_EST = "casa/ota/estado";
const char* T_VERSION = "casa/version";

WiFiClientSecure net;
PubSubClient mqtt(net);

String alumno = ALUMNO;
String lineaUart;
String otaPendiente;  // URL recibida por MQTT; se procesa en loop(), no dentro del callback
int ultimoPct = -1;
unsigned long tPot = 0, tHumo = 0, tPotForzado = 0;

int leerAdc(int pin) {
  long suma = 0;
  for (int i = 0; i < 8; i++) suma += analogRead(pin);
  return suma / 8;
}

// n = 1 (GPIO 23) o 2 (GPIO 22)
void aplicarLed(int n, bool on) {
  int pin = (n == 1) ? PIN_LED : PIN_LED2;
  digitalWrite(pin, (on != SALIDA_ACTIVA_EN_BAJO) ? HIGH : LOW);
  mqtt.publish(n == 1 ? T_LED_EST : T_LED2_EST, on ? "ON" : "OFF", true);
  Serial.printf("[LED %d] GPIO %d -> %s\n", n, pin, on ? "ON" : "OFF");
}

void callback(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();

  if (strcmp(topic, T_LED) == 0 || strcmp(topic, T_LED2) == 0) {
    msg.toUpperCase();
    int n = (strcmp(topic, T_LED) == 0) ? 1 : 2;
    if (msg == "ON" || msg == "OFF") aplicarLed(n, msg == "ON");
  } else if (strcmp(topic, T_OTA) == 0) {
    if (msg.startsWith("https://")) otaPendiente = msg;
  } else if (strcmp(topic, T_MENSAJE) == 0) {
    Serial.printf("[MQTT] casa/mensaje: %s\n", msg.c_str());
    Serial2.println(msg);  // reenvío a la segunda placa por UART2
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
      mqtt.publish(T_ALUMNO, alumno.c_str(), true);
      mqtt.publish(T_VERSION, FW_VERSION, true);
      mqtt.subscribe(T_LED, 1);
      mqtt.subscribe(T_LED2, 1);
      mqtt.subscribe(T_MENSAJE, 1);
      mqtt.subscribe(T_OTA, 1);
      ultimoPct = -1;  // fuerza a publicar la lectura actual
    } else {
      // rc 5 = usuario/clave incorrectos; rc -2 = sin conexión TCP/TLS
      Serial.printf("fallo rc=%d, reintento en 3 s\n", mqtt.state());
      delay(3000);
    }
  }
}

// Descarga el firmware nuevo por HTTPS y, si sale bien, reinicia con él
void actualizarOta(const String& url) {
  Serial.printf("[OTA] Descargando %s\n", url.c_str());
  mqtt.publish(T_OTA_EST, "Descargando firmware por HTTPS...");
  mqtt.loop();

  WiFiClientSecure otaNet;
  otaNet.setCACert(ROOT_CA);
  httpUpdate.rebootOnUpdate(false);
  httpUpdate.onProgress([](int actual, int total) {
    static int ultimo = -10;
    int pct = total > 0 ? (actual * 100) / total : 0;
    if (pct >= ultimo + 10 || pct == 100) { ultimo = pct; Serial.printf("[OTA] %d %%\n", pct); }
  });

  t_httpUpdate_return r = httpUpdate.update(otaNet, url);
  if (!mqtt.connected()) conectarMQTT();
  if (r == HTTP_UPDATE_OK) {
    mqtt.publish(T_OTA_EST, "OK: firmware actualizado, reiniciando...");
    mqtt.loop();
    Serial.println("[OTA] OK, reiniciando");
    delay(1000);
    ESP.restart();
  } else {
    String error = "ERROR: " + httpUpdate.getLastErrorString();
    mqtt.publish(T_OTA_EST, error.c_str());
    Serial.printf("[OTA] %s\n", error.c_str());
  }
}

// Permite escribir el nombre del alumno en el Monitor Serie al arrancar
void pedirAlumno() {
  Serial.printf("\nEscribe tu nombre y pulsa Enter (10 s) [%s]: ", alumno.c_str());
  unsigned long t0 = millis();
  String linea;
  while (millis() - t0 < 10000) {
    if (Serial.available()) {
      char c = Serial.read();
      if (c == '\n' || c == '\r') { if (linea.length()) break; }
      else linea += c;
    }
  }
  linea.trim();
  if (linea.length()) alumno = linea;
  Serial.printf("\n[ALUMNO] %s\n", alumno.c_str());
}

void setup() {
  Serial.begin(115200);
  Serial.printf("\nGoWayki ESP32 - firmware %s\n", FW_VERSION);
  Serial2.begin(9600, SERIAL_8N1, PIN_RX2, PIN_TX2);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_LED2, OUTPUT);
  digitalWrite(PIN_LED, SALIDA_ACTIVA_EN_BAJO ? HIGH : LOW);   // arrancan apagados
  digitalWrite(PIN_LED2, SALIDA_ACTIVA_EN_BAJO ? HIGH : LOW);
  analogReadResolution(12);

  pedirAlumno();
  conectarWiFi();

  net.setCACert(ROOT_CA);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setBufferSize(1024);
  mqtt.setKeepAlive(30);
}

void loop() {
  if (!mqtt.connected()) conectarMQTT();
  mqtt.loop();

  if (otaPendiente.length()) {
    String url = otaPendiente;
    otaPendiente = "";
    actualizarOta(url);
  }

  unsigned long ahora = millis();

  // Potenciómetro: publica al cambiar (cada 150 ms) y como mínimo cada 5 s
  if (ahora - tPot >= 150) {
    tPot = ahora;
    int pct = map(leerAdc(PIN_POT), 0, 4095, 0, 100);
    if (pct != ultimoPct || ahora - tPotForzado >= 5000) {
      ultimoPct = pct;
      tPotForzado = ahora;
      mqtt.publish(T_POT, String(pct).c_str(), true);
      Serial.printf("[POT] %d %%\n", pct);
    }
  }

  // MQ-2: cada segundo
  if (ahora - tHumo >= 1000) {
    tHumo = ahora;
    mqtt.publish(T_HUMO, String(leerAdc(PIN_MQ2)).c_str());
  }

  // UART2 -> MQTT (líneas que envía la segunda placa)
  while (Serial2.available()) {
    char c = Serial2.read();
    if (c == '\n') {
      lineaUart.trim();
      if (lineaUart.length()) mqtt.publish(T_UART, lineaUart.c_str());
      lineaUart = "";
    } else if (lineaUart.length() < 200) {
      lineaUart += c;
    }
  }
}
