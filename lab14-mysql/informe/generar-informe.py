#!/usr/bin/env python3
"""Llena la plantilla del Laboratorio 14 (plantilla-lab14.docx) con el desarrollo, las capturas, el código,
las observaciones y las conclusiones.

Uso:  python3 lab14-mysql/informe/generar-informe.py   ->  lab14-mysql/informe/LAB14_Bases_de_Datos_Rojas.docx

Si falta una captura de capturas/, el informe deja un recuadro PENDIENTE; basta con guardarla y volver a ejecutar.
"""
import json
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image

AQUI = Path(__file__).resolve().parent
REPO = AQUI.parents[1]
S14 = REPO / "semana14-db-emergentes"
CAP = AQUI / "capturas"
SALIDA = AQUI / "LAB14_Bases_de_Datos_Rojas.docx"
ALUMNO = "Rojas Agüero, Fabricio Sebastian"

FUENTE = "Calibri"
AZUL = RGBColor(0x1F, 0x3A, 0x5F)
GRIS = RGBColor(0x55, 0x55, 0x55)
ANCHO = Cm(15.5)

doc = Document(AQUI / "plantilla-lab14.docx")
body = doc.element.body
FLUJO = json.loads((S14 / "flows-integrantes" / "flows-sebastian.json").read_text(encoding="utf-8"))


def funcion(id_):
    return next(n["func"] for n in FLUJO if n["id"] == id_).rstrip()


def dedent(t):
    lineas = t.split("\n")
    sangria = min((len(l) - len(l.lstrip()) for l in lineas[1:] if l.strip()), default=0)
    return "\n".join([lineas[0].strip()] + [l[sangria:] for l in lineas[1:]])


class Bloque:
    """Acumula párrafos nuevos y los inserta todos juntos después de un párrafo ancla."""

    def __init__(self, ancla):
        self.ancla = ancla._element
        self.nuevos = []

    def _p(self, alin=WD_ALIGN_PARAGRAPH.LEFT, antes=0, despues=4, sangria=None):
        p = doc.add_paragraph()
        p.alignment = alin
        f = p.paragraph_format
        f.space_before, f.space_after, f.line_spacing = Pt(antes), Pt(despues), 1.08
        if sangria is not None:
            f.left_indent, f.first_line_indent = Cm(sangria), Cm(-0.4)
        self.nuevos.append(p)
        return p

    @staticmethod
    def run(p, texto, *, negrita=False, cursiva=False, tam=10.5, color=None, fuente=FUENTE):
        r = p.add_run(texto)
        r.bold, r.italic = negrita, cursiva
        r.font.size, r.font.name = Pt(tam), fuente
        r._element.rPr.rFonts.set(qn("w:eastAsia"), fuente)
        if color:
            r.font.color.rgb = color
        return r

    def titulo(self, texto, tam=12):
        self.run(self._p(antes=10, despues=4), texto, negrita=True, tam=tam, color=AZUL)

    def texto(self, t):
        p = self._p()
        for parte in re.split(r"(\*\*.+?\*\*|`[^`]+`)", t):
            if parte.startswith("**"):
                self.run(p, parte[2:-2], negrita=True)
            elif parte.startswith("`"):
                self.run(p, parte[1:-1], fuente="Consolas", tam=9.5)
            elif parte:
                self.run(p, parte)

    def vinetas(self, items):
        for t in items:
            p = self._p(sangria=0.8, despues=3)
            self.run(p, "• ")
            for parte in re.split(r"(\*\*.+?\*\*|`[^`]+`)", t):
                if parte.startswith("**"):
                    self.run(p, parte[2:-2], negrita=True)
                elif parte.startswith("`"):
                    self.run(p, parte[1:-1], fuente="Consolas", tam=9.5)
                elif parte:
                    self.run(p, parte)

    def codigo(self, texto, archivo):
        self.run(self._p(antes=4, despues=1), archivo, negrita=True, tam=8, color=GRIS, fuente="Consolas")
        for linea in texto.rstrip().split("\n"):
            p = self._p(despues=0)
            p.paragraph_format.line_spacing = 1.0
            ppr = p._element.get_or_add_pPr()
            shd = OxmlElement("w:shd")
            shd.set(qn("w:val"), "clear"), shd.set(qn("w:color"), "auto"), shd.set(qn("w:fill"), "F2F4F7")
            ppr.append(shd)
            self.run(p, linea.replace("\t", "    ") or " ", tam=7.5, fuente="Consolas")
        self._p(despues=2)

    def imagen(self, archivo, pie, pendiente=None):
        ruta = CAP / archivo
        p = self._p(WD_ALIGN_PARAGRAPH.CENTER, antes=6, despues=2)
        if ruta.exists():
            w, h = Image.open(ruta).size
            p.add_run().add_picture(str(ruta), width=min(ANCHO, int(Cm(19) * w / h)))
        else:
            ppr = p._element.get_or_add_pPr()
            shd = OxmlElement("w:shd")
            shd.set(qn("w:val"), "clear"), shd.set(qn("w:color"), "auto"), shd.set(qn("w:fill"), "FFF4CE")
            ppr.append(shd)
            self.run(p, f"PENDIENTE: {pendiente}\n(guardar como capturas/{archivo} y volver a generar el informe)",
                     negrita=True, tam=9, color=RGBColor(0x8A, 0x5A, 0x00))
        self.run(self._p(WD_ALIGN_PARAGRAPH.CENTER, despues=10), pie, cursiva=True, tam=9, color=GRIS)

    def insertar(self):
        for p in reversed(self.nuevos):
            self.ancla.addnext(p._element)


