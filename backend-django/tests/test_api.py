"""Pruebas de la API REST del Paradero Digital (python manage.py test tests)."""
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from cuentas.models import Usuario
from dispositivos.models import Dispositivo, EventoSensor, PinGPIO
from publicidad.models import Anuncio, Campania, EventoAnuncio, Plan
from transporte.models import Operador, Paradero, Ruta, RutaParadero
from ventas.models import Orden

TOKEN = 'token-de-prueba'


@override_settings(PAGOS_INTERNAL_TOKEN=TOKEN, PUBLIC_URL='https://paradero.test')
class BaseAPITest(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = Usuario.objects.create_user('admin', password='Clave-segura-1', rol='admin', is_staff=True)
        cls.sharon = Usuario.objects.create_user('sharon', password='Clave-segura-1', rol='integrante', subdominio='sharon')
        cls.op = Operador.objects.create(gtfs_id='a1', nombre='Bus Enace', tarifa='1.00')
        cls.p1 = Paradero.objects.create(gtfs_id='s1', nombre='Av. Goyeneche', lat=-16.40, lon=-71.53,
                                         con_pantalla=True, responsable=cls.sharon)
        cls.p2 = Paradero.objects.create(gtfs_id='s2', nombre='Av. Ejército', lat=-16.39, lon=-71.55, con_pantalla=True)
        cls.p3 = Paradero.objects.create(gtfs_id='s3', nombre='Sin pantalla', lat=-16.41, lon=-71.52)
        cls.ruta = Ruta.objects.create(gtfs_id='r1', operador=cls.op, codigo='C-3', nombre='Enace → Centro',
                                       trazado=[[-16.40, -71.53], [-16.39, -71.55]])
        RutaParadero.objects.create(ruta=cls.ruta, paradero=cls.p1, orden=1)
        RutaParadero.objects.create(ruta=cls.ruta, paradero=cls.p2, orden=2)
        cls.basico = Plan.objects.create(nombre='Básico', dias=7, max_paraderos=1, precio='49.90', prioridad=1)
        cls.defecto = Anuncio.objects.create(propietario=cls.admin, titulo='GoWayki', media_url='/static/a.svg',
                                             enlace='https://gowayki.pe', estado='aprobado', predeterminado=True)

    def setUp(self):
        cache.clear()  # los límites de intentos no se arrastran de una prueba a otra

    def login(self, user):
        self.client.force_authenticate(user)

    def registrar_empresa(self, username='cafe', ruc='20601234567'):
        r = self.client.post(reverse('registro'), {
            'username': username, 'email': f'{username}@mail.pe', 'password': 'Clave-segura-1',
            'nombre_contacto': 'Lucía', 'razon_social': 'Café SAC', 'ruc': ruc}, format='json')
        return r, Usuario.objects.filter(username=username).first()


class TransporteTests(BaseAPITest):
    def test_lista_publica_de_paraderos(self):
        r = self.client.get('/api/paraderos/?con_pantalla=true')
        self.assertEqual(r.status_code, status.HTTP_200_OK)
        self.assertEqual(r.data['count'], 2)

    def test_detalle_de_ruta_trae_paradas_en_orden(self):
        r = self.client.get(f'/api/rutas/{self.ruta.id}/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual([p['nombre'] for p in r.data['paradas']], ['Av. Goyeneche', 'Av. Ejército'])
        self.assertEqual(len(r.data['trazado']), 2)

    def test_tablero_del_paradero_con_micro_trazado_y_calles(self):
        op = Operador.objects.create(gtfs_id='a4', nombre='C4 - Unión Aqp', tarifa='1.30')
        ruta = Ruta.objects.create(
            gtfs_id='r4', operador=op, codigo='7A: Huarangal', color='#FF6900', frecuencia_min=10,
            servicio_inicio='05:00', servicio_fin='21:00',
            nombre='C-4 Bus "7A: Huarangal": Av. Salaverry → Huarangal',
            trazado=[[-16.41, -71.52], [-16.40, -71.53], [-16.39, -71.55]])
        p4 = Paradero.objects.create(gtfs_id='s4', nombre='Avenida Ejército y Calle Tacna', lat=-16.38, lon=-71.56)
        for orden, p in enumerate([self.p3, self.p1, self.p2, p4], 1):
            RutaParadero.objects.create(ruta=ruta, paradero=p, orden=orden)

        r = self.client.get(f'/api/paraderos/{self.p1.id}/tablero/?hora=08:00')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['paradero']['nombre'], 'Av. Goyeneche')
        t = next(x for x in r.data['rutas'] if x['id'] == ruta.id)
        self.assertEqual(t['micro'], '/micros/c4_union_aqp_7a_huarangal.webp')
        self.assertEqual(t['corredor']['etiqueta'], 'C-4')
        self.assertEqual((t['origen'], t['destino']), ('Av. Salaverry', 'Huarangal'))
        self.assertEqual(t['avance'], 0.5)  # el paradero está a mitad del trazado
        self.assertEqual(t['pasa_por'], ['Av. Ejército', 'Avenida Ejército', 'Calle Tacna'])
        self.assertTrue(t['en_servicio'])
        self.assertTrue(1 <= t['proxima_min'] <= 10)

        # De madrugada la ruta está fuera de horario y queda al final
        r = self.client.get(f'/api/paraderos/{self.p1.id}/tablero/?hora=23:30')
        t = next(x for x in r.data['rutas'] if x['id'] == ruta.id)
        self.assertFalse(t['en_servicio'])
        self.assertIsNone(t['proxima_min'])

    def test_catalogo_de_micros_por_empresa(self):
        from transporte import catalogo
        self.assertEqual(catalogo.clave_corredor('C10 - MegaBus'), 'C10')
        self.assertEqual(catalogo.micro_de('C10 - MegaBus', 'M'), 'c10_megabus_m')
        self.assertEqual(catalogo.micro_de('C4 - Unión Aqp', '7A: Mirador'), 'c4_union_aqp_7a_huarangal')
        self.assertEqual(catalogo.micro_de('Albotran', 'S: U. Católica'), 'albotran_sin_letra')  # micro de la empresa
        self.assertIsNone(catalogo.micro_de('C5 - EtraBus', 'Atalaya'))  # sin ilustración: silueta en la pantalla
        self.assertEqual(catalogo.corredor('Chiguata')['acento'], '#0369A1')

    def test_paraderos_cercanos(self):
        r = self.client.get('/api/paraderos/cercanos/?lat=-16.40&lon=-71.53&radio=300')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data[0]['nombre'], 'Av. Goyeneche')
        self.assertEqual(self.client.get('/api/paraderos/cercanos/').status_code, 400)

    def test_solo_admin_crea_paraderos(self):
        datos = {'gtfs_id': 'n', 'nombre': 'Nuevo', 'lat': -16.4, 'lon': -71.5}
        self.assertEqual(self.client.post('/api/paraderos/', datos).status_code, 401)
        self.login(self.sharon)
        self.assertEqual(self.client.post('/api/paraderos/', datos).status_code, 403)
        self.login(self.admin)
        self.assertEqual(self.client.post('/api/paraderos/', datos).status_code, 201)
        self.assertEqual(self.client.post('/api/paraderos/', {**datos, 'gtfs_id': 'x', 'lat': 120}).status_code, 400)

    def test_paradero_inexistente_da_404(self):
        self.assertEqual(self.client.get('/api/paraderos/999999/').status_code, 404)


