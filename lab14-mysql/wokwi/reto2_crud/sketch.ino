/*
 * Semana 14 — Reto 2: CRUD desde una botonera ESP32 hacia MySQL (vía MQTT + Node-RED)
 *
 *   Botón 1  GPIO 32 -> CREATE  inserta una incidencia nueva
 *   Botón 2  GPIO 33 -> READ    pide los últimos registros y los imprime en el Monitor Serie
 *   Botón 3  GPIO 25 -> UPDATE  avanza el estado del último registro (ABIERTA -> EN PROCESO -> RESUELTA)
 *   Botón 4  GPIO 26 -> DELETE  elimina el último registro
 *
 * Cada pulsador va entre el GPIO y GND (se usa la resistencia pull-up interna: no hace falta resistencia).
 *
 * Publica   planta/<MQTT_USER>/crud/cmd   {"op":"CREATE",...}
 * Escucha   planta/<MQTT_USER>/crud/resp  texto que arma Node-RED con el resultado de MySQL
 *
 * También se pueden escribir los comandos en el Monitor Serie: C, R, U, D (115200 baudios, "Nueva línea").
 * Librería: PubSubClient (Nick O'Leary).
 */
#include <WiFi.h>
#include <PubSubClient.h>
// ---- secrets.h del simulador Wokwi (en el ESP32 real va en secrets.h, con el bróker MQTTS del curso) ----
#define WIFI_SSID   "Wokwi-GUEST"
#define WIFI_PASS   ""
#define MQTT_HOST   "public.cloud.shiftr.io"   // bróker público de pruebas: usuario y clave "public"
#define MQTT_PORT   1883
#define MQTT_USER   "public"
#define MQTT_PASS   "public"
#define MQTT_ID     "sebastian"                // tópicos planta/sebastian/... (los mismos que en la VM)
// ----------------------------------------------------------------------------------------------------------

struct Boton { int pin; const char* op; bool estable; bool lectura; unsigned long cambio; };
Boton botones[] = {
  { 32, "CREATE", HIGH, HIGH, 0 },
  { 33, "READ",   HIGH, HIGH, 0 },
  { 25, "UPDATE", HIGH, HIGH, 0 },
  { 26, "DELETE", HIGH, HIGH, 0 },
};
const int NUM_BOTONES = sizeof(botones) / sizeof(botones[0]);
const unsigned long ANTIRREBOTE_MS = 40;

// Incidencias de ejemplo que se van alternando en cada CREATE
const char* INCIDENCIAS[] = {
  "Fuga de aceite", "Motor sobrecalentado", "Sensor desconectado",
  "Faja transportadora detenida", "Presión baja en línea", "Parada de emergencia",
};
const char* AREAS[] = { "Línea 1", "Línea 2", "Almacén", "Calderos" };

WiFiClient net;  // sin TLS en el simulador
PubSubClient mqtt(net);
String tCmd, tResp;
int contador = 0;

void callback(char* topic, byte* payload, unsigned int len) {
  Serial.println("\n========== Respuesta de MySQL ============");
  Serial.write(payload, len);
  Serial.println("\n==========================================");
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
    String id = "esp32-crud-" + String((uint32_t)ESP.getEfuseMac(), HEX);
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

void enviar(const char* op) {
  String json = String("{\"op\":\"") + op + "\",\"operador\":\"" + MQTT_ID + "\"";
  if (strcmp(op, "CREATE") == 0) {
    int n = sizeof(INCIDENCIAS) / sizeof(INCIDENCIAS[0]);
    int a = sizeof(AREAS) / sizeof(AREAS[0]);
    json += String(",\"incidencia\":\"") + INCIDENCIAS[contador % n] + "\"";
    json += String(",\"area\":\"") + AREAS[contador % a] + "\"";
    json += ",\"valor\":" + String(random(0, 101));
    contador++;
  } else if (strcmp(op, "READ") == 0) {
    json += ",\"limite\":5";
  } else if (strcmp(op, "UPDATE") == 0) {
    json += ",\"valor\":" + String(random(0, 101));  // el estado lo avanza Node-RED
  }
  json += "}";

  bool ok = mqtt.publish(tCmd.c_str(), json.c_str());
  Serial.printf("\n[%s] %s -> %s %s\n", op, tCmd.c_str(), json.c_str(), ok ? "" : "(NO SE PUDO ENVIAR)");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\nSemana 14 - Reto 2: CRUD ESP32 -> Node-RED -> MySQL");
  for (int i = 0; i < NUM_BOTONES; i++) pinMode(botones[i].pin, INPUT_PULLUP);
  randomSeed(esp_random());

  tCmd  = String("planta/") + MQTT_ID + "/crud/cmd";
  tResp = String("planta/") + MQTT_ID + "/crud/resp";

  conectarWiFi();
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(callback);
  mqtt.setBufferSize(2048);  // el READ trae varias filas
  mqtt.setKeepAlive(30);
  conectarMQTT();

  Serial.println("Botones: GPIO32=CREATE  GPIO33=READ  GPIO25=UPDATE  GPIO26=DELETE");
  Serial.println("O escribe C, R, U o D y pulsa Enter.");
}

void loop() {
  if (!mqtt.connected()) conectarMQTT();
  mqtt.loop();

  // Botones con antirrebote: se dispara al presionar (paso de HIGH a LOW)
  unsigned long ahora = millis();
  for (int i = 0; i < NUM_BOTONES; i++) {
    Boton& b = botones[i];
    bool l = digitalRead(b.pin);
    if (l != b.lectura) { b.lectura = l; b.cambio = ahora; }
    if (ahora - b.cambio >= ANTIRREBOTE_MS && l != b.estable) {
      b.estable = l;
      if (l == LOW) enviar(b.op);
    }
  }

  // Atajo por teclado desde el Monitor Serie
  while (Serial.available()) {
    char c = toupper(Serial.read());
    if (c == 'C') enviar("CREATE");
    else if (c == 'R') enviar("READ");
    else if (c == 'U') enviar("UPDATE");
    else if (c == 'D') enviar("DELETE");
  }
}