def parrafo_que_empieza(texto):
    return next(p for p in doc.paragraphs if p.text.strip().startswith(texto))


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

# --- Ejercicio 1 --------------------------------------------------------------------------------
b = Bloque(parrafo_que_empieza("📝 Evidencia"))
b.titulo("Desarrollo del Ejercicio 1")
b.texto("Instalé MariaDB en Ubuntu con `apt`, la aseguré con `mariadb-secure-installation` y dejé el servicio activo. "
        "Después desplegué phpMyAdmin con NGINX y PHP-FPM y lo conecté a MariaDB con un usuario propio, sin usar root.")
b.codigo("sudo apt update\n"
         "sudo apt install -y mariadb-server\n"
         "sudo systemctl enable --now mariadb\n"
         "sudo mariadb-secure-installation\n\n"
         "# Base y usuario solo para el laboratorio (sin usar root desde Node-RED ni phpMyAdmin)\n"
         "sudo mariadb -e \"CREATE DATABASE iot_planta_sebastian CHARACTER SET utf8mb4;\n"
         "  CREATE USER 'nodered_sebastian'@'localhost' IDENTIFIED BY '********';\n"
         "  GRANT ALL ON iot_planta_sebastian.* TO 'nodered_sebastian'@'localhost';\"",
         "Comandos usados")
b.imagen("01-mariadb-instalado-activo.jpg",
         "Fig. 1. MariaDB 10.11 instalado y en ejecución (proceso mariadbd), con la base iot_planta_sebastian y su usuario.")
b.imagen("02-mariadb-secure-installation.jpg",
         "Fig. 2. mariadb-secure-installation: clave para root, sin usuarios anónimos, sin acceso remoto de root y sin la base test.")
b.texto("**phpMyAdmin:** lo descargué de la página oficial (versión 5.2.2), lo dejé en `/var/www/phpmyadmin` y en "
        "`config.inc.php` puse el host `127.0.0.1` con autenticación por cookie. NGINX pasa los .php a PHP-FPM.")
b.imagen("03-phpmyadmin-nginx.jpg",
         "Fig. 3. Archivos de phpMyAdmin, sitio de NGINX para phpMyAdmin y prueba con nginx -t y curl (HTTP 200).")
b.imagen("04-phpmyadmin-conectado-mariadb.jpg",
         "Fig. 4. phpMyAdmin conectado a MariaDB (Servidor 127.0.0.1, tipo MariaDB 10.11.14) con el usuario nodered_sebastian.")
