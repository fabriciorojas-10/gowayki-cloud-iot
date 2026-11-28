#!/usr/bin/env python3
"""Llena la plantilla del Laboratorio 6 (plantilla-lab06.docx): circuito, código y diagrama de estados de cada
ejercicio, enlace del video, investigación del puente H, observaciones y conclusiones.

Uso:  python3 lab06-freertos/informe/generar-informe.py   ->  lab06-freertos/informe/LAB06_FreeRTOS_Rojas.docx
El enlace del video se lee de informe/enlace-video.txt (si no existe, queda PENDIENTE).
"""
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image

AQUI = Path(__file__).resolve().parent
LAB = AQUI.parent
CAP = AQUI / "capturas"
SALIDA = AQUI / "LAB06_FreeRTOS_Rojas.docx"
ALUMNO = "Rojas Agüero, Fabricio Sebastian"
FUENTE = "Calibri"
AZUL = RGBColor(0x1F, 0x3A, 0x5F)
GRIS = RGBColor(0x55, 0x55, 0x55)

doc = Document(AQUI / "plantilla-lab06.docx")
body = doc.element.body
tablas = [Table(t, doc._body) for t in body.iter(qn("w:tbl"))]
assert len(tablas) == 3


def run(p, texto, *, negrita=False, cursiva=False, tam=10, color=None, fuente=FUENTE):
    r = p.add_run(texto)
    r.bold, r.italic = negrita, cursiva
    r.font.size, r.font.name = Pt(tam), fuente
    r._element.rPr.rFonts.set(qn("w:eastAsia"), fuente)
    if color:
        r.font.color.rgb = color
    return r


def ricos(p, texto, tam=10):
    for parte in re.split(r"(\*\*.+?\*\*|`[^`]+`)", texto):
        if parte.startswith("**"):
            run(p, parte[2:-2], negrita=True, tam=tam)
        elif parte.startswith("`"):
            run(p, parte[1:-1], fuente="Consolas", tam=tam - 1)
        elif parte:
            run(p, parte, tam=tam)


def sombrear(p, color):
    ppr = p._element.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear"), shd.set(qn("w:color"), "auto"), shd.set(qn("w:fill"), color)
    ppr.append(shd)


class Celda:
    def __init__(self, celda):
        self.c = celda
        for p in list(celda.paragraphs):           # borra el contenido de ejemplo (imagen de la plantilla)
            p._element.getparent().remove(p._element)

    def p(self, alin=WD_ALIGN_PARAGRAPH.LEFT, antes=0, despues=3):
        p = self.c.add_paragraph()
        p.alignment = alin
        f = p.paragraph_format
        f.space_before, f.space_after, f.line_spacing = Pt(antes), Pt(despues), 1.05
        return p

    def titulo(self, t):
        run(self.p(antes=6, despues=3), t, negrita=True, tam=10, color=AZUL)

    def texto(self, t):
        ricos(self.p(), t, tam=9.5)

    def codigo(self, texto, archivo, tam=6.8):
        run(self.p(antes=3, despues=1), archivo, negrita=True, tam=7.5, color=GRIS, fuente="Consolas")
        for linea in texto.rstrip().split("\n"):
            p = self.p(despues=0)
            p.paragraph_format.line_spacing = 1.0
            sombrear(p, "F2F4F7")
            run(p, linea.replace("\t", "    ") or " ", tam=tam, fuente="Consolas")

    def imagen(self, archivo, pie, ancho=11.0, alto_max=14.0, pendiente=None):
        ruta = CAP / archivo
        p = self.p(WD_ALIGN_PARAGRAPH.CENTER, antes=4, despues=1)
        if ruta.exists():
            w, h = Image.open(ruta).size
            p.add_run().add_picture(str(ruta), width=min(Cm(ancho), int(Cm(alto_max) * w / h)))
        else:
            sombrear(p, "FFF4CE")
            run(p, f"PENDIENTE: {pendiente}", negrita=True, tam=9, color=RGBColor(0x8A, 0x5A, 0x00))
        run(self.p(WD_ALIGN_PARAGRAPH.CENTER, despues=8), pie, cursiva=True, tam=8.5, color=GRIS)


def codigo_de(carpeta):
    return (LAB / carpeta / f"{carpeta}.ino").read_text(encoding="utf-8")


def conexiones(c, filas):
    c.titulo("Diagrama de conexiones")
    for t in filas:
        p = c.p(despues=1)
        sombrear(p, "EEF3FA")
        run(p, t, tam=8.5, fuente="Consolas")