class CuentasTests(BaseAPITest):
    def test_registro_de_empresa_y_token(self):
        r, u = self.registrar_empresa()
        self.assertEqual(r.status_code, 201)
        self.assertEqual(u.rol, 'empresa')
        self.assertEqual(u.empresa.ruc, '20601234567')
        t = self.client.post('/api/auth/token/', {'username': 'cafe', 'password': 'Clave-segura-1'})
        self.assertEqual(t.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {t.data["access"]}')
        self.assertEqual(self.client.get('/api/auth/yo/').data['empresa']['razon_social'], 'Café SAC')

    def test_registro_valida_ruc_y_duplicados(self):
        r, _ = self.registrar_empresa(ruc='123')
        self.assertEqual(r.status_code, 400)
        self.registrar_empresa()
        r, _ = self.registrar_empresa(username='otro')
        self.assertEqual(r.status_code, 400)
        self.assertIn('ruc', r.data)

    def test_espacio_del_integrante(self):
        r = self.client.get('/api/espacios/sharon/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['paraderos'][0]['nombre'], 'Av. Goyeneche')
        self.assertEqual(self.client.get('/api/espacios/nadie/').status_code, 404)


class PublicidadYVentasTests(BaseAPITest):
    def crear_campania(self):
        _, empresa = self.registrar_empresa()
        self.login(empresa)
        a = self.client.post('/api/anuncios/', {'titulo': 'Promo', 'media_url': 'https://cdn.pe/promo.png',
                                                'enlace': 'https://cafe.pe', 'duracion_seg': 8}, format='json')
        self.assertEqual(a.status_code, 201, a.data)
        self.assertEqual(a.data['estado'], 'pendiente')
        c = self.client.post('/api/campanias/', {'anuncio': a.data['id'], 'plan': self.basico.id,
                                                 'paraderos': [self.p2.id]}, format='json')
        self.assertEqual(c.status_code, 201, c.data)
        return empresa, a.data['id'], c.data

    def test_validaciones_del_anuncio(self):
        _, empresa = self.registrar_empresa()
        self.login(empresa)
        r = self.client.post('/api/anuncios/', {'titulo': 'x', 'media_url': 'https://youtube.com/watch?v=1.mp4',
                                                'tipo': 'video'}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.post('/api/anuncios/', {'titulo': 'x', 'media_url': 'https://cdn.pe/a.mp4'}, format='json')
        self.assertEqual(r.status_code, 400)  # es video pero se declaró imagen
        r = self.client.post('/api/anuncios/', {'titulo': 'x', 'media_url': 'https://cdn.pe/a.png', 'duracion_seg': 99},
                             format='json')
        self.assertEqual(r.status_code, 400)

    def test_no_se_aceptan_svg_subidos(self):
        _, empresa = self.registrar_empresa()
        self.login(empresa)
        svg = SimpleUploadedFile('promo.svg', b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
                                 content_type='image/svg+xml')
        r = self.client.post('/api/anuncios/', {'titulo': 'x', 'archivo': svg}, format='multipart')
        self.assertEqual(r.status_code, 400)
        self.assertIn('SVG', str(r.data))
        # Los SVG propios de la app (/static/) siguen permitidos
        self.assertEqual(self.client.post('/api/anuncios/', {'titulo': 'x', 'media_url': '/static/anuncios/a.svg'},
                                          format='json').status_code, 201)

    def test_login_limita_los_intentos(self):
        codigos = [self.client.post('/api/auth/token/', {'username': 'admin', 'password': 'mala'}).status_code
                   for _ in range(12)]
        self.assertEqual(codigos[0], 401)
        self.assertEqual(codigos[-1], 429)
        # La IP del cliente es la que agrega NGINX al final, no la que invente el navegador
        r = self.client.post('/api/auth/token/', {'username': 'admin', 'password': 'mala'},
                             HTTP_X_FORWARDED_FOR='9.9.9.9', REMOTE_ADDR='127.0.0.1')
        self.assertEqual(r.status_code, 401)
        r = self.client.post('/api/auth/token/', {'username': 'admin', 'password': 'mala'},
                             HTTP_X_FORWARDED_FOR='1.2.3.4, 9.9.9.9', REMOTE_ADDR='127.0.0.1')
        self.assertEqual(r.status_code, 401)

    def test_campania_respeta_el_plan_y_los_paraderos_con_pantalla(self):
        _, empresa = self.registrar_empresa()
        self.login(empresa)
        a = self.client.post('/api/anuncios/', {'titulo': 'P', 'media_url': 'https://cdn.pe/p.png'}, format='json')
        r = self.client.post('/api/campanias/', {'anuncio': a.data['id'], 'plan': self.basico.id,
                                                 'paraderos': [self.p1.id, self.p2.id]}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.post('/api/campanias/', {'anuncio': a.data['id'], 'plan': self.basico.id,
                                                 'paraderos': [self.p3.id]}, format='json')
        self.assertEqual(r.status_code, 400)

    def test_flujo_completo_compra_pago_aprobacion_y_playlist(self):
        empresa, anuncio_id, campania = self.crear_campania()
        codigo = campania['orden']['codigo']
        self.assertEqual(campania['orden']['monto'], '49.90')

        # Spring Boot consulta la orden y confirma el pago con el token interno
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f'/api/interno/ordenes/{codigo}/').status_code, 403)
        r = self.client.get(f'/api/interno/ordenes/{codigo}/', HTTP_X_INTERNAL_TOKEN=TOKEN)
        self.assertEqual(r.data['monto'], '49.90')
        r = self.client.post(f'/api/interno/ordenes/{codigo}/confirmar/', {
            'estado': 'pagada', 'referencia_pago': 'chr_test_1', 'comprobante': 'B001-00000007'},
            format='json', HTTP_X_INTERNAL_TOKEN=TOKEN)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(Campania.objects.get(pk=campania['id']).estado, 'pagada')  # aún falta aprobar
        r = self.client.post(f'/api/interno/ordenes/{codigo}/confirmar/', {'estado': 'pagada'},
                             format='json', HTTP_X_INTERNAL_TOKEN=TOKEN)
        self.assertEqual(r.status_code, 409)

        # Antes de aprobar no aparece en el paradero
        ids = [a['id'] for a in self.client.get(f'/api/paraderos/{self.p2.id}/playlist/').data['anuncios']]
        self.assertNotIn(anuncio_id, ids)

        # El admin aprueba y la campaña se activa sola
        self.login(self.admin)
        self.assertEqual(self.client.post(f'/api/anuncios/{anuncio_id}/aprobar/').status_code, 200)
        c = Campania.objects.get(pk=campania['id'])
        self.assertEqual(c.estado, 'activa')
        self.assertTrue(c.vigente)

        # Ahora sale primero en la lista del paradero (antes que los predeterminados), con su QR
        lista = self.client.get(f'/api/paraderos/{self.p2.id}/playlist/').data['anuncios']
        self.assertEqual(lista[0]['id'], anuncio_id)
        self.assertEqual(lista[0]['qr_url'], f'https://paradero.test/r/{anuncio_id}/?p={self.p2.id}')
        self.assertIn(self.defecto.id, [a['id'] for a in lista])

        # Métricas: impresión registrada por la pantalla y clic por el QR
        # (solo cuenta si la envía una pantalla vinculada a ese paradero, con su clave)
        evento = {'anuncio': anuncio_id, 'paradero': self.p2.id, 'tipo': 'impresion'}
        self.assertEqual(self.client.post('/api/eventos/', evento).status_code, 403)
        self.assertEqual(self.client.post('/api/eventos/', {**evento, 'clave': 'inventada'}).status_code, 403)
        pantalla = Dispositivo.objects.create(nombre='Pantalla prueba', paradero=self.p2)
        pantalla.vincular()
        self.assertEqual(self.client.post('/api/eventos/', {**evento, 'clave': pantalla.clave_pantalla}).status_code, 201)
        r = self.client.get(f'/r/{anuncio_id}/?p={self.p2.id}')
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r['Location'], 'https://cafe.pe')
        self.assertEqual(EventoAnuncio.objects.filter(anuncio_id=anuncio_id).count(), 2)

        resumen = self.client.get('/api/ventas/resumen/').data
        self.assertEqual(str(resumen['ingresos_total']), '49.90')
        self.assertEqual(resumen['campanias_activas'], 1)

    def test_empresa_solo_ve_lo_suyo(self):
        empresa, anuncio_id, _ = self.crear_campania()
        _, otra = self.registrar_empresa(username='otra', ruc='20109876543')
        self.login(otra)
        self.assertEqual(self.client.get(f'/api/anuncios/{anuncio_id}/').status_code, 404)
        self.assertEqual(self.client.get('/api/ordenes/').data['count'], 0)
        self.assertEqual(self.client.post(f'/api/anuncios/{anuncio_id}/aprobar/').status_code, 403)
        self.login(empresa)
        self.assertEqual(self.client.get('/api/ordenes/').data['count'], 1)

    def test_pago_rechazado(self):
        _, _, campania = self.crear_campania()
        self.client.force_authenticate(None)
        r = self.client.post(f'/api/interno/ordenes/{campania["orden"]["codigo"]}/confirmar/', {
            'estado': 'fallida', 'detalle_error': 'Tarjeta sin fondos'}, format='json', HTTP_X_INTERNAL_TOKEN=TOKEN)
        self.assertEqual(r.data['estado'], 'fallida')
        self.assertEqual(Campania.objects.get(pk=campania['id']).estado, 'pendiente_pago')

    def test_integrante_publica_solo_en_su_paradero(self):
        self.login(self.sharon)
        r = self.client.post('/api/anuncios/', {'titulo': 'Mi aviso', 'media_url': 'https://cdn.pe/x.png',
                                                'paraderos': [self.p2.id]}, format='json')
        self.assertEqual(r.status_code, 400)
        r = self.client.post('/api/anuncios/', {'titulo': 'Mi aviso', 'media_url': 'https://cdn.pe/x.png',
                                                'paraderos': [self.p1.id]}, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data['estado'], 'aprobado')
        ids = [a['id'] for a in self.client.get(f'/api/paraderos/{self.p1.id}/playlist/').data['anuncios']]
        self.assertIn(r.data['id'], ids)


class DispositivosTests(BaseAPITest):
    def test_vinculacion_latido_y_gpio(self):
        pi = Dispositivo.objects.create(nombre='Pi', tipo='raspberry', paradero=self.p1)
        led = PinGPIO.objects.create(dispositivo=pi, gpio_bcm=17, pin_fisico=11, nombre='LED', modo='salida')
        PinGPIO.objects.create(dispositivo=pi, gpio_bcm=4, pin_fisico=7, nombre='PIR', modo='entrada')
        self.login(self.admin)
        codigo = self.client.post(f'/api/dispositivos/{pi.id}/codigo/').data['codigo']
        self.assertEqual(len(codigo), 6)

        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/kiosco/vincular/', {'codigo': '000000'}).status_code, 404)
        r = self.client.post('/api/kiosco/vincular/', {'codigo': codigo})
        self.assertEqual(r.status_code, 201)
        token = r.data['token']
        clave = Dispositivo.objects.get(pk=r.data['dispositivo']).clave_pantalla
        self.assertTrue(clave)
        self.assertEqual(r.data['url_pantalla'], f'https://paradero.test/paradero/{self.p1.id}?k={clave}')
        self.assertEqual(self.client.post('/api/kiosco/vincular/', {'codigo': codigo}).status_code, 404)  # un solo uso

        self.login(self.admin)
        self.client.post(f'/api/pines/{led.id}/cambiar/', {'estado': 'ON'})
        self.client.post(f'/api/dispositivos/{pi.id}/comando/', {'comando': 'reload'})

        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/kiosco/latido/', {}).status_code, 401)
        r = self.client.post('/api/kiosco/latido/', {'version': '1.0', 'temperatura_cpu': 48.5, 'pines': {'4': '1'}},
                             format='json', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['comando'], 'reload')
        pines = {p['gpio_bcm']: p['estado'] for p in r.data['pines']}
        self.assertEqual(pines[17], 'ON')
        self.assertEqual(pines[4], '1')
        pi.refresh_from_db()
        self.assertTrue(pi.en_linea)
        self.assertEqual(pi.temperatura_cpu, 48.5)
        r = self.client.post('/api/kiosco/latido/', {}, format='json', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertIsNone(r.data['comando'])  # el comando se entrega una sola vez

    def test_plantilla_paradero_smart_y_automatizacion(self):
        pi = Dispositivo.objects.create(nombre='Pi', tipo='raspberry', paradero=self.p1)
        PinGPIO.objects.create(dispositivo=pi, gpio_bcm=4, pin_fisico=7, nombre='Viejo', modo='entrada')
        self.login(self.admin)
        # Por defecto: modo manual (la Raspberry se comporta como antes)
        self.assertEqual(self.client.get(f'/api/dispositivos/{pi.id}/automatizacion/').data['modo'], 'manual')

        # La plantilla reemplaza los pines por 2 PIR + 3 LED y activa el modo automático
        r = self.client.post(f'/api/dispositivos/{pi.id}/plantilla-paradero-smart/')
        self.assertEqual(r.status_code, 200)
        pines = {p['gpio_bcm']: (p['pin_fisico'], p['modo']) for p in r.data['pines']}
        self.assertEqual(pines, {17: (11, 'entrada'), 27: (13, 'entrada'), 22: (15, 'salida'),
                                 23: (16, 'salida'), 24: (18, 'salida')})
        self.assertEqual(r.data['automatizacion']['modo'], 'auto')
        self.assertEqual(r.data['automatizacion']['leds'], [22, 23, 24])

        url = f'/api/dispositivos/{pi.id}/automatizacion/'
        r = self.client.post(url, {'modo': 'ahorro', 'brillo_ahorro': 20, 'espera_seg': 45}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual((r.data['modo'], r.data['brillo_ahorro'], r.data['espera_seg'], r.data['pir']), ('ahorro', 20, 45, [17, 27]))
        # Validaciones: un PIR que no es entrada, LED que no es salida, ahorro mayor que presencia, modo inventado
        self.assertEqual(self.client.post(url, {'pir': [22]}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'leds': [17]}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'brillo_activo': 30, 'brillo_ahorro': 60}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'modo': 'fiesta'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(url, {'modo': 'auto', 'pir': []}, format='json').status_code, 400)

        # La Raspberry recibe la configuración en cada latido
        token = pi.vincular()
        self.client.force_authenticate(None)
        r = self.client.post('/api/kiosco/latido/', {'info': {'presencia': {'hay_gente': True, 'brillo': 100}}},
                             format='json', HTTP_AUTHORIZATION=f'Bearer {token}')
        self.assertEqual(r.data['automatizacion']['modo'], 'ahorro')
        pi.refresh_from_db()
        self.assertTrue(pi.info['presencia']['hay_gente'])

        # Solo el administrador (o el panel) cambia la automatización
        self.login(self.sharon)
        self.assertEqual(self.client.post(url, {'modo': 'apagado'}, format='json').status_code, 403)

    def test_pin_fisico_debe_coincidir_con_el_gpio(self):
        pi = Dispositivo.objects.create(nombre='Pi', tipo='raspberry')
        self.login(self.admin)
        r = self.client.post('/api/pines/', {'dispositivo': pi.id, 'gpio_bcm': 17, 'pin_fisico': 2, 'nombre': 'x'})
        self.assertEqual(r.status_code, 400)
        r = self.client.post('/api/pines/', {'dispositivo': pi.id, 'gpio_bcm': 17, 'pin_fisico': 11, 'nombre': 'LED'})
        self.assertEqual(r.status_code, 201)


@override_settings(PANEL_IOT_TOKEN='panel-secreto')
class HistorialSensoresTests(BaseAPITest):
    """Cada cambio de los PIR y de las luces queda guardado en la base de datos con fecha y hora."""

    def setUp(self):
        super().setUp()
        self.pi = Dispositivo.objects.create(nombre='Pi', tipo='raspberry', paradero=self.p1)
        self.client.force_authenticate(None)
        self.client.post(f'/api/dispositivos/{self.pi.id}/plantilla-paradero-smart/', HTTP_X_PANEL_TOKEN='panel-secreto')
        self.token = self.pi.vincular()

    def latido(self, pir17, pir27=False, brillo=15, gente=None):
        presencia = {'modo': 'auto', 'pir': {'17': pir17, '27': pir27}, 'brillo': brillo,
                     'hay_gente': pir17 or pir27 if gente is None else gente}
        r = self.client.post('/api/kiosco/latido/', {'info': {'presencia': presencia}}, format='json',
                             HTTP_AUTHORIZATION=f'Bearer {self.token}')
        self.assertEqual(r.status_code, 200)

    def eventos(self):
        return [(e.tipo, e.gpio, e.valor) for e in EventoSensor.objects.filter(dispositivo=self.pi).order_by('id')]

    def test_guarda_solo_los_cambios_de_pir_y_luces(self):
        self.latido(False, brillo=15)                    # estado inicial: luces en ahorro
        self.latido(True, brillo=100)                    # alguien llega
        self.latido(True, brillo=100)                    # sigue ahí: no se repite
        self.latido(False, brillo=100, gente=True)       # el PIR vuelve a quieto, la luz espera
        self.latido(False, brillo=15, gente=False)       # pasa la espera: ahorro
        self.assertEqual(self.eventos(), [
            ('luces', None, '15 %'),
            ('presencia', 17, 'movimiento'), ('luces', None, '100 %'),
            ('presencia', 17, 'quieto'),
            ('luces', None, '15 %'),
        ])
        primero = EventoSensor.objects.filter(dispositivo=self.pi).first()
        self.assertIsNotNone(primero.creado)
        self.assertEqual(primero.origen, 'raspberry')

    def test_en_modo_manual_registra_los_pir_desde_las_lecturas_de_los_pines(self):
        def latido_manual(valor):
            r = self.client.post('/api/kiosco/latido/', {'pines': {'17': valor, '27': '0'}, 'info': {'presencia': {'modo': 'manual'}}},
                                 format='json', HTTP_AUTHORIZATION=f'Bearer {self.token}')
            self.assertEqual(r.status_code, 200)
        latido_manual('0')
        latido_manual('1')
        latido_manual('1')
        latido_manual('0')
        self.assertEqual(self.eventos(), [('presencia', 17, 'movimiento'), ('presencia', 17, 'quieto')])

    def test_el_panel_registra_el_led_manual_y_el_cambio_de_modo(self):
        led = self.pi.pines.get(gpio_bcm=22)
        self.client.post(f'/api/dispositivos/{self.pi.id}/automatizacion/', {'modo': 'manual'}, format='json',
                         HTTP_X_PANEL_TOKEN='panel-secreto')
        self.client.post(f'/api/pines/{led.id}/cambiar/', {'estado': 'ON'}, HTTP_X_PANEL_TOKEN='panel-secreto')
        self.assertEqual(self.eventos()[-2:], [('modo', None, 'manual'), ('led', 22, 'ON')])
        self.assertEqual(EventoSensor.objects.last().origen, 'panel')

    def test_api_de_historial_mas_reciente_primero_y_protegida(self):
        self.latido(False)
        self.latido(True, brillo=100)
        url = f'/api/dispositivos/{self.pi.id}/eventos/'
        self.assertEqual(self.client.get(url).status_code, 401)
        r = self.client.get(url + '?limite=2', HTTP_X_PANEL_TOKEN='panel-secreto')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.data), 2)
        self.assertEqual(r.data[0]['tipo'], 'luces')
        self.assertEqual(r.data[1]['nombre'], 'PIR 1 (HC-SR501)')
        self.assertIn('fecha', r.data[0])
        self.assertEqual(r.data[1]['descripcion'], 'PIR 1 (HC-SR501): movimiento')
        self.login(self.sharon)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_el_admin_de_django_muestra_la_tabla(self):
        self.latido(True, brillo=100)
        jefe = Usuario.objects.create_superuser('jefe', password='Clave-segura-1')
        self.client.force_login(jefe)
        r = self.client.get('/admin/dispositivos/eventosensor/')
        self.assertEqual(r.status_code, 200)
        self.assertContains(r, 'movimiento')