b.texto("**Subdominio y certificado SSL en la VPS:** en la VM de Azure el subdominio `db-sebastian.172-214-154-175.sslip.io` "
        "apunta a la IP pública de la VPS. Tiene su propio sitio en NGINX que sirve phpMyAdmin, y el certificado de "
        "Let's Encrypt se sacó con certbot, que además redirige HTTP a HTTPS.")
b.codigo(dedent("""server {
    listen 80;
    server_name db-sebastian.172-214-154-175.sslip.io;
    root /usr/share/phpmyadmin;
    index index.php;
    location / { try_files $uri $uri/ =404; }
    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }
    location ~ ^/(libraries|setup|templates|vendor|sql|tmp|config)/ { deny all; }
}
# certificado SSL (Let's Encrypt) y redirección 80 -> 443:
#   sudo certbot --nginx -d db-sebastian.172-214-154-175.sslip.io --redirect"""),
         "/etc/nginx/sites-available/db-sebastian (VM)")
b.imagen("05-vm-phpmyadmin-subdominio.jpg",
         "Fig. 5. phpMyAdmin de la VM respondiendo en https://db-sebastian.172-214-154-175.sslip.io/.")
b.imagen("06-vm-certificado-ssl.jpg",
         "Fig. 6. Chrome en https://db-sebastian.172-214-154-175.sslip.io/: al hacer clic en el candado dice «La conexión es segura», o sea que el certificado SSL es válido.",
         pendiente="captura del navegador con el candado y el certificado del subdominio db-sebastian")
b.insertar()

# --- Ejercicio 2 --------------------------------------------------------------------------------
b = Bloque(parrafo_que_empieza("📝 Entrega esperada"))
b.titulo("Desarrollo del Ejercicio 2")
b.texto("Instalé `node-red-node-mysql` desde *Manage palette* y configuré el nodo MySQL con host `127.0.0.1`, puerto 3306, "
        "el usuario `nodered_sebastian` y la base `iot_planta_sebastian`. Uso ese usuario y no root, porque solo tiene "
        "permisos sobre esa base.")
b.imagen("07-nodered-nodo-mysql-config.jpg", "Fig. 7. Configuración del nodo MySQL en Node-RED.")
b.texto("El CRUD trabaja sobre la tabla `registros` (incidencias de la planta). Un nodo function arma la sentencia y la "
        "manda en `msg.topic` con los valores en `msg.payload`, usando `?` para que sea una consulta parametrizada. El nodo "
        "debug **SQL enviado a MySQL** muestra la sentencia que se ejecuta en cada caso. Las 4 operaciones se pueden "
        "lanzar con los inject o desde la botonera del ESP32 (tópico `planta/sebastian/crud/cmd`).")
b.codigo(dedent(next(l for l in (S14 / "sql" / "iot_planta.sql").read_text(encoding="utf-8").split("\n\n")
                     if "CREATE TABLE IF NOT EXISTS registros" in l)), "Tabla registros (sql/iot_planta.sql)")
b.codigo(dedent(funcion("s14sebastian_r2_prep")), "function: Preparar SQL")
b.codigo(dedent(funcion("s14sebastian_r2_sobre")), "function: UPDATE / DELETE del último")
b.imagen("08-registros-antes.jpg", "Fig. 8. Tabla registros antes de empezar (un registro de prueba).")
for n, (op, sql, detalle) in enumerate([
        ("CREATE", "INSERT INTO registros (dispositivo, operador, area, incidencia, valor) VALUES (?, ?, ?, ?, ?)",
         "se inserta el registro #2 «Prueba desde Node-RED» con valor 50."),
        ("READ", "SELECT id, operador, area, incidencia, estado, valor, ... FROM registros ORDER BY id DESC LIMIT ?",
         "Node-RED devuelve los últimos registros (los 2 que hay)."),
        ("UPDATE", "UPDATE registros SET estado = ?, valor = ? WHERE id = ?",
         "el registro #2 pasa de ABIERTA a RESUELTA y el valor de 50 a 99."),
        ("DELETE", "DELETE FROM registros WHERE id = ?",
         "se borra el registro #2 y la tabla vuelve a tener solo el registro de prueba.")]):
    b.titulo(f"{op}", tam=11)
    b.texto(f"`{sql}`: {detalle}")
    b.imagen(f"{9 + 2 * n:02d}-{op.lower()}-nodered.jpg",
             f"Fig. {9 + 2 * n}. {op} en Node-RED: a la derecha, la sentencia SQL enviada y la respuesta.")
    b.imagen(f"{10 + 2 * n:02d}-{op.lower()}-phpmyadmin.jpg",
             f"Fig. {10 + 2 * n}. Tabla registros en phpMyAdmin después del {op}.")
