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
 * - Perilla         casa/perilla <- "on" / "off": el potenciómetro fija el brillo de los LEDs
 *                  en tiempo real; confirma en casa/perilla/estado.
 * - Alarma de gas   casa/gas/auto <- "on:<umbral>" / "off" (se guarda en la memoria del ESP32).
 *                  Si el MQ-2 supera el umbral, el LED 1 (rojo, GPIO 23) parpadea solo, aunque
 *                  no haya Internet; avisa en casa/gas/alarma (ON/OFF). Lo atiende una tarea
 *                  propia de FreeRTOS, así sigue funcionando mientras se reconecta el Wi-Fi o MQTT.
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
#include <Preferences.h>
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
const char* T_PERILLA = "casa/perilla";
const char* T_PERILLA_EST = "casa/perilla/estado";
const char* T_GAS_AUTO = "casa/gas/auto";
const char* T_GAS_AUTO_EST = "casa/gas/auto/estado";
const char* T_GAS_ALARMA = "casa/gas/alarma";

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
bool perilla = false;                   // el potenciómetro controla el brillo
int perillaPct = -1;
unsigned long tReintentoMqtt = 0, tReintentoWifi = 0;

// Alarma de gas: la evalúa la tarea tareaGas (FreeRTOS), independiente de la red
const int LED_ALARMA = 0;               // LED 1, GPIO 23 (rojo)
const int GAS_HISTERESIS = 50;          // la alarma se apaga al bajar 50 por debajo del umbral
Preferences prefs;
volatile bool gasAuto = false;
volatile int gasUmbral = 300;
volatile bool gasAlarma = false;
volatile bool gasCambio = false;        // aviso pendiente de publicar por MQTT
volatile int humoActual = -1;

int leerAdc(int pin) {
  long suma = 0;
  for (int i = 0; i < 8; i++) suma += analogRead(pin);
  return suma / 8;
}

