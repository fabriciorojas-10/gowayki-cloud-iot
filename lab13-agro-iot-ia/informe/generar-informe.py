#!/usr/bin/env python3
"""Llena la plantilla del Laboratorio 13 (plantilla-lab13.docx) con el código, las capturas y los comentarios.

Uso:  python3 lab13-agro-iot-ia/informe/generar-informe.py
      -> lab13-agro-iot-ia/informe/LAB13_HTTP_request_y_IA_Rojas.docx

Las capturas se toman de informe/capturas/. Si falta una de las capturas que solo se pueden hacer con las
claves reales (Gemini y Telegram), el informe deja un recuadro "PENDIENTE" en su lugar; basta con guardar la
imagen con ese nombre y volver a ejecutar el script.
"""
import copy
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from docx.table import Table

AQUI = Path(__file__).resolve().parent
LAB = AQUI.parent
CAP = AQUI / "capturas"
ALUMNO = "Rojas Agüero, Fabricio Sebastian"
SALIDA = AQUI / "LAB13_HTTP_request_y_IA_Rojas.docx"

FUENTE = "Montserrat Medium"
AZUL = RGBColor(0x17, 0x36, 0x5D)
GRIS = RGBColor(0x55, 0x55, 0x55)
ANCHO_IMG = Cm(11.6)

doc = Document(AQUI / "plantilla-lab13.docx")
body = doc.element.body
tablas = [Table(t, doc._body) for t in body.iter(qn("w:tbl"))]
assert len(tablas) == 3, f"se esperaban 3 tablas y hay {len(tablas)}"


# ---------------------------------------------------------------------------------------------
def funcion(nombre_nodo):
    """Código de un nodo function, tal como queda en el flujo generado."""
    import json
    flujo = json.loads((LAB / "flows" / "flows-lab13-sebastian.json").read_text(encoding="utf-8"))
    return next(n["func"] for n in flujo if n.get("name") == nombre_nodo).rstrip()


def limpiar(celda):
    for p in list(celda.paragraphs)[1:]:
        p._element.getparent().remove(p._element)
    p = celda.paragraphs[0]
    for r in list(p.runs):
        r._element.getparent().remove(r._element)
    return p


def run(p, texto, *, negrita=False, cursiva=False, tam=9, color=None, fuente=FUENTE):
    r = p.add_run(texto)
    r.bold, r.italic = negrita, cursiva
    r.font.size = Pt(tam)
    r.font.name = fuente
    r._element.rPr.rFonts.set(qn("w:eastAsia"), fuente)
    r._element.rPr.rFonts.set(qn("w:cs"), fuente)
    if color:
        r.font.color.rgb = color
    return r


def parrafo(celda, alin=WD_ALIGN_PARAGRAPH.LEFT, antes=0, despues=2):
    p = celda.add_paragraph()
    p.alignment = alin
    f = p.paragraph_format
    f.space_before, f.space_after, f.line_spacing = Pt(antes), Pt(despues), 1.0
    return p


def sombrear(p, color="F3F6F2"):
    ppr = p._element.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    ppr.append(shd)


def titulo(celda, texto):
    p = parrafo(celda, antes=6, despues=3)
    run(p, texto, negrita=True, tam=9.5, color=AZUL)


def codigo(celda, texto, archivo):
    p = parrafo(celda, despues=1)
    run(p, archivo, negrita=True, tam=7.5, color=GRIS, fuente="Consolas")
    for linea in texto.rstrip().split("\n"):
        p = parrafo(celda, despues=0)
        sombrear(p)
        run(p, linea.replace("\t", "    ") or " ", tam=6.5, fuente="Consolas")


def imagen(celda, archivo, pie, pendiente=None):
    ruta = CAP / archivo
    if ruta.exists():
        p = parrafo(celda, WD_ALIGN_PARAGRAPH.CENTER, antes=6, despues=1)
        from PIL import Image
        w, h = Image.open(ruta).size
        ancho = min(ANCHO_IMG, int(Cm(15) * w / h))  # capturas verticales (celular): máx. 15 cm de alto
        p.add_run().add_picture(str(ruta), width=ancho)
    else:
        p = parrafo(celda, WD_ALIGN_PARAGRAPH.CENTER, antes=6, despues=1)
        sombrear(p, "FFF4CE")
        run(p, f"PENDIENTE: {pendiente}\n(guardar la captura como capturas/{archivo} y volver a generar el informe)",
            negrita=True, tam=8, color=RGBColor(0x8A, 0x5A, 0x00))
    p = parrafo(celda, WD_ALIGN_PARAGRAPH.CENTER, despues=8)
    run(p, pie, cursiva=True, tam=8, color=GRIS)