b.insertar()

# --- Ejercicio 3 --------------------------------------------------------------------------------
b = Bloque(parrafo_que_empieza("Acceso Denegado"))
b.titulo("Desarrollo del Ejercicio 3")
b.texto("**Base de datos:** la tabla `usuarios` tiene `id`, `usuario` y la contraseña. En vez de guardarla en texto plano, "
        "guardé su hash SHA-256 en el campo `clave_hash`. Así, si alguien ve la tabla, no ve las claves. Agregué el campo "
        "`activo` para poder bloquear a un trabajador, y la tabla `accesos` guarda cada intento.")
b.codigo(dedent(next(l for l in (S14 / "sql" / "iot_planta.sql").read_text(encoding="utf-8").split("\n\n")
                     if "CREATE TABLE IF NOT EXISTS usuarios" in l)) + "\n\n" +
         "INSERT INTO usuarios (usuario, clave_hash, nombre, activo) VALUES\n"
         "  ('admin',     SHA2('Admin2026', 256),  'Administrador', 1),\n"
         "  ('sebastian', SHA2('Planta2026', 256), 'Sebastian',     1),\n"
         "  ('visitante', SHA2('Planta2026', 256), 'Visitante',     0);   -- inactivo",
         "Tabla usuarios y credenciales de prueba")
b.imagen("17-usuarios-estructura.jpg", "Fig. 17. Estructura de la tabla usuarios en phpMyAdmin.")
b.imagen("18-usuarios-registros.jpg", "Fig. 18. Usuarios registrados: la contraseña solo aparece como hash.")
b.texto("**Hardware (ESP32):** LED verde en GPIO 27 y LED rojo en GPIO 14, cada uno con su resistencia de 220 Ω, y el "
        "servomotor en GPIO 13 alimentado con 5 V. No tenía el circuito armado, así que lo simulé en Wokwi con el mismo "
        "firmware. En el simulador el ESP32 usa un bróker MQTT público de pruebas con los mismos tópicos.")
b.imagen("19-wokwi-barrera-circuito.jpg",
         "Fig. 19. Circuito en Wokwi (LED verde, LED rojo y servo). El ESP32 se conecta y pide el usuario por el Monitor Serie.")
b.texto("**Lógica:** el ESP32 pide el usuario y la contraseña y, al pulsar Enter, publica "
        "`{\"usuario\":\"...\",\"clave\":\"...\"}` en `planta/sebastian/acceso/req`. Node-RED hace el SELECT en MariaDB, "
        "responde `PERMITIDO;nombre` o `DENEGADO;motivo` en `planta/sebastian/acceso/resp` y guarda el intento en `accesos`.")
b.codigo(dedent(funcion("s14sebastian_r3_prep")), "function: Preparar consulta (SELECT parametrizado)")
b.codigo(dedent(funcion("s14sebastian_r3_decide")), "function: Decidir acceso")
fw = (S14 / "firmware" / "reto3_acceso_esp32" / "reto3_acceso_esp32.ino").read_text(encoding="utf-8")
inicio = fw.index("void permitir(")
fin = fw.index("void pedirUsuario()")
b.codigo(fw[fw.index("const int PIN_VERDE"):fw.index("// Tiempo que")].rstrip() + "\n\n" + fw[inicio:fin].rstrip(),
         "ESP32 (firmware/reto3_acceso_esp32): pines y acciones de la barrera")
