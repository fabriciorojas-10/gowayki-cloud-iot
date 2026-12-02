"""Control de las luces por MQTT (opcional): órdenes en <base>/luces/set y estado en <base>/estado.

    python3 -m unittest discover -s pi-agent/tests -v
"""
import json
import unittest

from apoyo import LEDS, PINES_SMART, GPIOFalso, Reloj, cargar_agente, config

gw = cargar_agente()
BASE = 'gowayki/paradero/pi4'


class ClienteFalso:
    """Imita lo que el puente usa de paho-mqtt y guarda lo publicado."""

    def __init__(self):
        self.publicados = []   # (tópico, payload, qos, retain)
        self.suscritos = []
        self.testamento = None
        self.conectado = False

    def will_set(self, topico, payload, qos=0, retain=False):
        self.testamento = (topico, payload, qos, retain)

    def connect_async(self, *_a, **_k):
        pass

    def loop_start(self):
        pass

    def loop_stop(self):
        pass

    def disconnect(self):
        self.conectado = False

    def subscribe(self, topico, qos=0):
        self.suscritos.append((topico, qos))

    def publish(self, topico, payload, qos=0, retain=False):
        self.publicados.append((topico, payload, qos, retain))

    def is_connected(self):
        return self.conectado

    def ultimo(self, topico):
        for t, p, *_ in reversed(self.publicados):
            if t == topico:
                return p
        return None


class Mensaje:
    def __init__(self, topico, payload):
        self.topic = topico
        self.payload = payload if isinstance(payload, bytes) else payload.encode()


class Base(unittest.TestCase):
    def setUp(self):
        self.gpio = GPIOFalso()
        self.reloj = Reloj()
        self.pines = gw.Pines(self.gpio)
        self.auto = gw.Automatizacion(self.pines, lambda: None, reloj=self.reloj)
        self.aplicar(config(espera_seg=30))

    def aplicar(self, cfg):
        self.auto.configurar(cfg)
        self.pines.aplicar(PINES_SMART, automaticos=self.auto.leds())

    def brillo_leds(self):
        return [self.gpio.brillos.get(b) for b in LEDS]


class OrdenesValidas(unittest.TestCase):
    def test_acepta_solo_los_modos_conocidos_y_un_brillo_de_0_a_100(self):
        self.assertEqual(gw.interpretar_orden(b'encendido'), 'encendido')
        self.assertEqual(gw.interpretar_orden(b' Apagado \n'), 'apagado')
        self.assertEqual(gw.interpretar_orden(b'ahorro'), 'ahorro')
        self.assertEqual(gw.interpretar_orden(b'auto'), 'auto')
        self.assertEqual(gw.interpretar_orden(b'60'), 60)
        self.assertEqual(gw.interpretar_orden(b'0'), 0)
        self.assertEqual(gw.interpretar_orden(b'100'), 100)

    def test_rechaza_todo_lo_demas(self):
        for malo in (b'', b'101', b'-5', b'reboot', b'rm -rf /', b'{"modo":"encendido"}',
                     b'encendido' * 10, b'\xff\xfe', b'5.5'):
            with self.subTest(payload=malo):
                self.assertIsNone(gw.interpretar_orden(malo))


class OrdenForzada(Base):
    def test_encendido_sube_los_led_aunque_no_haya_nadie(self):
        self.auto.forzar('encendido')
        self.aplicar(config(espera_seg=30))
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [100, 100, 100])

    def test_un_brillo_numerico_se_aplica_tal_cual(self):
        self.auto.forzar(40)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [40, 40, 40])

    def test_apagado(self):
        self.auto.forzar('apagado')
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [0, 0, 0])

    def test_la_orden_vence_sola_y_vuelve_lo_del_panel(self):
        self.auto.forzar('encendido', segundos=120)
        self.auto.paso()
        self.reloj.avanzar(121)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15], 'sin gente, el modo auto del panel vuelve a ahorro')
        self.assertNotIn('mqtt', self.auto.estado())

    def test_auto_devuelve_el_control_al_panel_enseguida(self):
        self.auto.forzar('apagado')
        self.auto.paso()
        self.auto.forzar('auto')
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15])

    def test_funciona_aunque_el_panel_este_en_manual(self):
        self.aplicar(config('manual'))
        self.auto.forzar('encendido')
        self.aplicar(config('manual'))  # el siguiente latido no le quita los LED a la orden MQTT
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [100, 100, 100])

    def test_el_estado_dice_quien_manda_y_cuanto_falta(self):
        self.auto.forzar('ahorro', segundos=120)
        self.auto.paso()
        self.reloj.avanzar(20)
        estado = self.auto.estado()
        self.assertEqual(estado['mqtt'], {'orden': 'ahorro', 'quedan_s': 100})