def ajustar_columnas(tabla, izq=1250, der=7059):
    grid = tabla._tbl.tblGrid
    cols = grid.findall(qn("w:gridCol"))
    cols[0].set(qn("w:w"), str(izq))
    cols[1].set(qn("w:w"), str(der))
    for g in grid.iter(qn("w:gridCol")):
        pass
    for fila in tabla.rows:
        for i, c in enumerate(fila.cells):
            c.width = Cm(izq / 567) if i == 0 else Cm(der / 567)


def comentarios(tabla, puntos, encabezado="Comentarios"):
    """Inserta, después de la tabla, una lista de comentarios del alumno."""
    ancla = tabla._tbl
    while ancla.getparent() is not body:  # la tabla está dentro de un <w:sdt>
        ancla = ancla.getparent()
    nuevos = []
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(8)
    run(p, encabezado, negrita=True, tam=10, color=AZUL)
    nuevos.append(p)
    for texto in puntos:
        p = doc.add_paragraph()
        f = p.paragraph_format
        f.left_indent, f.first_line_indent, f.space_after = Cm(0.6), Cm(-0.4), Pt(3)
        partes = re.split(r"(\*\*.+?\*\*)", texto)
        run(p, "• ", tam=9)
        for parte in partes:
            if parte.startswith("**"):
                run(p, parte[2:-2], negrita=True, tam=9)
            elif parte:
                run(p, parte, tam=9)
        nuevos.append(p)
    for p in reversed(nuevos):
        ancla.addnext(p._element)


# --- Alumno -----------------------------------------------------------------------------------
for p in doc.paragraphs:
    if "colocar aquí los apellidos" in p.text:
        for r in p.runs:
            if "colocar aquí" in r.text:
                r.text = ALUMNO
                r._element.rPr.remove(r._element.rPr.find(qn("w:highlight")))
        break

for t in tablas:
    ajustar_columnas(t)

firmware = (LAB / "firmware" / "agro_esp32" / "agro_esp32.ino").read_text(encoding="utf-8")
html_agro = (LAB / "web" / "agro.html").read_text(encoding="utf-8")
html_prompt = (LAB / "web" / "prompt.html").read_text(encoding="utf-8")

# --- Actividad 1 ------------------------------------------------------------------------------
c = tablas[0].rows[0].cells[1]
limpiar(c)
titulo(c, "1) ESP32 (C++): ingreso por Monitor Serie → JSON → MQTT, y LED/servo")
codigo(c, firmware, "firmware/agro_esp32/agro_esp32.ino")
titulo(c, "2) Node-RED · nodo function «Validar lectura»")
codigo(c, funcion("Validar lectura"), "function: Validar lectura")
titulo(c, "3) Node-RED · nodo function «Construir petición Gemini» (HTTP POST generateContent)")
codigo(c, funcion("Construir petición Gemini"), "function: Construir petición Gemini")
titulo(c, "4) Node-RED · nodo function «Extraer recomendación»")
codigo(c, funcion("Extraer recomendación"), "function: Extraer recomendación")
titulo(c, "5) Endpoint GET /prompt · nodo template (Mustache)")
codigo(c, html_prompt, "template: Vista del prompt")

c = tablas[0].rows[1].cells[1]
limpiar(c)
imagen(c, "01-wokwi-circuito-arranque.jpg",
       "Fig. 1. ESP32 simulado en Wokwi: LED de ventilación (GPIO 26) y servo de riego (GPIO 13). Se conecta al Wi-Fi y al bróker MQTT y pide la temperatura.")
imagen(c, "02-wokwi-ingreso-datos-json.jpg",
       "Fig. 2. Ingreso manual por el Monitor Serie (31 °C, 58 %, 22 %, Tomate): el ESP32 arma el JSON y lo publica en agro/sebastian/datos.")
imagen(c, "03-nodered-flujo-completo.jpg",
       "Fig. 3. Flujo completo en Node-RED, ordenado por actividad. Los nodos link evitan cables cruzados entre bloques.")
imagen(c, "04-function-peticion-gemini.jpg",
       "Fig. 4. Nodo function que arma la petición HTTP POST a generateContent de gemini-2.5-flash.")
imagen(c, "05-endpoint-prompt.jpg",
       "Fig. 5. Endpoint GET /prompt (http in + template): muestra el texto exacto del prompt generado con la última lectura.")