@override_settings(PANEL_IOT_TOKEN='panel-secreto')
class PanelIoTTests(BaseAPITest):
    def test_panel_lee_dispositivos_con_su_token(self):
        Dispositivo.objects.create(nombre='Pi', tipo='raspberry', paradero=self.p1)
        self.assertEqual(self.client.get('/api/dispositivos/').status_code, 401)
        self.assertEqual(self.client.get('/api/dispositivos/', HTTP_X_PANEL_TOKEN='otro').status_code, 401)
        r = self.client.get('/api/dispositivos/', HTTP_X_PANEL_TOKEN='panel-secreto')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['count'], 1)

    @override_settings(PANEL_IOT_TOKEN='')
    def test_sin_token_configurado_queda_desactivado(self):
        self.assertEqual(self.client.get('/api/dispositivos/', HTTP_X_PANEL_TOKEN='x').status_code, 401)


class PinOcupadoTests(BaseAPITest):
    def test_pin_ocupado_da_mensaje_claro(self):
        pi = Dispositivo.objects.create(nombre='Pi', tipo='raspberry')
        PinGPIO.objects.create(dispositivo=pi, gpio_bcm=17, pin_fisico=11, nombre='LED de estado')
        self.login(self.admin)
        r = self.client.post('/api/pines/', {'dispositivo': pi.id, 'gpio_bcm': 17, 'pin_fisico': 11, 'nombre': 'Otro'})
        self.assertEqual(r.status_code, 400)
        self.assertIn('ya está en uso: LED de estado', r.data['pin_fisico'][0])
