"""El agente con el servidor: latidos, errores de GPIO y configuración guardada. Corre sin Raspberry ni red."""
import json
import unittest

from apoyo import PINES_SMART, GPIOFalso, cargar_agente, config

gw = cargar_agente()


class ServidorFalso:
    """Reemplaza a gowayki_pi.http: guarda lo que manda el agente y responde lo que diga la prueba."""

    def __init__(self, respuesta=None, estado=200):
        self.estado = estado
        self.respuesta = respuesta if respuesta is not None else {'pines': PINES_SMART, 'automatizacion': config()}
        self.enviados = []

    def __call__(self, metodo, ruta, datos=None, token=None, timeout=10):
        self.enviados.append((metodo, ruta, datos, token))
        return self.estado, self.respuesta


class Base(unittest.TestCase):
    def setUp(self):
        for f in (gw.SESSION_FILE, gw.CONFIG_CACHE):
            if f.exists():
                f.unlink()
        self.gpio = GPIOFalso()
        self.servidor = ServidorFalso()
        self.http_original = gw.http
        gw.http = self.servidor
        self.agente = gw.Agente(gpio=self.gpio)
        self.sesion = {'token': 'tok', 'dispositivo': 1, 'url_pantalla': None}
        gw.guardar_sesion(self.sesion)

    def tearDown(self):
        gw.http = self.http_original


class Latido(Base):
    def test_aplica_pines_y_automatizacion_y_la_guarda_para_arrancar_sin_internet(self):
        self.agente.latido(self.sesion)
        self.assertEqual(self.agente.auto.cfg['modo'], 'auto')
        self.assertTrue(self.gpio.modos[22][2], 'los LED automáticos quedan con PWM')
        guardada = json.loads(gw.CONFIG_CACHE.read_text())
        self.assertEqual(guardada['automatizacion']['leds'], [22, 23, 24])

    def test_envia_presencia_y_lecturas_al_panel(self):
        self.agente.latido(self.sesion)  # primer latido: recibe la configuración
        self.gpio.entradas[17] = '1'
        self.agente.auto.paso()
        self.agente.latido(self.sesion)
        _, ruta, datos, token = self.servidor.enviados[-1]
        self.assertEqual((ruta, token), ('/api/kiosco/latido/', 'tok'))
        self.assertEqual(datos['pines']['17'], '1')
        self.assertTrue(datos['info']['presencia']['hay_gente'])

    def test_reporta_los_pines_que_no_pudo_usar(self):
        # gpio-monitor (u otro programa) ya tiene tomado el PIR 1
        self.gpio.ocupados[17] = "GPIO busy"
        self.agente.latido(self.sesion)
        self.agente.latido(self.sesion)
        info = self.servidor.enviados[-1][2]['info']
        self.assertIn('17', info['errores_gpio'])
        self.assertIn('busy', info['errores_gpio']['17'])
        # Cuando el pin se libera, el error desaparece del siguiente latido
        del self.gpio.ocupados[17]
        self.agente.latido(self.sesion)
        self.agente.latido(self.sesion)
        self.assertEqual(self.servidor.enviados[-1][2]['info']['errores_gpio'], {})

    def test_si_el_servidor_ya_no_la_reconoce_se_desvincula_y_borra_todo(self):
        self.agente.latido(self.sesion)
        self.servidor.estado, self.servidor.respuesta = 401, {}
        self.agente.latido(self.sesion)
        self.assertFalse(gw.SESSION_FILE.exists())
        self.assertFalse(gw.CONFIG_CACHE.exists())
        self.assertEqual(self.agente.auto.cfg['modo'], 'manual')

    def test_un_error_del_servidor_se_reintenta(self):
        self.servidor.estado = 502
        with self.assertRaises(gw.ErrorRed):
            self.agente.latido(self.sesion)


class Arranque(Base):
    def test_sin_internet_usa_la_ultima_configuracion_guardada(self):
        self.agente.latido(self.sesion)  # deja guardada la configuración
        gpio = GPIOFalso()
        nuevo = gw.Agente(gpio=gpio)  # se reinicia la Raspberry y no hay red
        self.assertTrue(nuevo.cargar_config_guardada())
        self.assertEqual(nuevo.auto.cfg['modo'], 'auto')
        self.assertIn(17, gpio.modos)

    def test_sin_vincular_no_usa_configuraciones_viejas(self):
        self.agente.latido(self.sesion)
        gw.SESSION_FILE.unlink()
        gpio = GPIOFalso()
        nuevo = gw.Agente(gpio=gpio)
        self.assertFalse(nuevo.cargar_config_guardada())
        self.assertEqual(gpio.modos, {})


if __name__ == '__main__':
    unittest.main()