imagen(c, "13-gemini-respuesta-dashboard.jpg",
       "Fig. 6. Recomendación real de Gemini en el dashboard /ui/ (pestaña «Riego IA» del Agro-IA desplegado en la VM, modelo Gemini 3 Flash) para Tomate a 31 °C y 22 % de humedad de suelo: riesgo alto, ACTIVAR riego y ventilación.",
       pendiente="dashboard con la recomendación real de Gemini (requiere GEMINI_API_KEY)")
imagen(c, "06-dashboard-gauges-botones.jpg",
       "Fig. 7. Dashboard /ui: gauges, histórico y botones de Ventilación (LED) y Riego (servo). Abajo, el estado que confirma el ESP32.")
imagen(c, "07-wokwi-led-servo-desde-dashboard.jpg",
       "Fig. 8. Al pulsar los botones del dashboard, el ESP32 enciende el LED y mueve el servo a 90°.")

comentarios(tablas[0], [
    "**Ingesta (Serie → MQTT):** el ESP32 pide los 4 datos uno por uno, sin bloquear el loop, y valida cada valor "
    "(rango y número). Si un dato está mal, lo vuelve a pedir. Con los 4 datos publica el JSON en agro/sebastian/datos "
    "y lo imprime con el prefijo «JSON:», así también sirve por el puerto Serie.",
    "**Validación en Node-RED:** «Validar lectura» descarta lecturas fuera de rango antes de gastar una consulta a la IA. "
    "Guarda la última lectura en el contexto del flujo y reparte cada valor a su gauge y al histórico.",
    "**Gemini por HTTP POST:** el function arma el cuerpo {contents:[{parts:[{text: prompt}]}]} y la URL "
    ".../models/gemini-2.5-flash:generateContent. La API key se envía en la cabecera x-goog-api-key, que equivale a ?key= "
    "pero no deja la clave en la URL ni en los logs. La clave se guarda cifrada como variable de la pestaña (tipo credencial), "
    "no en el código. Se usa thinkingBudget 0 y temperature 0.4 para respuestas cortas y estables.",
    "**Prompt estructurado:** se pide un formato fijo (Diagnóstico / Riego / Ventilación / Consejo) en texto plano. Así la respuesta "
    "cabe en el dashboard, en Telegram y en el Monitor Serie del ESP32, que la recibe por agro/sebastian/ia.",
    "**/prompt:** http in + function + template (Mustache). Mustache escapa el HTML, así que el texto se muestra exactamente como se envió.",
    "**Control bidireccional:** los botones publican TOGGLE en agro/sebastian/led y agro/sebastian/servo. El ESP32 responde "
    "con su estado real en agro/sebastian/estado (retenido), y el dashboard muestra lo que confirmó la placa, no solo lo que se pidió.",
    "**Capturas reales en la VM:** las capturas de Gemini (Fig. 6 y 14) y de Telegram son del Agro-IA que ya estaba desplegado en "
    "el Node-RED de la VM (rutas /agro/ y /ui/, tópicos gowayki/agro/...). Hace lo mismo que este flujo y usa la misma API key. "
    "Usa gemini-3-flash-preview porque gemini-2.5-flash ya no está disponible para claves nuevas. Por eso GEMINI_MODEL es "
    "configurable en el flujo.",
    "**Simulación:** por no tener el circuito físico, el ESP32 se simuló en Wokwi con el mismo firmware (lab13-agro-iot-ia/wokwi/). "
    "Wokwi no llega al bróker MQTTS del curso, así que el simulador usa un bróker público de pruebas (public.cloud.shiftr.io) "
    "con los mismos tópicos. Para el ESP32 real solo cambia secrets.h.",
])

# --- Actividad 2 ------------------------------------------------------------------------------
c = tablas[1].rows[0].cells[1]
limpiar(c)
p = parrafo(c, despues=4)
run(p, "Se usó la opción con nodos http request contra https://api.telegram.org/bot<TOKEN>/..., sin instalar paquetes. "
       "El token y el chat_id son variables de la pestaña (TELEGRAM_TOKEN de tipo credencial y TELEGRAM_CHAT_ID). "
       "El flujo completo está en lab13-agro-iot-ia/flows/flows-lab13-sebastian.json.", tam=8.5)