BASE = ["ESP32 GPIO 25 → 220 Ω → LED verde  (LAVADO)       → GND",
        "ESP32 GPIO 26 → 220 Ω → LED azul   (ENJUAGUE)     → GND",
        "ESP32 GPIO 27 → 220 Ω → LED rojo   (CENTRIFUGADO) → GND"]

# --- Ejercicio 1 --------------------------------------------------------------------------------
t = tablas[0]
c = Celda(t.rows[0].cells[1])
c.texto("No tenía el circuito armado, así que lo simulé en Wokwi con un ESP32 DevKit. Los LEDs van con resistencia de "
        "220 Ω y el botón va a GND, usando la resistencia pull-up interna del ESP32.")
c.imagen("01-ej1-wokwi-codigo-circuito.jpg", "Fig. 1. Circuito del Ejercicio 1 en Wokwi con el código cargado.")
conexiones(c, BASE + ["ESP32 GPIO 32 → botón CICLO → GND  (INPUT_PULLUP)"])
c.imagen("02-ej1-secuencia-estados.jpg",
         "Fig. 2. Cada pulsación de CICLO cambia el estado: LAVADO → ENJUAGUE → CENTRIFUGADO → LAVADO.", alto_max=15)
c = Celda(t.rows[1].cells[1])
c.texto("Usé dos tareas de FreeRTOS y una cola. `tareaBoton` lee el botón cada 10 ms (polling, sin interrupciones) y "
        "filtra el rebote. Por cada pulsación manda un evento a la cola, y `tareaLavadora` lo recibe y pasa al siguiente estado.")
c.codigo(codigo_de("ejercicio1_lavadora"), "ejercicio1_lavadora.ino")
c = Celda(t.rows[2].cells[1])
c.imagen("estados-ej1.png", "Fig. 3. Diagrama de estados del Ejercicio 1: salidas en cada estado y evento de cambio (botón CICLO).",
         alto_max=6)

# --- Ejercicio 2 --------------------------------------------------------------------------------
t = tablas[1]
c = Celda(t.rows[0].cells[1])
c.imagen("03-ej2-wokwi-codigo-circuito.jpg", "Fig. 4. Circuito del Ejercicio 2: se agrega el botón EMERGENCIA en GPIO 33.")
conexiones(c, BASE + ["ESP32 GPIO 32 → botón CICLO      → GND  (INPUT_PULLUP, polling)",
                      "ESP32 GPIO 33 → botón EMERGENCIA → GND  (INPUT_PULLUP, interrupción CHANGE)"])
c.imagen("04-ej2-normal-un-led.jpg", "Fig. 5. Funcionamiento normal: solo un LED prendido (ENJUAGUE, azul).", ancho=8.5)
c.imagen("05-ej2-emergencia-todos-los-leds.jpg",
         "Fig. 6. EMERGENCIA presionado: se prenden los 3 LEDs. Si pulso CICLO en la pausa, se ignora.", ancho=8.5)
c.imagen("06-ej2-vuelve-al-estado.jpg", "Fig. 7. Al soltar EMERGENCIA vuelve al estado en el que estaba (ENJUAGUE).", ancho=8.5)
c = Celda(t.rows[1].cells[1])
c.texto("El botón de emergencia usa una **interrupción externa** (`attachInterrupt` en CHANGE). La ISR solo despierta "
        "con una notificación a `tareaEmergencia`, que tiene la **prioridad más alta (3)**, así la pausa se atiende "
        "primero. Un **mutex** protege los LEDs porque dos tareas los escriben.")
c.codigo(codigo_de("ejercicio2_emergencia"), "ejercicio2_emergencia.ino")
c = Celda(t.rows[2].cells[1])
c.imagen("estados-ej2.png", "Fig. 8. Diagrama de estados del Ejercicio 2 con la interrupción de emergencia.", alto_max=8)

# --- Ejercicio 3 --------------------------------------------------------------------------------
t = tablas[2]
c = Celda(t.rows[0].cells[1])
c.imagen("07-ej3-wokwi-codigo-circuito.jpg",
         "Fig. 9. Circuito del Ejercicio 3: botones CICLO I y CICLO II para elegir el lavado, y EMERGENCIA.")
conexiones(c, BASE + ["ESP32 GPIO 32 → botón CICLO I    → GND  (INPUT_PULLUP)",
                      "ESP32 GPIO 14 → botón CICLO II   → GND  (INPUT_PULLUP)",
                      "ESP32 GPIO 33 → botón EMERGENCIA → GND  (interrupción CHANGE)"])
