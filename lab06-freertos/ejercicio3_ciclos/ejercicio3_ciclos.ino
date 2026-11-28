/*
 * Laboratorio 6 — Ejercicio 3: Lavadora con tipos de lavado (CICLO I y CICLO II)
 *
 *   LED verde  GPIO 25  -> LAVADO
 *   LED azul   GPIO 26  -> ENJUAGUE
 *   LED rojo   GPIO 27  -> CENTRIFUGADO
 *   Botón CICLO I     GPIO 32  -> elige y arranca el CICLO I  (solo si la lavadora está APAGADA)
 *   Botón CICLO II    GPIO 14  -> elige y arranca el CICLO II (solo si la lavadora está APAGADA)
 *   Botón emergencia  GPIO 33  -> INTERRUPCIÓN externa: pausa mientras está presionado
 *
 *   CICLO I : Apagado -> Lavado 5 s  -> Enjuague 3 s -> Centrifugado 4 s -> Apagado
 *   CICLO II: Apagado -> Lavado 10 s -> Enjuague 4 s -> Centrifugado 8 s -> Apagado
 *
 * Selección del ciclo: un botón por ciclo, como los programas de una lavadora o un microondas. Con una sola
 * pulsación se elige y arranca el ciclo, y mientras hay un ciclo en curso los botones se ignoran, así el
 * ciclo no puede cambiar a mitad de un lavado.
 * Pausa: mientras el botón de emergencia está presionado se prenden los 3 LEDs y el tiempo de la fase se
 * congela. Al soltarlo, la lavadora vuelve a la misma fase con el tiempo que le faltaba.
 *
 * Tareas de FreeRTOS:
 *   - tareaEmergencia (prioridad 3): la despierta la ISR del botón de emergencia (notificación).
 *   - tareaCiclo      (prioridad 2): recorre las fases del ciclo y cuenta el tiempo de cada una.
 *   - tareaBoton      (prioridad 1): lee los botones CICLO I / CICLO II y manda el ciclo elegido por una cola.
 */
#include <Arduino.h>

const int PIN_VERDE    = 25;
const int PIN_AZUL     = 26;
const int PIN_ROJO     = 27;
const int PIN_CICLO1   = 32;
const int PIN_CICLO2   = 14;
const int PIN_EMERG    = 33;

enum Fase { APAGADO, LAVADO, ENJUAGUE, CENTRIFUGADO };
const char* NOMBRE[] = { "APAGADO", "LAVADO (verde)", "ENJUAGUE (azul)", "CENTRIFUGADO (rojo)" };

struct Ciclo { const char* nombre; uint16_t duracion[4]; };   // segundos por fase (APAGADO no se usa)
const Ciclo CICLOS[] = {
  { "CICLO I",  { 0, 5, 3, 4 } },
  { "CICLO II", { 0, 10, 4, 8 } },
};

QueueHandle_t colaInicio;          // tareaBoton -> tareaCiclo: índice del ciclo elegido
SemaphoreHandle_t mutexSalidas;
TaskHandle_t hEmergencia = NULL;

volatile Fase fase = APAGADO;
volatile bool pausa = false;

void escribirLeds(Fase f) {
  digitalWrite(PIN_VERDE, f == LAVADO);
  digitalWrite(PIN_AZUL,  f == ENJUAGUE);
  digitalWrite(PIN_ROJO,  f == CENTRIFUGADO);
}

void mostrarFase(Fase f, const char* extra = "") {
  xSemaphoreTake(mutexSalidas, portMAX_DELAY);
  if (!pausa) escribirLeds(f);
  Serial.printf("[%6lu ms] %s%s\n", millis(), NOMBRE[f], extra);
  xSemaphoreGive(mutexSalidas);
}

void IRAM_ATTR isrEmergencia() {
  BaseType_t despertar = pdFALSE;
  vTaskNotifyGiveFromISR(hEmergencia, &despertar);
  portYIELD_FROM_ISR(despertar);
}

