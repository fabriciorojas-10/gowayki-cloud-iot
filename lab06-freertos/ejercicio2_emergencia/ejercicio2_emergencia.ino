/*
 * Laboratorio 6 — Ejercicio 2: Lavadora con botón de pausa / emergencia (prioridad)
 *
 *   LED verde  GPIO 25  -> LAVADO
 *   LED azul   GPIO 26  -> ENJUAGUE
 *   LED rojo   GPIO 27  -> CENTRIFUGADO
 *   Botón ciclo       GPIO 32  -> cambia de estado (polling, como en el Ejercicio 1)
 *   Botón emergencia  GPIO 33  -> INTERRUPCIÓN externa (CHANGE)
 *
 * Mientras el botón de emergencia está presionado la lavadora queda en PAUSA: se prenden los 3 LEDs y
 * el botón de ciclo no hace nada. Al soltarlo vuelve al estado en el que estaba.
 *
 * Tareas de FreeRTOS:
 *   - tareaEmergencia (prioridad 3, la más alta): la despierta la ISR con una notificación. Atiende la
 *                                                  pausa antes que cualquier otra tarea.
 *   - tareaLavadora   (prioridad 2): máquina de estados (eventos de la cola).
 *   - tareaBoton      (prioridad 1): polling del botón de ciclo.
 * Un mutex protege las salidas (LEDs) porque dos tareas las escriben.
 */
#include <Arduino.h>

const int PIN_VERDE = 25;
const int PIN_AZUL  = 26;
const int PIN_ROJO  = 27;
const int PIN_BOTON = 32;
const int PIN_EMERG = 33;

enum Estado { LAVADO, ENJUAGUE, CENTRIFUGADO };
const char* NOMBRE[] = { "LAVADO (LED verde)", "ENJUAGUE (LED azul)", "CENTRIFUGADO (LED rojo)" };

QueueHandle_t colaEventos;
SemaphoreHandle_t mutexSalidas;
TaskHandle_t hEmergencia = NULL;

volatile Estado estado = LAVADO;
volatile bool pausa = false;

void escribirLeds(bool v, bool a, bool r) {
  digitalWrite(PIN_VERDE, v);
  digitalWrite(PIN_AZUL, a);
  digitalWrite(PIN_ROJO, r);
}

void mostrarEstado() {
  xSemaphoreTake(mutexSalidas, portMAX_DELAY);
  escribirLeds(estado == LAVADO, estado == ENJUAGUE, estado == CENTRIFUGADO);
  Serial.printf("[%6lu ms] Estado: %s\n", millis(), NOMBRE[estado]);
  xSemaphoreGive(mutexSalidas);
}

// ISR: lo mínimo posible. Solo despierta a la tarea de emergencia.
void IRAM_ATTR isrEmergencia() {
  BaseType_t despertar = pdFALSE;
  vTaskNotifyGiveFromISR(hEmergencia, &despertar);
  portYIELD_FROM_ISR(despertar);
}

void tareaEmergencia(void*) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);      // espera a la interrupción
    vTaskDelay(pdMS_TO_TICKS(20));                // antirrebote
    bool presionado = digitalRead(PIN_EMERG) == LOW;
    if (presionado == pausa) continue;            // rebote: no cambió nada
    pausa = presionado;
    if (pausa) {
      xSemaphoreTake(mutexSalidas, portMAX_DELAY);
      escribirLeds(true, true, true);
      Serial.printf("[%6lu ms] !!! PAUSA DE EMERGENCIA: todos los LEDs encendidos (estado guardado: %s)\n",
                    millis(), NOMBRE[estado]);
      xSemaphoreGive(mutexSalidas);
    } else {
      Serial.printf("[%6lu ms] Emergencia liberada, se retoma el estado anterior\n", millis());
      mostrarEstado();
    }
  }
}

void tareaBoton(void*) {
  int estable = HIGH, anterior = HIGH;
  TickType_t cambio = xTaskGetTickCount();
  for (;;) {
    int lectura = digitalRead(PIN_BOTON);
    if (lectura != anterior) { anterior = lectura; cambio = xTaskGetTickCount(); }
    if (lectura != estable && xTaskGetTickCount() - cambio >= pdMS_TO_TICKS(30)) {
      estable = lectura;
      if (estable == LOW) { uint8_t ev = 1; xQueueSend(colaEventos, &ev, 0); }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void tareaLavadora(void*) {
  uint8_t ev;
  mostrarEstado();
  for (;;) {
    if (xQueueReceive(colaEventos, &ev, portMAX_DELAY) != pdTRUE) continue;
    if (pausa) {                                  // en pausa el botón de ciclo no hace nada
      Serial.println("          (botón de ciclo ignorado: lavadora en pausa)");
      continue;
    }
    estado = (Estado)((estado + 1) % 3);
    mostrarEstado();
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_VERDE, OUTPUT);
  pinMode(PIN_AZUL, OUTPUT);
  pinMode(PIN_ROJO, OUTPUT);
  pinMode(PIN_BOTON, INPUT_PULLUP);
  pinMode(PIN_EMERG, INPUT_PULLUP);
  Serial.println("\nLab 6 - Ejercicio 2: Lavadora con pausa de emergencia (interrupción + FreeRTOS)");

  colaEventos = xQueueCreate(5, sizeof(uint8_t));
  mutexSalidas = xSemaphoreCreateMutex();
  xTaskCreatePinnedToCore(tareaEmergencia, "Emergencia", 2048, NULL, 3, &hEmergencia, 1);
  xTaskCreatePinnedToCore(tareaLavadora,   "Lavadora",   2048, NULL, 2, NULL, 1);
  xTaskCreatePinnedToCore(tareaBoton,      "Boton",      2048, NULL, 1, NULL, 1);
  attachInterrupt(digitalPinToInterrupt(PIN_EMERG), isrEmergencia, CHANGE);
}

void loop() {
  vTaskDelete(NULL);
}