class Puente(Base):
    def setUp(self):
        super().setUp()
        self.cliente = ClienteFalso()
        self.puente = gw.PuenteMQTT(self.auto, BASE, lambda: self.cliente, reloj=self.reloj)
        self.puente.conectar()
        self.cliente.conectado = True
        self.puente.al_conectar(self.cliente, None, None, 0)

    def recibir(self, payload, topico=BASE + '/luces/set'):
        self.puente.al_mensaje(self.cliente, None, Mensaje(topico, payload))

    def test_al_conectar_se_suscribe_solo_a_sus_ordenes_y_avisa_que_esta_en_linea(self):
        self.assertEqual(self.cliente.suscritos, [(BASE + '/luces/set', 1)])
        self.assertIn((BASE + '/online', '1', 1, True), self.cliente.publicados)
        self.assertEqual(self.cliente.testamento, (BASE + '/online', '0', 1, True))

    def test_una_orden_valida_mueve_los_led_y_publica_el_estado(self):
        self.recibir('encendido')
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [100, 100, 100])
        estado = json.loads(self.cliente.ultimo(BASE + '/estado'))
        self.assertEqual(estado['mqtt']['orden'], 'encendido')

    def test_una_orden_invalida_no_cambia_nada(self):
        self.recibir('reboot')
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15])
        self.assertNotIn('mqtt', self.auto.estado())

    def test_ignora_mensajes_de_otros_topicos(self):
        self.recibir('encendido', topico='gowayki/otro/luces/set')
        self.assertNotIn('mqtt', self.auto.estado())

    def test_limita_las_ordenes_seguidas(self):
        self.recibir('encendido')
        self.recibir('apagado')  # llega en el mismo instante: se descarta
        self.assertEqual(self.auto.estado()['mqtt']['orden'], 'encendido')
        self.reloj.avanzar(1)
        self.recibir('apagado')
        self.assertEqual(self.auto.estado()['mqtt']['orden'], 'apagado')

    def test_publica_el_estado_solo_si_cambio(self):
        self.puente.publicar_estado()
        antes = len(self.cliente.publicados)
        self.puente.publicar_estado()
        self.assertEqual(len(self.cliente.publicados), antes)
        self.recibir('apagado')
        self.assertGreater(len(self.cliente.publicados), antes)


class Configuracion(unittest.TestCase):
    def test_sin_mqtt_host_no_hay_puente(self):
        self.assertIsNone(gw.crear_puente_mqtt(object(), {}))

    def test_sin_base_o_sin_usuario_no_arranca(self):
        self.assertIsNone(gw.crear_puente_mqtt(object(), {'MQTT_HOST': 'x', 'MQTT_USER': 'u', 'MQTT_PASS': 'p'}))
        self.assertIsNone(gw.crear_puente_mqtt(object(), {'MQTT_HOST': 'x', 'MQTT_BASE': BASE}))

    def test_rechaza_una_base_con_comodines(self):
        for base in ('gowayki/#', 'gowayki/+/pi', '', '/'):
            with self.subTest(base=base):
                self.assertIsNone(gw.crear_puente_mqtt(object(), {
                    'MQTT_HOST': 'x', 'MQTT_USER': 'u', 'MQTT_PASS': 'p', 'MQTT_BASE': base}))


if __name__ == '__main__':
    unittest.main()