titulo(c, "Configuración (variables de entorno de la pestaña Lab 13)")
codigo(c, "GEMINI_API_KEY    (credencial)  clave de aistudio.google.com/apikey\n"
          "GEMINI_MODEL      gemini-2.5-flash\n"
          "TELEGRAM_TOKEN    (credencial)  token que entrega @BotFather (/newbot)\n"
          "TELEGRAM_CHAT_ID  id del chat autorizado (vacío = el primer chat que envía /start)\n\n"
          "Nodos: inject cada 2 s → getUpdates (function) → http request GET → Interpretar comandos (function)\n"
          "        ├─ salida 1 → mqtt out agro/sebastian/servo | led  (orden al ESP32)\n"
          "        ├─ salida 2 → sendMessage (function) → http request POST → Resultado\n"
          "        └─ salida 3 → link → Construir petición Gemini (/recomendacion)\n"
          "Extraer recomendación (salida 2) → link → sendMessage  (recomendación de Gemini al chat)",
       "Resumen de la configuración")
titulo(c, "function «getUpdates»")
codigo(c, funcion("getUpdates"), "function: getUpdates")
titulo(c, "function «Interpretar comandos» (/abrir_servo, /cerrar_servo, /estado, /recomendacion)")
codigo(c, funcion("Interpretar comandos"), "function: Interpretar comandos")
titulo(c, "function «sendMessage»")
codigo(c, funcion("sendMessage"), "function: sendMessage")

c = tablas[1].rows[1].cells[1]
limpiar(c)
imagen(c, "14-telegram-recomendacion-gemini.jpg",
       "Fig. 9. Comando /consultar en @GoWaykiAgrobot: Gemini devuelve el diagnóstico de Tomate (31 °C, aire 58 %, suelo 22 %), riesgo alto, con recomendaciones de riego y ventilación.",
       pendiente="captura del chat de Telegram con la recomendación de Gemini (requiere el token del bot)")
imagen(c, "15-telegram-comandos-servo.jpg",
       "Fig. 10. Bot @GoWaykiAgrobot (Agro-IA de la VM): /start registra el chat y /abrir_servo responde «Abriendo la válvula de riego (servomotor a 90°)».",
       pendiente="captura del chat con /abrir_servo y /cerrar_servo")
imagen(c, "08-function-comandos-telegram.jpg",
       "Fig. 11. Nodo function que interpreta los comandos del chat y publica la orden MQTT al servo del ESP32.")
imagen(c, "09-claves-variables-pestana.jpg",
       "Fig. 12. Claves como variables de entorno de la pestaña: la API key y el token son de tipo credencial (se guardan cifrados).")

comentarios(tablas[1], [
    "**Sin paquetes extra:** la API de Telegram es HTTP puro, así que se usaron los mismos http request que con Gemini. "
    "sendMessage es un POST con {chat_id, text}. getUpdates se consulta cada 2 s con offset = último update_id + 1, "
    "así cada mensaje se procesa una sola vez.",
    "**Telecontrol:** /abrir_servo publica ABRIR y /cerrar_servo publica CERRAR en agro/sebastian/servo. El ESP32 mueve el servo "
    "(90° / 0°) y confirma el estado. Se agregaron /ventilacion_on, /ventilacion_off, /estado y /recomendacion (pide un diagnóstico "
    "a Gemini en el momento).",
    "**Seguridad:** si se define TELEGRAM_CHAT_ID, el bot solo obedece a ese chat y rechaza a los demás. Sin esto, cualquiera que "
    "encuentre el bot podría mover el actuador. El token nunca aparece en el flujo exportado ni en el repositorio.",
    "**Notificación de IA:** cada lectura nueva del ESP32 dispara la consulta a Gemini, y la recomendación llega al chat con los valores "
    "medidos y la lista de comandos.",
])

# --- Actividad 3 ------------------------------------------------------------------------------
c = tablas[2].rows[0].cells[1]
limpiar(c)
p = parrafo(c, despues=4)
run(p, "Página servida por GET /agro (http in → template → http response). Usa fetch hacia la API del mismo flujo: "
       "GET /api/agro/estado (cada 2 s), POST /api/agro/recomendacion y POST /api/agro/servo.", tam=8.5)
codigo(c, html_agro, "template: Página Agro-IoT (web/agro.html)")
titulo(c, "function «Orden desde la web» (POST /api/agro/servo y /api/agro/ventilacion)")
codigo(c, funcion("Orden desde la web"), "function: Orden desde la web")

c = tablas[2].rows[1].cells[1]
limpiar(c)
imagen(c, "10-pagina-web-agro.jpg",
       "Fig. 13. Página web personalizada /agro con la lectura actual del cultivo, el estado del ESP32 y los botones.")
imagen(c, "16-web-recomendacion-ia.jpg",
       "Fig. 14. Botón «Consultar Recomendación IA» en la página /agro/ del Agro-IA desplegado en la VM: Gemini 3 Flash devuelve el diagnóstico, los pasos y la decisión de riego y ventilación.",
       pendiente="página /agro después de pulsar «Consultar Recomendación IA» (requiere GEMINI_API_KEY)")