c.imagen("08-ej3-ciclo1.jpg",
         "Fig. 10. CICLO I: Lavado 5 s → Enjuague 3 s → Centrifugado 4 s. A mitad del enjuague pulsé EMERGENCIA y el "
         "tiempo se detuvo; al soltar siguió desde donde iba.", alto_max=15)
c.imagen("09-ej3-ciclo1-fin.jpg", "Fig. 11. Fin del CICLO I: la lavadora vuelve a APAGADO.", ancho=8.5)
c.imagen("10-ej3-ciclo2.jpg", "Fig. 12. CICLO II: Lavado 10 s y Enjuague 4 s. Si pulso CICLO I a mitad del ciclo, se ignora.")
c.imagen("11-ej3-ciclo2-fin.jpg",
         "Fig. 13. CICLO II completo según el Monitor Serie: Lavado 10 s, Enjuague 4 s, Centrifugado 8 s y APAGADO.",
         ancho=8.5)
c = Celda(t.rows[1].cells[1])
c.texto("**Selección de ciclo:** puse un botón para cada ciclo, como los programas de una lavadora real. Con una sola "
        "pulsación se elige y arranca el ciclo, y mientras hay un ciclo en curso los botones se ignoran, así no se puede "
        "cambiar a mitad del lavado.")
c.texto("**Tiempos y pausa:** `tareaCiclo` cuenta el tiempo de cada fase en pasos de 100 ms y solo descuenta si no hay "
        "pausa. Por eso, al soltar EMERGENCIA, sigue en la misma fase con el tiempo que le faltaba. Las duraciones de los "
        "ciclos están en una tabla (`CICLOS[]`), así es fácil agregar otro ciclo.")
c.codigo(codigo_de("ejercicio3_ciclos"), "ejercicio3_ciclos.ino")
c = Celda(t.rows[2].cells[1])
c.imagen("estados-ej3.png", "Fig. 14. Diagrama de estados del Ejercicio 3 con los dos ciclos y la pausa.", alto_max=8)


# --- Video, investigación, observaciones y conclusiones ------------------------------------------
def parrafo(prefijo):
    return next(p for p in doc.paragraphs if p.text.strip().startswith(prefijo))


def despues_de(ancla, textos, tam=11, numerar=False, quitar_linea=True):
    """Inserta párrafos después de `ancla` y, si se pide, borra la línea de guiones bajos que sigue."""
    el = ancla._element
    if quitar_linea:
        sig = el.getnext()
        while sig is not None and not Paragraph(sig, ancla._parent).text.strip():
            sig = sig.getnext()
        if sig is not None and Paragraph(sig, ancla._parent).text.strip().startswith("___"):
            sig.getparent().remove(sig)
    nuevos = []
    for i, t in enumerate(textos, 1):
        p = doc.add_paragraph()
        f = p.paragraph_format
        f.space_after, f.line_spacing = Pt(5), 1.1
        if numerar:
            f.left_indent, f.first_line_indent = Cm(0.6), Cm(-0.5)
            ricos(p, f"{i}. {t}", tam=tam)
        else:
            ricos(p, t, tam=tam)
        nuevos.append(p)
    for p in reversed(nuevos):
        el.addnext(p._element)


enlace_txt = AQUI / "enlace-video.txt"
enlace = enlace_txt.read_text(encoding="utf-8").strip() if enlace_txt.exists() else ""
pv = parrafo("Agregar enlace video")
for r in pv.runs:
    r.text = ""
run(pv, "Enlace del video: ", negrita=True, tam=11)
if enlace:
    run(pv, enlace, tam=11, color=RGBColor(0x1A, 0x56, 0xDB))
else:
    run(pv, "PENDIENTE (subir video/lab06-ejercicio3-lavadora-wokwi.mp4)", negrita=True, tam=11,
        color=RGBColor(0x8A, 0x5A, 0x00))
despues_de(pv, ["En el video se ve el Ejercicio 3 en Wokwi: el CICLO I con una pausa de emergencia a mitad del enjuague, "
                "y luego el CICLO II completo. También se ve que el botón CICLO I se ignora mientras corre el CICLO II."],
           tam=10, quitar_linea=False)