b.imagen("20-wokwi-acceso-permitido.jpg",
         "Fig. 20. Acceso correcto (sebastian / Planta2026): LED verde encendido, LED rojo apagado y servo a 90° (puerta abierta).")
b.imagen("21-wokwi-acceso-denegado.jpg",
         "Fig. 21. Acceso denegado (admin con una clave errada): LED rojo encendido, LED verde apagado y servo a 0° (puerta cerrada).")
b.imagen("22-nodered-validacion-acceso.jpg",
         "Fig. 22. Flujo del control de acceso. En debug: un acceso permitido y tres denegados (clave incorrecta, usuario inactivo y usuario inexistente).")
b.imagen("23-nodered-consulta-select.jpg", "Fig. 23. Nodo function que arma el SELECT contra la tabla usuarios.")
b.imagen("24-accesos-historial.jpg",
         "Fig. 24. Tabla accesos en phpMyAdmin: cada intento con usuario, resultado, motivo y hora, incluidos los del ESP32.")
b.insertar()

# --- Observaciones y conclusiones -------------------------------------------------------------
OBSERVACIONES = [
    "No usé root para Node-RED ni para phpMyAdmin. Creé un usuario que solo tiene permisos sobre mi base, así, si algo "
    "falla o alguien entra, no puede tocar las otras bases del servidor.",
    "En todas las consultas usé ? en lugar de pegar el texto que llega del ESP32. Con eso se evita la inyección SQL, por "
    "ejemplo si alguien escribe ' OR 1=1 como usuario.",
    "Las contraseñas no las guardé en texto plano, guardé su hash SHA2. En phpMyAdmin no se puede ver la clave real.",
    "Al ESP32 siempre le respondo «usuario o contraseña incorrectos», sin decir cuál de los dos falló. El motivo exacto "
    "solo queda en la tabla accesos para el administrador.",
    "Si Node-RED no responde en 8 segundos, el ESP32 deniega el acceso. Es mejor que la puerta quede cerrada ante una falla.",
    "Wokwi a veces tardaba en conectarse al Wi-Fi y tuve que reiniciar la simulación varias veces antes de que funcionara.",
]
CONCLUSIONES = [
    "Aprendí a instalar y asegurar MariaDB, y a administrarla desde phpMyAdmin sin tener que usar solo la consola.",
    "Publicar phpMyAdmin en un subdominio con NGINX y certificado SSL hace que la conexión vaya cifrada, lo cual es "
    "importante porque ahí se escriben usuarios y contraseñas.",
    "Con el nodo node-red-node-mysql pude hacer el CRUD completo desde Node-RED, y en phpMyAdmin comprobé que cada "
    "operación realmente cambiaba la tabla.",
    "El control de acceso me mostró cómo unir hardware y base de datos: el ESP32 solo pide los datos y muestra el "
    "resultado, y la validación se hace en el servidor.",
    "Guardar el historial de accesos sirve para saber quién intentó entrar y cuándo, algo que en una planta real es necesario.",
]


def reemplazar_lineas(titulo, items):
    tit = parrafo_que_empieza(titulo)
    el = tit._element.getnext()
    from docx.text.paragraph import Paragraph
    # el primer párrafo con texto después del título es la línea de guiones bajos
    while el is not None and not Paragraph(el, tit._parent).text.strip():
        el = el.getnext()
    linea = Paragraph(el, tit._parent)
    bl = Bloque(tit)
    for i, t in enumerate(items, 1):
        p = bl._p(sangria=0.6, despues=5)
        bl.run(p, f"{i}. {t}", tam=11)
    bl.insertar()
    linea._element.getparent().remove(linea._element)


reemplazar_lineas("OBSERVACIONES", OBSERVACIONES)
reemplazar_lineas("CONCLUSIONES", CONCLUSIONES)

doc.save(SALIDA)
pend = [f for f in ["06-vm-certificado-ssl.jpg"] if not (CAP / f).exists()]
print(f"{SALIDA.name} generado. Capturas pendientes: {', '.join(pend) if pend else 'ninguna'}")
