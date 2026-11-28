# Laboratorio 6: Manejo de interrupciones y concurrencia con FreeRTOS (ESP32)

Una lavadora con 3 LEDs (verde = lavado, azul = enjuague, rojo = centrifugado), simulada en Wokwi.

| Carpeta | Qué hace |
|---|---|
| `ejercicio1_lavadora/` | Máquina de 3 estados con dos tareas de FreeRTOS y una cola. El botón CICLO se lee por polling, sin interrupciones |
| `ejercicio2_emergencia/` | Añade el botón EMERGENCIA con interrupción externa (ISR → notificación → tarea de prioridad 3). Mientras está presionado se prenden todos los LEDs; al soltarlo, vuelve al estado anterior |
| `ejercicio3_ciclos/` | CICLO I (5/3/4 s) y CICLO II (10/4/8 s) con un botón para cada uno. La pausa congela el tiempo de la fase |
| `diagramas/` | Diagramas de estados en Graphviz (`.dot` y `.png`) |
| `video/` | Video del Ejercicio 3 en Wokwi |
| `informe/` | Informe (`.docx` y `.pdf`), capturas y el script que lo genera |

Cada carpeta de ejercicio tiene el `.ino` (se abre en el Arduino IDE) y su `diagram.json` para Wokwi. No necesita librerías: FreeRTOS viene incluido en el core del ESP32.

**Conexiones:**

- LEDs en GPIO 25, 26 y 27, cada uno con una resistencia de 220 Ω a GND.
- Botones a GND con `INPUT_PULLUP`: CICLO / CICLO I en GPIO 32, CICLO II en GPIO 14 y EMERGENCIA en GPIO 33.

**Regenerar los diagramas:**

```bash
cd lab06-freertos/diagramas && for f in estados-ej*.dot; do dot -Tpng -Gdpi=170 "$f" -o "${f%.dot}.png"; done
```

**Regenerar el informe:** el enlace del video se lee de `informe/enlace-video.txt`.

```bash
python3 lab06-freertos/informe/generar-informe.py
```
