# Sube los 5 anuncios de demostración (videos MP4) al paradero Goyeneche (id 2313).
# Se ejecuta con el manage.py de Django, como el usuario y con el entorno del servicio gowayki-django:
#   python manage.py shell -c "exec(open('/ruta/subir_anuncios_demo.py').read())"
# Los videos deben estar en la carpeta CARPETA. Se puede volver a ejecutar: no duplica anuncios.
# Para quitarlos después:  Anuncio.objects.filter(titulo__startswith='[Demo] ').delete()
import os

from django.contrib.auth import get_user_model
from django.core.files import File

from publicidad.models import Anuncio
from transporte.models import Paradero

CARPETA = os.path.expanduser('~/anuncios-demo')
PARADERO_ID = 2313

ANUNCIOS = [
    ('cafe-volcan.mp4', 'Café Volcán', '2x1 en capuchinos de 7 a 10 a. m.'),
    ('sillar-fitness.mp4', 'Sillar Fit', 'Tu primera semana gratis'),
    ('rocoto-feliz.mp4', 'El Rocoto Feliz', 'Menú arequipeño del día a S/ 15'),
    ('rueda-libre.mp4', 'Rueda Libre', 'Bicicletas por hora desde S/ 5'),
    ('academia-cumbre.mp4', 'Academia Cumbre', 'Ciclo intensivo con 20 % de descuento'),
]

paradero = Paradero.objects.get(pk=PARADERO_ID)
propietario = get_user_model().objects.filter(is_superuser=True).order_by('id').first()
assert propietario, 'No hay un superusuario para ser el propietario de los anuncios'

creados = 0
for archivo, nombre, descripcion in ANUNCIOS:
    titulo = f'[Demo] {nombre}'
    if Anuncio.objects.filter(titulo=titulo).exists():
        print(f'ya existe, lo salto: {titulo}')
        continue
    ruta = os.path.join(CARPETA, archivo)
    with open(ruta, 'rb') as f:
        a = Anuncio(propietario=propietario, titulo=titulo, descripcion=descripcion,
                    tipo=Anuncio.Tipo.VIDEO, duracion_seg=8, estado=Anuncio.Estado.APROBADO,
                    predeterminado=False)
        a.archivo.save(archivo, File(f), save=True)
    a.paraderos.add(paradero)
    creados += 1
    print(f'creado: {titulo} (id {a.id})')

# Avisa a /iot para que las tablets de ese paradero tomen la lista nueva
try:
    from publicidad.iot_sync import avisar_playlist
    avisar_playlist([PARADERO_ID])
except Exception as e:  # noqa: BLE001
    print(f'aviso a /iot no enviado ({e}); bastará con Recargar la tablet')

from publicidad.views import anuncios_del_paradero  # noqa: E402
print(f'{creados} anuncios nuevos. Lista de {paradero.nombre}:')
for x in anuncios_del_paradero(paradero):
    print(f'  - {x.titulo} ({x.tipo}, {"predeterminado" if x.predeterminado else "empresa"})')
