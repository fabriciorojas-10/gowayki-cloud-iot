"""
Datos de demostración del Paradero Digital GoWayki.

    python manage.py sembrar_demo

Crea (o actualiza) el administrador, los 5 integrantes con su subdominio y su paradero,
los planes, una Raspberry Pi con sus pines, una empresa de ejemplo y los anuncios
predeterminados con enlaces. Requiere haber ejecutado antes `importar_gtfs`.
La clave de las cuentas demo se toma de DEMO_PASSWORD; si no está definida se genera una al azar
y se muestra una sola vez al terminar.
"""
import base64
import os
import secrets
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from cuentas.models import PerfilEmpresa, Usuario
from dispositivos.models import Dispositivo, PinGPIO
from publicidad.models import Anuncio, Campania, Plan
from transporte.models import Paradero
from ventas.models import Orden

INTEGRANTES = [
    ('sebastian', 'Fabricio Sebastian', 'Rojas Agüero', 'Avenida de la Marina'),
    ('nicolas', 'Nicolás', '', 'Calle Puente Grau y Calle Villalba'),
    ('leonardo', 'Leonardo', '', 'Avenida Mariscal Castilla y Avenida Independencia'),
    ('avril', 'Avril', '', 'Andrés Avelino Cáceres y Avenida Juan Vidaurrázaga'),
    ('sharon', 'Sharon', 'Trujillo Sulca', 'Avenida Goyeneche y Avenida La Salle'),
]

PLANES = [
    ('Básico', 'Ideal para probar: 1 paradero durante una semana.', 7, 1, Decimal('49.90'), 1),
    ('Estándar', 'Tres paraderos durante 15 días, aparece el doble de veces.', 15, 3, Decimal('129.90'), 2),
    ('Premium', 'Los 5 paraderos con pantalla durante 30 días, máxima frecuencia.', 30, 5, Decimal('299.90'), 3),
]

# (archivo, título, subtítulo, línea extra, enlace, color de fondo)
ANUNCIOS = [
    ('gowayki', 'Viaja con GoWayki', 'Rutas, paraderos y tiempos', 'de todo Arequipa en tu celular',
     settings.PUBLIC_URL + '/', ('#FF6B00', '#C2410C')),
    ('turismo', 'Descubre Arequipa', 'Monasterio de Santa Catalina,', 'el Colca y la Ciudad Blanca',
     'https://www.peru.travel/es/destinos/arequipa', ('#111827', '#374151')),
    ('muni', 'Arequipa ordenada', 'Servicios y trámites de la', 'Municipalidad Provincial',
     'https://www.muniarequipa.gob.pe/', ('#1D4ED8', '#1E3A8A')),
    ('seguridad', 'Sube y baja en el paradero', 'Respeta las normas de tránsito:', 'tu seguridad es primero',
     'https://www.gob.pe/mtc', ('#D97706', '#B45309')),
    ('tecsup', 'Estudia en Tecsup', 'Carreras de tecnología', 'con laboratorios reales',
     'https://www.tecsup.edu.pe/', ('#0F766E', '#115E59')),
    ('publicita', 'Tu marca aquí', 'Anuncia en los paraderos', 'digitales de Arequipa desde S/ 49.90',
     settings.PUBLIC_URL + '/registro', ('#FF6B00', '#111827')),
]


def partir(texto, max_chars=14):
    """Corta el título en líneas cortas para que entre en el ancho de la pantalla."""
    lineas, actual = [], ''
    for palabra in texto.split():
        if actual and len(actual) + 1 + len(palabra) > max_chars:
            lineas.append(actual)
            actual = palabra
        else:
            actual = f'{actual} {palabra}'.strip()
    return lineas + [actual]


def zorro_base64(tam):
    """El zorrito de GoWayki Go incrustado en el SVG (un <img> con SVG no carga imágenes externas)."""
    datos = (Path(settings.BASE_DIR) / 'static' / 'marca' / f'gowayki-go-{tam}.png').read_bytes()
    return 'data:image/png;base64,' + base64.b64encode(datos).decode()


