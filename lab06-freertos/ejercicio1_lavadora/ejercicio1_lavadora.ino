/*
 * Laboratorio 6 — Ejercicio 1: Lavadora básica con botón de ciclo (sin interrupciones)
 *
 *   LED verde  GPIO 25  -> LAVADO
 *   LED azul   GPIO 26  -> ENJUAGUE
 *   LED rojo   GPIO 27  -> CENTRIFUGADO
 *   Botón      GPIO 32  -> cambia de estado (a GND, con pull-up interno)
 *
 * Máquina de 3 estados con dos tareas de FreeRTOS:
 *   - tareaBoton     (prioridad 1): lee el botón cada 10 ms (polling, sin interrupciones), filtra el
 *                                   rebote y, por cada pulsación, manda un evento a una cola.
 *   - tareaLavadora  (prioridad 2): espera eventos en la cola y avanza el estado:
 *                                   LAVADO -> ENJUAGUE -> CENTRIFUGADO -> LAVADO ...
 */
#include <Arduino.h>

const int PIN_VERDE = 25;
const int PIN_AZUL  = 26;
const int PIN_ROJO  = 27;
const int PIN_BOTON = 32;

enum Estado { LAVADO, ENJUAGUE, CENTRIFUGADO };
const char* NOMBRE[] = { "LAVADO (LED verde)", "ENJUAGUE (LED azul)", "CENTRIFUGADO (LED rojo)" };

QueueHandle_t colaEventos;     // la tarea del botón avisa a la lavadora por aquí
Estado estado = LAVADO;

void aplicarSalidas(Estado e) {
  digitalWrite(PIN_VERDE, e == LAVADO);
  digitalWrite(PIN_AZUL,  e == ENJUAGUE);
  digitalWrite(PIN_ROJO,  e == CENTRIFUGADO);
  Serial.printf("[%6lu ms] Estado: %s\n", millis(), NOMBRE[e]);
}

// Lee el botón por polling y filtra el rebote (debe verse estable 30 ms)
void tareaBoton(void*) {
  int estable = HIGH, anterior = HIGH;
  TickType_t cambio = xTaskGetTickCount();
  for (;;) {
    int lectura = digitalRead(PIN_BOTON);
    if (lectura != anterior) { anterior = lectura; cambio = xTaskGetTickCount(); }
    if (lectura != estable && xTaskGetTickCount() - cambio >= pdMS_TO_TICKS(30)) {
      estable = lectura;
      if (estable == LOW) {                     // flanco de bajada = pulsación
        uint8_t evento = 1;
        xQueueSend(colaEventos, &evento, 0);
      }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

// Máquina de estados: solo cambia cuando llega un evento del botón
void tareaLavadora(void*) {
  uint8_t evento;
  aplicarSalidas(estado);
  for (;;) {
    if (xQueueReceive(colaEventos, &evento, portMAX_DELAY) == pdTRUE) {
      estado = (Estado)((estado + 1) % 3);
      aplicarSalidas(estado);
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_VERDE, OUTPUT);
  pinMode(PIN_AZUL, OUTPUT);
  pinMode(PIN_ROJO, OUTPUT);
  pinMode(PIN_BOTON, INPUT_PULLUP);
  Serial.println("\nLab 6 - Ejercicio 1: Lavadora con FreeRTOS (sin interrupciones)");

  colaEventos = xQueueCreate(5, sizeof(uint8_t));
  xTaskCreatePinnedToCore(tareaBoton,    "Boton",    2048, NULL, 1, NULL, 1);
  xTaskCreatePinnedToCore(tareaLavadora, "Lavadora", 2048, NULL, 2, NULL, 1);
}

void loop() {
  vTaskDelete(NULL);   // todo el trabajo lo hacen las tareas
}
