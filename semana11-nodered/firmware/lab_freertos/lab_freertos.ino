// Firmware dedicado al laboratorio. PubSubClient solo pertenece a tareaMqtt.
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <time.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/queue.h>
#include "secrets.h"
#include "root_ca.h"

WiFiClientSecure tls;
PubSubClient mqtt(tls);
QueueHandle_t muestras;
const int pines[] = {23, 22};
const char* ordenes[] = {"casa/led", "casa/led2"};
const char* estados[] = {"casa/led/estado", "casa/led2/estado"};
bool encendido[] = {false, false};

void recibir(char* topic, byte* payload, unsigned int length) {
  bool on = length == 2 && memcmp(payload, "ON", 2) == 0;
  bool off = length == 3 && memcmp(payload, "OFF", 3) == 0;
  if (!on && !off) return;
  for (int i=0; i<2; i++) if (strcmp(topic, ordenes[i]) == 0) {
    encendido[i] = on;
    digitalWrite(pines[i], on ? HIGH : LOW);
    mqtt.publish(estados[i], on ? "ON" : "OFF", true);
  }
}

void tareaAdc(void*) {
  TickType_t anterior = xTaskGetTickCount();
  for (;;) {
    int porcentaje = analogRead(34) * 100 / 4095;
    xQueueOverwrite(muestras, &porcentaje);
    vTaskDelayUntil(&anterior, pdMS_TO_TICKS(500));
  }
}

void tareaMqtt(void*) {
  uint32_t intento = 0;
  bool primerIntento = true;
  for (;;) {
    if (WiFi.status() != WL_CONNECTED || time(nullptr) < 1700000000) {
      vTaskDelay(pdMS_TO_TICKS(250));
      continue;
    }
    if (!mqtt.connected()) {
      uint32_t ahora = millis();
      if (primerIntento || ahora - intento >= 3000) {
        primerIntento = false;
        intento = ahora;
        String id = "lab-freertos-" + WiFi.macAddress();
        if (mqtt.connect(id.c_str(), MQTT_USER, MQTT_PASS, "casa/status", 1, true, "OFFLINE")) {
          mqtt.publish("casa/status", "ONLINE", true);
          for (int i=0; i<2; i++) {
            mqtt.subscribe(ordenes[i], 1);
            mqtt.publish(estados[i], encendido[i] ? "ON" : "OFF", true);
          }
        } else Serial.printf("MQTT fallo: %d\n", mqtt.state());
      }
    } else {
      mqtt.loop();
      int porcentaje;
      if (xQueueReceive(muestras, &porcentaje, 0) == pdTRUE) {
        char valor[8]; snprintf(valor, sizeof(valor), "%d", porcentaje);
        mqtt.publish("casa/potenciometro", valor, true);
      }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void setup() {
  Serial.begin(115200);
  for (int pin : pines) { pinMode(pin, OUTPUT); digitalWrite(pin, LOW); }
  analogReadResolution(12);
  muestras = xQueueCreate(1, sizeof(int));
  configASSERT(muestras);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  tls.setCACert(ROOT_CA);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(recibir);
  mqtt.setSocketTimeout(5);
  BaseType_t adc = xTaskCreate(tareaAdc, "adc", 2048, nullptr, 1, nullptr);
  BaseType_t red = xTaskCreate(tareaMqtt, "mqtt", 12288, nullptr, 1, nullptr);
  configASSERT(adc == pdPASS && red == pdPASS);
}
void loop() { vTaskDelay(pdMS_TO_TICKS(1000)); }