imagen(c, "11-pagina-web-activar-servo.jpg",
       "Fig. 15. Botón «Activar Servomotor»: fetch POST /api/agro/servo → HTTP 202. La aguja y el estado muestran el servo ABIERTO (90°) que confirmó el ESP32.")
imagen(c, "12-wokwi-servo-desde-web.jpg",
       "Fig. 16. En el ESP32 (Wokwi), el servo pasa a 90° (válvula abierta) por la orden enviada desde la página web.")

comentarios(tablas[2], [
    "**Independiente del dashboard:** es HTML + CSS + JS dentro de un nodo template (sintaxis plain, para que Mustache no toque "
    "las llaves de JavaScript). No necesita librerías externas y se adapta a móvil y a modo oscuro.",
    "**Asíncrono:** los botones usan fetch y la página nunca se recarga. Mientras Gemini responde, el botón se deshabilita y muestra un "
    "spinner. El historial de la tarjeta muestra el tópico MQTT y el código HTTP de cada orden.",
    "**Un solo camino a la IA:** POST /api/agro/recomendacion entra al mismo function que usan el ESP32, el dashboard y Telegram. "
    "Como el mensaje lleva msg.res, al final un switch lo devuelve como JSON al navegador (200 con el texto, o 502/503 con el error).",
    "**Validación en el servidor:** la API solo acepta abrir/cerrar/toggle (servo) y on/off/toggle (LED). Cualquier otra cosa recibe "
    "un 400 y no llega al ESP32.",
])

# --- Conclusiones -----------------------------------------------------------------------------
CONCLUSIONES = [
    "Node-RED sirvió como integrador: con nodos estándar (mqtt, function, http request, http in, template) se unieron "
    "el ESP32, un modelo de IA en la nube, Telegram y dos interfaces web, sin servidor propio ni paquetes extra.",
    "Consumir Gemini por HTTP es solo un POST con JSON bien armado. La calidad depende sobre todo del prompt: dar contexto "
    "(rol de agrónomo, valores medidos) y un formato de salida fijo hizo que la respuesta sirva tal cual en el dashboard, en Telegram "
    "y en el Monitor Serie.",
    "Separar el control en tópicos de orden (led, servo) y de confirmación (estado, retenido) hace el sistema bidireccional y confiable: "
    "el usuario ve lo que el ESP32 realmente hizo, venga la orden del dashboard, de la web o del chat.",
    "Las claves (API key de Gemini y token de Telegram) no deben ir en el código ni en el flujo exportado. Como variables de tipo "
    "credencial quedan cifradas y el flujo se puede compartir en Git sin exponerlas. Restringir el bot a un chat_id evita que un "
    "tercero mueva los actuadores.",
    "Validar los datos en el borde (ESP32) y en el servidor (Node-RED) evita consultas inútiles a la IA y órdenes inválidas al hardware.",
    "La simulación en Wokwi permitió probar el firmware, el circuito y toda la integración sin el hardware. El mismo código "
    "corre en el ESP32 físico cambiando solo secrets.h.",
]
for i, p in enumerate(doc.paragraphs):
    if p.text.startswith("Indicar las conclusiones"):
        ancla = p
        break
for r in list(ancla.runs):
    r._element.getparent().remove(r._element)
run(ancla, CONCLUSIONES[0], tam=10)
ancla.paragraph_format.space_after = Pt(4)
ultimo = ancla
for texto in CONCLUSIONES[1:]:
    nuevo = copy.deepcopy(ancla._element)
    for t in nuevo.iter(qn("w:t")):
        t.text = ""
    ultimo._element.addnext(nuevo)
    from docx.text.paragraph import Paragraph
    ultimo = Paragraph(nuevo, ancla._parent)
    ultimo.runs[0].text = texto

# Numerar las conclusiones
from docx.text.paragraph import Paragraph  # noqa: E402
n = 1
el = ancla._element
while el is not None and n <= len(CONCLUSIONES):
    par = Paragraph(el, ancla._parent)
    if par.runs:
        par.runs[0].text = f"{n}. " + par.runs[0].text
        n += 1
    el = el.getnext()

doc.save(SALIDA)
pend = [f for f in ["13-gemini-respuesta-dashboard.jpg", "14-telegram-recomendacion-gemini.jpg",
                    "15-telegram-comandos-servo.jpg", "16-web-recomendacion-ia.jpg"] if not (CAP / f).exists()]
print(f"{SALIDA.name} generado. Capturas pendientes: {', '.join(pend) if pend else 'ninguna'}")