def svg_anuncio(titulo, sub1, sub2, colores, zorro_grande=False):
    """Pieza vertical 1080x1920 con la paleta GoWayki (sin emojis, para que se vea igual en la Raspberry)."""
    c1, c2 = colores
    zorro = zorro_base64(192)
    grande = (f'<image x="600" y="1110" width="360" height="360" href="{zorro_base64(512)}" '
              f'transform="rotate(-6 780 1290)"/>' if zorro_grande else '')
    lineas = partir(titulo)
    y0 = 860 - (len(lineas) - 1) * 110
    titulo_svg = ''.join(
        f'<text x="90" y="{y0 + i * 112}" font-family="Arial, Helvetica, sans-serif" font-size="100" '
        f'font-weight="800" fill="#ffffff">{linea}</text>' for i, linea in enumerate(lineas))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs>
  <rect width="1080" height="1920" fill="url(#g)"/>
  <circle cx="930" cy="250" r="330" fill="#ffffff" opacity="0.07"/>
  <circle cx="120" cy="1650" r="420" fill="#ffffff" opacity="0.06"/>
  <image x="90" y="150" width="190" height="190" href="{zorro}"/>
  {grande}
  <text x="310" y="235" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="700" fill="#ffffff">GoWayki</text>
  <text x="310" y="290" font-family="Arial, Helvetica, sans-serif" font-size="30" fill="#FFEDD5">Paradero digital</text>
  {titulo_svg}
  <rect x="90" y="910" width="160" height="12" rx="6" fill="#FFEDD5"/>
  <text x="90" y="1040" font-family="Arial, Helvetica, sans-serif" font-size="56" fill="#ffffff">{sub1}</text>
  <text x="90" y="1120" font-family="Arial, Helvetica, sans-serif" font-size="56" fill="#ffffff">{sub2}</text>
  <rect x="90" y="1560" width="900" height="150" rx="75" fill="#ffffff"/>
  <text x="540" y="1658" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="50" font-weight="700" fill="{c2}">Escanea el código QR</text>