void tareaEmergencia(void*) {
  for (;;) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    vTaskDelay(pdMS_TO_TICKS(20));                  // antirrebote
    bool presionado = digitalRead(PIN_EMERG) == LOW;
    if (presionado == pausa) continue;
    xSemaphoreTake(mutexSalidas, portMAX_DELAY);
    pausa = presionado;
    if (pausa) {
      digitalWrite(PIN_VERDE, HIGH); digitalWrite(PIN_AZUL, HIGH); digitalWrite(PIN_ROJO, HIGH);
      Serial.printf("[%6lu ms] !!! PAUSA DE EMERGENCIA en %s: todos los LEDs encendidos, tiempo detenido\n",
                    millis(), NOMBRE[fase]);
    } else {
      escribirLeds(fase);
      Serial.printf("[%6lu ms] Emergencia liberada: continúa %s\n", millis(), NOMBRE[fase]);
    }
    xSemaphoreGive(mutexSalidas);
  }
}

// Lee los dos botones de ciclo por polling con antirrebote
void tareaBoton(void*) {
  const int pines[2] = { PIN_CICLO1, PIN_CICLO2 };
  int estable[2] = { HIGH, HIGH }, anterior[2] = { HIGH, HIGH };
  TickType_t cambio[2] = { 0, 0 };
  for (;;) {
    for (uint8_t i = 0; i < 2; i++) {
      int lectura = digitalRead(pines[i]);
      if (lectura != anterior[i]) { anterior[i] = lectura; cambio[i] = xTaskGetTickCount(); }
      if (lectura != estable[i] && xTaskGetTickCount() - cambio[i] >= pdMS_TO_TICKS(30)) {
        estable[i] = lectura;
        if (estable[i] == LOW) {
          if (fase == APAGADO && !pausa) xQueueSend(colaInicio, &i, 0);
          else Serial.printf("          (%s ignorado: hay un ciclo en curso o está en pausa)\n", CICLOS[i].nombre);
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}

void tareaCiclo(void*) {
  uint8_t c;
  mostrarFase(APAGADO, " - pulsa CICLO I o CICLO II");
  for (;;) {
    xQueueReceive(colaInicio, &c, portMAX_DELAY);
    const Ciclo& ciclo = CICLOS[c];
    Serial.printf("\n=== %s: Lavado %us -> Enjuague %us -> Centrifugado %us ===\n", ciclo.nombre,
                  ciclo.duracion[LAVADO], ciclo.duracion[ENJUAGUE], ciclo.duracion[CENTRIFUGADO]);
    for (int f = LAVADO; f <= CENTRIFUGADO; f++) {
      fase = (Fase)f;
      char extra[32];
      snprintf(extra, sizeof(extra), " - %u s", ciclo.duracion[f]);
      mostrarFase(fase, extra);
      uint32_t restante = ciclo.duracion[f] * 1000UL;
      while (restante > 0) {                        // cuenta en pasos de 100 ms; en pausa no descuenta
        vTaskDelay(pdMS_TO_TICKS(100));
        if (!pausa) restante -= 100;
      }
    }
    fase = APAGADO;
    char fin[48];
    snprintf(fin, sizeof(fin), " - %s terminado", ciclo.nombre);
    mostrarFase(APAGADO, fin);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_VERDE, OUTPUT);
  pinMode(PIN_AZUL, OUTPUT);
  pinMode(PIN_ROJO, OUTPUT);
  pinMode(PIN_CICLO1, INPUT_PULLUP);
  pinMode(PIN_CICLO2, INPUT_PULLUP);
  pinMode(PIN_EMERG, INPUT_PULLUP);
  Serial.println("\nLab 6 - Ejercicio 3: Lavadora con CICLO I / CICLO II, pausa de emergencia y FreeRTOS");

  colaInicio = xQueueCreate(2, sizeof(uint8_t));
  mutexSalidas = xSemaphoreCreateMutex();
  xTaskCreatePinnedToCore(tareaEmergencia, "Emergencia", 2048, NULL, 3, &hEmergencia, 1);
  xTaskCreatePinnedToCore(tareaCiclo,      "Ciclo",      3072, NULL, 2, NULL, 1);
  xTaskCreatePinnedToCore(tareaBoton,      "Boton",      2048, NULL, 1, NULL, 1);
  attachInterrupt(digitalPinToInterrupt(PIN_EMERG), isrEmergencia, CHANGE);
}

void loop() {
  vTaskDelete(NULL);
}