// Escribe la salida física: ON/OFF digital, o PWM (0-255) con el brillo elegido
void escribirSalida(int i) {
  if (gasAlarma && i == LED_ALARMA) return;  // durante la alarma lo maneja tareaGas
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
void pararPerilla();

void iniciarFiesta() {
  pararPerilla();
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
    if (gasAlarma && i == LED_ALARMA) continue;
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

// Perilla: el potenciómetro fija el brillo de todos los LEDs con PWM
void aplicarPerilla(int pct) {
  perillaPct = pct;
  for (int i = 0; i < NUM_LEDS; i++) {
    if (!leds[i].pwm) continue;
    ledBrillo[i] = pct;
    if (!fiesta) escribirSalida(i);
  }
}

void iniciarPerilla() {
  if (fiesta) pararFiesta();
  perilla = true;
  aplicarPerilla(map(leerAdc(PIN_POT), 0, 4095, 0, 100));
  mqtt.publish(T_PERILLA_EST, "on", true);
  Serial.println("[PERILLA] on");
}

void pararPerilla() {
  if (!perilla) return;
  perilla = false;
  mqtt.publish(T_PERILLA_EST, "off", true);
  // deja publicado el brillo final de cada LED
  for (int i = 0; i < NUM_LEDS; i++) {
    if (leds[i].pwm) mqtt.publish(topicBrilloEst[i].c_str(), String(ledBrillo[i]).c_str(), true);
  }
  Serial.println("[PERILLA] off");
}

void publicarGasAuto() {
  String estado = gasAuto ? "on:" + String(gasUmbral) : String("off");
  mqtt.publish(T_GAS_AUTO_EST, estado.c_str(), true);
}

// Escribe el LED de alarma directamente (encendido al máximo o apagado)
void salidaAlarma(bool on) {
  int pin = leds[LED_ALARMA].pin;
  if (leds[LED_ALARMA].pwm) analogWrite(pin, SALIDA_ACTIVA_EN_BAJO ? (on ? 0 : 255) : (on ? 255 : 0));
  else digitalWrite(pin, (on != SALIDA_ACTIVA_EN_BAJO) ? HIGH : LOW);
}

// Tarea FreeRTOS: lee el MQ-2 y hace parpadear el LED 1 si hay gas.
// No usa la red, así funciona aunque se caiga Internet o se esté reconectando MQTT.
void tareaGas(void*) {
  bool parpadeo = false;
  for (;;) {
    int h = leerAdc(PIN_MQ2);
    humoActual = h;
    bool antes = gasAlarma;
    if (gasAuto && !gasAlarma && h > gasUmbral) gasAlarma = true;
    else if (gasAlarma && (!gasAuto || h < gasUmbral - GAS_HISTERESIS)) gasAlarma = false;
    if (gasAlarma != antes) {
      gasCambio = true;
      if (!gasAlarma) escribirSalida(LED_ALARMA);  // vuelve al estado y brillo normal
    }
    if (gasAlarma) {
      parpadeo = !parpadeo;
      salidaAlarma(parpadeo);
    }
    vTaskDelay(pdMS_TO_TICKS(250));  // parpadeo a 2 Hz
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
    pararPerilla();  // un brillo elegido a mano reemplaza a la perilla
    char* fin;
    long pct = strtol(msg.c_str(), &fin, 10);
    if (msg.length() && *fin == '\0' && pct >= 0 && pct <= 100) aplicarBrillo(b, (int)pct);
  } else if (strcmp(topic, T_ESCENA) == 0) {
    msg.toLowerCase();
    if (msg == "fiesta") iniciarFiesta();
    else if (msg == "off") pararFiesta();
  } else if (strcmp(topic, T_PERILLA) == 0) {
    msg.toLowerCase();
    if (msg == "on") iniciarPerilla();
    else if (msg == "off") pararPerilla();
  } else if (strcmp(topic, T_GAS_AUTO) == 0) {
    msg.toLowerCase();
    if (msg == "off") {
      gasAuto = false;
    } else if (msg.startsWith("on")) {
      int u = msg.length() > 3 ? msg.substring(3).toInt() : gasUmbral;
      if (u >= 50 && u <= 4095) gasUmbral = u;
      gasAuto = true;
    }
    prefs.putBool("gasAuto", gasAuto);
    prefs.putInt("gasUmbral", gasUmbral);
    publicarGasAuto();
    Serial.printf("[GAS] automatización %s (umbral %d)\n", gasAuto ? "ON" : "OFF", gasUmbral);
  } else if (strcmp(topic, T_OTA) == 0) {
    if (msg.startsWith("https://")) otaPendiente = msg;
  } else if (strcmp(topic, T_MENSAJE) == 0) {
    Serial.printf("[MQTT] casa/mensaje: %s\n", msg.c_str());
    Serial2.println(msg);  // reenvío a la segunda placa por UART2
  }
}

// Espera el Wi-Fi como máximo "espera" ms; si no conecta, sigue y reintenta luego
void conectarWiFi(unsigned long espera) {
  Serial.printf("[WiFi] Conectando a %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < espera) { delay(500); Serial.print("."); }
  if (WiFi.status() == WL_CONNECTED) Serial.printf("\n[WiFi] OK, IP %s\n", WiFi.localIP().toString().c_str());
  else Serial.println("\n[WiFi] Sin conexión por ahora; se reintenta en segundo plano");
}

// Un intento de conexión MQTT (no bloquea el loop si no hay red)
bool intentarMQTT() {
  if (mqtt.connected()) return true;
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - tReintentoWifi > 20000) {  // por si el reintento automático se quedó trabado
      tReintentoWifi = millis();
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }
    return false;
  }
  {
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
      mqtt.subscribe(T_PERILLA, 1);
      mqtt.subscribe(T_GAS_AUTO, 1);
      mqtt.publish(T_ESCENA_EST, fiesta ? "fiesta" : "off", true);
      mqtt.publish(T_PERILLA_EST, perilla ? "on" : "off", true);
      publicarGasAuto();
      mqtt.publish(T_GAS_ALARMA, gasAlarma ? "ON" : "OFF", true);
      gasCambio = false;
      ultimoPct = -1;  // fuerza a publicar la lectura actual
      return true;
    }
    // rc 5 = usuario/clave incorrectos; rc -2 = sin conexión TCP/TLS
    Serial.printf("fallo rc=%d, reintento en 5 s\n", mqtt.state());
    return false;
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
  if (!mqtt.connected()) intentarMQTT();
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

  // Configuración de la alarma de gas guardada en la memoria del ESP32
  prefs.begin("gowayki", false);
  gasAuto = prefs.getBool("gasAuto", false);
  gasUmbral = prefs.getInt("gasUmbral", 300);
  xTaskCreatePinnedToCore(tareaGas, "gas", 4096, NULL, 2, NULL, 1);
  Serial.printf("[GAS] automatización %s (umbral %d)\n", gasAuto ? "ON" : "OFF", gasUmbral);

  pedirAlumno();
  conectarWiFi(15000);

  net.setCACert(ROOT_CA);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setBufferSize(1024);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(5);
}

void loop() {
  unsigned long ahora = millis();
  if (!mqtt.connected()) {
    if (tReintentoMqtt == 0 || ahora - tReintentoMqtt >= 5000) {
      tReintentoMqtt = ahora;
      intentarMQTT();
    }
  } else {
    mqtt.loop();
  }

  if (otaPendiente.length()) {
    String url = otaPendiente;
    otaPendiente = "";
    actualizarOta(url);
  }

  ahora = millis();

  // Aviso de la alarma de gas (la decide tareaGas; aquí solo se publica)
  if (gasCambio && mqtt.connected()) {
    gasCambio = false;
    mqtt.publish(T_GAS_ALARMA, gasAlarma ? "ON" : "OFF", true);
    Serial.printf("[GAS] alarma %s\n", gasAlarma ? "ON" : "OFF");
  }

  // Potenciómetro: publica al cambiar (cada 150 ms) y como mínimo cada 5 s
  if (ahora - tPot >= 150) {
    tPot = ahora;
    int pct = map(leerAdc(PIN_POT), 0, 4095, 0, 100);
    if (perilla && pct != perillaPct) aplicarPerilla(pct);
    if (pct != ultimoPct || ahora - tPotForzado >= 5000) {
      ultimoPct = pct;
      tPotForzado = ahora;
      mqtt.publish(T_POT, String(pct).c_str(), true);
      Serial.printf("[POT] %d %%\n", pct);
    }
  }

  // MQ-2: cada segundo (la lectura la hace tareaGas)
  if (ahora - tHumo >= 1000) {
    tHumo = ahora;
    if (humoActual >= 0) mqtt.publish(T_HUMO, String(humoActual).c_str());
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