</svg>'''


class Command(BaseCommand):
    help = 'Crea los datos de demostración (integrantes, planes, anuncios, Raspberry, empresa de ejemplo)'

    def paradero(self, nombre):
        p = Paradero.objects.filter(nombre=nombre).annotate(n=Count('rutas')).order_by('-n').first()
        if not p:
            raise CommandError(f'No encuentro el paradero "{nombre}". Ejecuta primero: python manage.py importar_gtfs')
        return p

    def clave_demo(self):
        if not getattr(self, '_clave', None):
            self._clave = os.environ.get('DEMO_PASSWORD') or ''
            self._clave_generada = not self._clave
            if self._clave_generada:
                self._clave = secrets.token_urlsafe(12)
        return self._clave

    def usuario(self, username, **datos):
        clave = self.clave_demo()
        u, creado = Usuario.objects.update_or_create(username=username, defaults=datos)
        if creado:
            u.set_password(clave)
            u.save()
        return u

    @transaction.atomic
    def handle(self, *args, **opts):
        admin = self.usuario('admin', rol=Usuario.Rol.ADMIN, is_staff=True, is_superuser=True,
                             first_name='Administrador', last_name='GoWayki', email='admin@gowayki.pe')

        paraderos = []
        for username, nombre, apellido, nombre_paradero in INTEGRANTES:
            u = self.usuario(username, rol=Usuario.Rol.INTEGRANTE, subdominio=username, first_name=nombre,
                             last_name=apellido, email=f'{username}@gowayki.pe', is_staff=True)
            p = self.paradero(nombre_paradero)
            p.con_pantalla, p.responsable = True, u
            p.save(update_fields=['con_pantalla', 'responsable'])
            paraderos.append(p)

        for nombre, desc, dias, maxp, precio, prio in PLANES:
            Plan.objects.update_or_create(nombre=nombre, defaults={
                'descripcion': desc, 'dias': dias, 'max_paraderos': maxp, 'precio': precio, 'prioridad': prio})

        carpeta = Path(settings.BASE_DIR) / 'static' / 'anuncios'
        carpeta.mkdir(parents=True, exist_ok=True)
        for archivo, titulo, sub1, sub2, enlace, colores in ANUNCIOS:
            (carpeta / f'{archivo}.svg').write_text(
                svg_anuncio(titulo, sub1, sub2, colores, zorro_grande=archivo == 'gowayki'), encoding='utf-8')
            Anuncio.objects.update_or_create(
                propietario=admin, titulo=titulo,
                defaults={'descripcion': f'{sub1} {sub2}', 'tipo': Anuncio.Tipo.IMAGEN,
                          'media_url': f'/static/anuncios/{archivo}.svg', 'enlace': enlace, 'duracion_seg': 10,
                          'estado': Anuncio.Estado.APROBADO, 'predeterminado': True})

        # Raspberry Pi del paradero de Sharon con los pines del proyecto
        pi, _ = Dispositivo.objects.update_or_create(
            nombre='Raspberry Pi · Goyeneche', defaults={'tipo': Dispositivo.Tipo.RASPBERRY, 'paradero': paraderos[4]})
        for bcm, fisico, nombre, modo, desc in [
            (4, 7, 'Sensor PIR (presencia)', PinGPIO.Modo.ENTRADA, 'Despierta la pantalla al detectar a alguien'),
            (17, 11, 'LED de estado', PinGPIO.Modo.SALIDA, 'Encendido = paradero en línea'),
            (27, 13, 'Buzzer', PinGPIO.Modo.SALIDA, 'Aviso sonoro de bus por llegar'),
            (22, 15, 'Botón SOS / accesibilidad', PinGPIO.Modo.ENTRADA, 'Pide ayuda o activa lectura en voz alta'),
            (23, 16, 'DHT22 (temperatura/humedad)', PinGPIO.Modo.SENSOR, 'Clima que se muestra en pantalla'),
        ]:
            PinGPIO.objects.update_or_create(dispositivo=pi, gpio_bcm=bcm, defaults={
                'pin_fisico': fisico, 'nombre': nombre, 'modo': modo, 'descripcion': desc})

        # Empresa de ejemplo con una campaña pagada y activa
        empresa = self.usuario('cafemisti', rol=Usuario.Rol.EMPRESA, first_name='Lucía', last_name='Paredes',
                               email='ventas@cafemisti.pe')
        PerfilEmpresa.objects.update_or_create(usuario=empresa, defaults={
            'razon_social': 'Café El Misti S.A.C.', 'ruc': '20601234567', 'rubro': 'Cafetería',
            'sitio_web': 'https://www.peru.travel/es/destinos/arequipa'})
        (carpeta / 'cafemisti.svg').write_text(
            svg_anuncio('Café El Misti', '2x1 en café americano', 'de 7 a 9 a. m. en el Centro', ('#7C2D12', '#431407')),
            encoding='utf-8')
        anuncio, _ = Anuncio.objects.update_or_create(propietario=empresa, titulo='Café El Misti · 2x1', defaults={
            'descripcion': '2x1 en café americano de 7 a 9 a. m.', 'media_url': '/static/anuncios/cafemisti.svg',
            'enlace': 'https://www.peru.travel/es/destinos/arequipa', 'estado': Anuncio.Estado.APROBADO})
        if not anuncio.campanias.exists():
            plan = Plan.objects.get(nombre='Estándar')
            campania = Campania.objects.create(anuncio=anuncio, plan=plan)
            campania.paraderos.set(paraderos[2:5])
            Orden.objects.create(empresa=empresa, campania=campania, monto=plan.precio, estado=Orden.Estado.PAGADA,
                                 pagada_en=timezone.now(), referencia_pago='demo', comprobante='')
            campania.activar()

        self.stdout.write(self.style.SUCCESS(
            'Demo lista: admin + 5 integrantes (sebastian, nicolas, leonardo, avril, sharon), 3 planes, '
            f'{len(ANUNCIOS)} anuncios predeterminados, 1 Raspberry con 5 pines y la empresa cafemisti.'))
        if getattr(self, '_clave_generada', False):
            self.stdout.write(f'Clave de las cuentas demo nuevas (no se vuelve a mostrar): {self._clave}')
