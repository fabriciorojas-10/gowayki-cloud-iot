/*
 * GoWayki Cloud Hub — Firmware ESP32 DevKit V1 (sirve para la semana 10 y la semana 11)
 *
 * - Potenciómetro  GPIO 34 -> casa/potenciometro (0-100 %)
 * - Sensor MQ-2    GPIO 35 -> casa/humo (RAW 0-4095)
 * - LED 1          GPIO 23 <- casa/led  (ON/OFF), confirma en casa/led/estado
 * - LED 2          GPIO 22 <- casa/led2 (ON/OFF), confirma en casa/led2/estado
 * - LED 3          GPIO 21 <- casa/led3 (ON/OFF), confirma en casa/led3/estado
 * - LED 4          GPIO 19 <- casa/led4 (ON/OFF), confirma en casa/led4/estado
 * - LED 5          GPIO 18 <- casa/led5 (ON/OFF), confirma en casa/led5/estado
 * - Brillo (PWM)   LEDs 1 a 5 <- casa/ledN/brillo (0-100), confirma en casa/ledN/brillo/estado
 *                  (si conectas un relé en un pin, pon su pwm en false: un relé no admite PWM)
 * - Escena fiesta  casa/escena <- "fiesta" / "off"; el ESP32 hace una ola suave de brillo
 *                  entre los LEDs y confirma en casa/escena/estado. Cualquier orden de LED la detiene.
 * - Puente UART2   GPIO 17 (TX2) / GPIO 16 (RX2) a 9600 baudios:
 *     casa/mensaje -> Serial2,  líneas recibidas por Serial2 -> casa/uart
 * - Estado         casa/status (ONLINE / OFFLINE por Last Will)
 * - Versión        casa/version (fecha y hora de compilación)
 * - Wi-Fi          casa/wifi (nombre de la red), casa/wifi/rssi (señal en dBm, cada 5 s)
 *                  y casa/ip (IP del ESP32 en la red local)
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
const int PIN_RX2  = 16;
const int PIN_TX2  = 17;

const char* T_POT     = "casa/potenciometro";
const char* T_HUMO    = "casa/humo";
const char* T_STATUS  = "casa/status";
const char* T_ALUMNO  = "casa/alumno";
const char* T_MENSAJE = "casa/mensaje";
const char* T_UART    = "casa/uart";
const char* T_OTA     = "casa/ota";
const char* T_OTA_EST = "casa/ota/estado";
const char* T_VERSION = "casa/version";
const char* T_WIFI    = "casa/wifi";
const char* T_RSSI    = "casa/wifi/rssi";
const char* T_IP      = "casa/ip";
const char* T_ESCENA  = "casa/escena";
const char* T_ESCENA_EST = "casa/escena/estado";

// LEDs: pin, tópico de la orden, tópico donde el ESP32 confirma el estado real
// y si admite brillo regulable (PWM). Un relé debe ir con pwm = false (solo ON/OFF).
struct Led { int pin; const char* orden; const char* estado; bool pwm; };
Led leds[] = {
  { 23, "casa/led",  "casa/led/estado",  true  },
  { 22, "casa/led2", "casa/led2/estado", true  },
  { 21, "casa/led3", "casa/led3/estado", true  },
  { 19, "casa/led4", "casa/led4/estado", true  },
  { 18, "casa/led5", "casa/led5/estado", true  },
};
const int NUM_LEDS = sizeof(leds) / sizeof(leds[0]);
bool ledOn[NUM_LEDS];         // estado ON/OFF de cada LED
int ledBrillo[NUM_LEDS];      // brillo 0-100 % (solo LEDs con pwm)
String topicBrillo[NUM_LEDS]; // casa/ledN/brillo
String topicBrilloEst[NUM_LEDS]; // casa/ledN/brillo/estado

WiFiClientSecure net;
PubSubClient mqtt(net);

String alumno = ALUMNO;
String lineaUart;
String otaPendiente;  // URL recibida por MQTT; se procesa en loop(), no dentro del callback
int ultimoPct = -1;
unsigned long tPot = 0, tHumo = 0, tPotForzado = 0, tRssi = 0;
bool fiesta = false;                    // escena fiesta en curso
unsigned long inicioFiesta = 0, tFiesta = 0;

int leerAdc(int pin) {
  long suma = 0;
  for (int i = 0; i < 8; i++) suma += analogRead(pin);
  return suma / 8;
}

// Escribe la salida física: ON/OFF digital, o PWM (0-255) con el brillo elegido
void escribirSalida(int i) {
  if (leds[i].pwm) {
    int duty = ledOn[i] ? map(ledBrillo[i], 0, 100, 0, 255) : 0;
    analogWrite(leds[i].pin, SALIDA_ACTIVA_EN_BAJO ? 255 - duty : duty);
  } else {
    digitalWrite(leds[i].pin, (ledOn[i] != SALIDA_ACTIVA_EN_BAJO) ? HIGH : LOW);
  }
}

// i = 0..NUM_LEDS-1 (LED 1 = índice 0)
void aplicarLed(int i, bool on) {
  ledOn[i] = on;
  escribirSalida(i);
  mqtt.publish(leds[i].estado, on ? "ON" : "OFF", true);
  Serial.printf("[LED %d] GPIO %d -> %s\n", i + 1, leds[i].pin, on ? "ON" : "OFF");
}

void aplicarBrillo(int i, int pct) {
  ledBrillo[i] = constrain(pct, 0, 100);
  escribirSalida(i);
  mqtt.publish(topicBrilloEst[i].c_str(), String(ledBrillo[i]).c_str(), true);
  Serial.printf("[LED %d] brillo %d %%\n", i + 1, ledBrillo[i]);
}

int indiceLed(const char* topic) {
  for (int i = 0; i < NUM_LEDS; i++) if (strcmp(topic, leds[i].orden) == 0) return i;
  return -1;
}

// Escena fiesta: la anima el propio ESP32 (sin mandar mensajes por MQTT en cada paso)
void iniciarFiesta() {
  fiesta = true;
  inicioFiesta = millis();
  mqtt.publish(T_ESCENA_EST, "fiesta", true);
  Serial.println("[ESCENA] fiesta");
}

void pararFiesta() {
  if (!fiesta) return;
  fiesta = false;
  for (int i = 0; i < NUM_LEDS; i++) escribirSalida(i);  // vuelve al estado y brillo de cada LED
  mqtt.publish(T_ESCENA_EST, "off", true);
  Serial.println("[ESCENA] off");
}

// Ola suave: cada LED respira (seno) con un desfase, como una luz que recorre la fila
void animarFiesta(unsigned long ahora) {
  const float PERIODO_MS = 2400.0;
  float t = (ahora - inicioFiesta) / PERIODO_MS * TWO_PI;
  for (int i = 0; i < NUM_LEDS; i++) {
    float nivel = (sin(t - i * TWO_PI / NUM_LEDS) + 1.0) / 2.0;
    nivel = nivel * nivel;  // curva más suave a baja intensidad
    if (leds[i].pwm) {
      int duty = (int)(nivel * 255);
      analogWrite(leds[i].pin, SALIDA_ACTIVA_EN_BAJO ? 255 - duty : duty);
    } else {
      digitalWrite(leds[i].pin, ((nivel > 0.5) != SALIDA_ACTIVA_EN_BAJO) ? HIGH : LOW);
    }
  }
}

int indiceBrillo(const char* topic) {
  for (int i = 0; i < NUM_LEDS; i++) if (leds[i].pwm && topicBrillo[i] == topic) return i;
  return -1;
}

void callback(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];
  msg.trim();

  int i = indiceLed(topic);
  int b = indiceBrillo(topic);
  if (i >= 0 || b >= 0) pararFiesta();  // una orden manual de LED termina la fiesta
  if (i >= 0) {
    msg.toUpperCase();
    if (msg == "ON" || msg == "OFF") aplicarLed(i, msg == "ON");
  } else if (b >= 0) {
    char* fin;
    long pct = strtol(msg.c_str(), &fin, 10);
    if (msg.length() && *fin == '\0' && pct >= 0 && pct <= 100) aplicarBrillo(b, (int)pct);
  } else if (strcmp(topic, T_ESCENA) == 0) {
    msg.toLowerCase();
    if (msg == "fiesta") iniciarFiesta();
    else if (msg == "off") pararFiesta();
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
      mqtt.publish(T_WIFI, WiFi.SSID().c_str(), true);
      mqtt.publish(T_IP, WiFi.localIP().toString().c_str(), true);
      tRssi = 0;  // publica la señal enseguida
      for (int i = 0; i < NUM_LEDS; i++) {
        mqtt.subscribe(leds[i].orden, 1);
        if (leds[i].pwm) mqtt.subscribe(topicBrillo[i].c_str(), 1);
      }
      mqtt.subscribe(T_MENSAJE, 1);
      mqtt.subscribe(T_OTA, 1);
      mqtt.subscribe(T_ESCENA, 1);
      mqtt.publish(T_ESCENA_EST, fiesta ? "fiesta" : "off", true);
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
  for (int i = 0; i < NUM_LEDS; i++) {
    ledOn[i] = false;
    ledBrillo[i] = 100;
    topicBrillo[i] = String(leds[i].orden) + "/brillo";
    topicBrilloEst[i] = topicBrillo[i] + "/estado";
    pinMode(leds[i].pin, OUTPUT);
    escribirSalida(i);  // arrancan apagados
  }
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

  // Escena fiesta: un paso de la animación cada 20 ms
  if (fiesta && ahora - tFiesta >= 20) {
    tFiesta = ahora;
    animarFiesta(ahora);
  }

  // Señal Wi-Fi (RSSI en dBm): cada 5 s
  if (ahora - tRssi >= 5000) {
    tRssi = ahora;
    mqtt.publish(T_RSSI, String(WiFi.RSSI()).c_str());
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