INVESTIGACION = [
    "Un **puente H** es un circuito que sirve para controlar un motor de corriente continua (DC) y, sobre todo, para "
    "poder **cambiar su sentido de giro**. Se llama así porque sus 4 interruptores (transistores o MOSFET) y el motor "
    "forman una letra H: dos interruptores a cada lado y el motor en el medio.",
    "**Cómo funciona:** si se cierran el interruptor de arriba a la izquierda (S1) y el de abajo a la derecha (S4), la "
    "corriente pasa por el motor en un sentido y gira hacia adelante. Si se cierran S2 y S3, la corriente pasa al revés y "
    "el motor gira hacia atrás. Si se cierran los dos de abajo, el motor frena rápido, y si todos están abiertos, gira "
    "libre hasta detenerse.",
    "Nunca se deben cerrar los dos interruptores del mismo lado (S1 y S3, por ejemplo), porque se hace un cortocircuito "
    "entre la alimentación y tierra (*shoot-through*). Por eso los drivers traen protección o tiempos muertos.",
    "**Velocidad:** con PWM en las entradas (en el ESP32 con `ledcWrite`) se cambia el voltaje promedio que recibe el "
    "motor, y así se controla qué tan rápido gira. Con 2 pines se decide el sentido y con 1 pin PWM la velocidad.",
    "**Por qué se usa:** un pin del ESP32 da muy poca corriente (unos 20-40 mA, a 3.3 V) y un motor necesita cientos de "
    "mA o más. Además, al apagarse el motor genera picos de voltaje. El puente H separa la parte de control (3.3 V) de la "
    "de potencia (6-12 V o más) y tiene diodos de protección.",
    "**Módulos comunes:** L298N (hasta 2 A por canal, muy usado en robots), L293D (hasta 600 mA, con diodos incluidos), "
    "TB6612FNG (MOSFET, más eficiente y calienta menos) y BTS7960 (para motores grandes, hasta 43 A).",
    "**Relación con este laboratorio:** en una lavadora real el tambor gira hacia un lado y hacia el otro durante el "
    "lavado, y gira rápido en el centrifugado. Con un puente H y PWM, las tareas de FreeRTOS de este laboratorio podrían "
    "controlar el motor en cada fase en lugar de solo prender LEDs.",
]
despues_de(parrafo("Averigüe sobre"), INVESTIGACION, tam=10.5)

OBSERVACIONES = [
    "Sin el antirrebote, una sola pulsación a veces contaba como dos y se saltaba un estado. Con 30 ms de espera dejó de pasar.",
    "En la ISR solo puse una notificación a la tarea, nada de Serial ni delays, porque la interrupción tiene que ser muy corta.",
    "La tarea de emergencia tiene la prioridad más alta, así que la pausa se atiende al instante aunque las otras tareas estén ocupadas.",
    "Usé un mutex para los LEDs, porque dos tareas pueden escribirlos al mismo tiempo y podían quedar mezclados.",
    "Con vTaskDelay las tareas no bloquean el procesador mientras esperan, a diferencia de delay() en un loop normal.",
    "En el Ejercicio 3 me di cuenta de que el tiempo también tenía que pausarse. Si no, al soltar la emergencia la fase ya "
    "había terminado.",
]
despues_de(parrafo("OBSERVACIONES"), OBSERVACIONES, numerar=True)

CONCLUSIONES = [
    "Con FreeRTOS cada parte del programa queda en su propia tarea (botones, lavadora, emergencia), y el código es más "
    "ordenado que meter todo en el loop.",
    "Las interrupciones sirven para eventos urgentes como una emergencia, porque se atienden aunque el programa esté haciendo otra cosa.",
    "Las colas y las notificaciones son una forma segura de que las tareas se comuniquen, sin variables compartidas por todos lados.",
    "Una máquina de estados con su diagrama hace más fácil pensar el funcionamiento antes de programar y encontrar errores.",
    "La simulación en Wokwi me permitió probar todo sin el circuito físico, y el mismo código sirve en el ESP32 real.",
]
despues_de(parrafo("CONCLUSIONES"), CONCLUSIONES, numerar=True)

# --- Alumno -------------------------------------------------------------------------------------
for p in doc.paragraphs:
    if "colocar aquí los apellidos" in p.text:
        for r in p.runs:
            if "colocar aquí" in r.text:
                r.text = ALUMNO
                hl = r._element.rPr.find(qn("w:highlight")) if r._element.rPr is not None else None
                if hl is not None:
                    r._element.rPr.remove(hl)
        break

doc.save(SALIDA)
print(f"{SALIDA.name} generado. Video: {enlace or 'PENDIENTE'}")
