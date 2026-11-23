"""Reglas del paradero smart: presencia (PIR) → brillo de los LED. Corre sin Raspberry.

    python3 -m unittest discover -s pi-agent/tests -v
"""
import unittest

from apoyo import LEDS, PINES_SMART, GPIOFalso, Reloj, cargar_agente, config

gw = cargar_agente()


class Base(unittest.TestCase):
    def setUp(self):
        self.gpio = GPIOFalso()
        self.reloj = Reloj()
        self.avisos = 0
        self.pines = gw.Pines(self.gpio)
        self.auto = gw.Automatizacion(self.pines, self.avisar, reloj=self.reloj)

    def avisar(self):
        self.avisos += 1

    def aplicar(self, cfg):
        """Lo mismo que hace el agente al recibir un latido: primero la automatización, luego los pines."""
        self.auto.configurar(cfg)
        self.pines.aplicar(PINES_SMART, automaticos=self.auto.leds())

    def mover(self, pir, valor='1'):
        self.gpio.entradas[pir] = valor

    def brillo_leds(self):
        return [self.gpio.brillos.get(b) for b in LEDS]


class ModoAutomatico(Base):
    def test_sin_movimiento_desde_el_arranque_queda_en_ahorro(self):
        self.aplicar(config())
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15])
        self.assertFalse(self.auto.estado()['hay_gente'])

    def test_cualquiera_de_los_dos_pir_sube_los_tres_led(self):
        self.aplicar(config())
        for pir in (17, 27):
            with self.subTest(pir=pir):
                self.setUp()
                self.aplicar(config())
                self.mover(pir)
                self.auto.paso()
                self.assertEqual(self.brillo_leds(), [100, 100, 100])

    def test_pasa_a_ahorro_solo_cuando_se_cumple_la_espera(self):
        self.aplicar(config(espera_seg=30))
        self.mover(17)
        self.auto.paso()
        self.mover(17, '0')
        self.reloj.avanzar(29)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [100, 100, 100], 'a los 29 s todavía hay gente')
        self.reloj.avanzar(2)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15], 'a los 31 s sin movimiento pasa a ahorro')

    def test_un_movimiento_nuevo_reinicia_la_espera(self):
        self.aplicar(config(espera_seg=30))
        self.mover(17)
        self.auto.paso()
        self.mover(17, '0')
        self.reloj.avanzar(20)
        self.mover(27)  # alguien se sienta
        self.auto.paso()
        self.mover(27, '0')
        self.reloj.avanzar(20)  # 40 s desde el primero, 20 s desde el último
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [100, 100, 100])

    def test_respeta_los_brillos_configurados(self):
        self.aplicar(config(brillo_activo=80, brillo_ahorro=5))
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [5, 5, 5])
        self.mover(17)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [80, 80, 80])

    def test_ahorro_en_cero_apaga_los_led(self):
        self.aplicar(config(brillo_ahorro=0))
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [0, 0, 0])

    def test_avisa_al_agente_solo_cuando_cambia_la_presencia(self):
        self.aplicar(config())
        self.auto.paso()
        avisos_al_arrancar = self.avisos
        for _ in range(5):  # sigue vacío: no hay nada nuevo que contar
            self.auto.paso()
        self.assertEqual(self.avisos, avisos_al_arrancar)
        self.mover(17)
        self.auto.paso()
        self.assertEqual(self.avisos, avisos_al_arrancar + 1, 'llegó gente: latido inmediato')

    def test_estado_que_ve_el_panel(self):
        self.aplicar(config())
        self.mover(27)
        self.auto.paso()
        self.reloj.avanzar(4)
        self.auto.paso()
        estado = self.auto.estado()
        self.assertEqual(estado['modo'], 'auto')
        self.assertTrue(estado['hay_gente'])
        self.assertEqual(estado['brillo'], 100)
        self.assertEqual(estado['pir'], {'17': False, '27': True})
        self.assertEqual(estado['ultimo_movimiento_s'], 0, 'el PIR 2 sigue viendo a alguien')


    def test_un_pir_que_se_quita_de_la_configuracion_deja_de_contar(self):
        # Pasó en la Raspberry real: el PIR 1 quedó trabado en "movimiento", se lo quitó desde el
        # panel y los LED seguían al 100 % porque se recordaba su última lectura
        self.aplicar(config(espera_seg=10))
        self.mover(17)
        self.auto.paso()
        self.aplicar(config(pir=[27], espera_seg=10))  # el PIR 1 sigue en '1', pero ya no se usa
        self.reloj.avanzar(11)
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15])
        self.assertEqual(self.auto.estado()['pir'], {'27': False}, 'el panel ya no muestra el PIR quitado')


class ModosFijos(Base):
    def test_ignoran_los_sensores(self):
        for modo, esperado in (('encendido', 100), ('ahorro', 15), ('apagado', 0)):
            with self.subTest(modo=modo):
                self.setUp()
                self.aplicar(config(modo))
                self.mover(17)
                self.auto.paso()
                self.assertEqual(self.brillo_leds(), [esperado] * 3)
                self.mover(17, '0')
                self.reloj.avanzar(600)
                self.auto.paso()
                self.assertEqual(self.brillo_leds(), [esperado] * 3)


class ModoManual(Base):
    def test_no_toca_los_led_y_obedece_los_botones_del_panel(self):
        self.auto.configurar(config('manual'))
        pines = [dict(p) for p in PINES_SMART]
        pines[2]['estado'] = 'ON'  # LED 1 encendido desde el panel
        self.pines.aplicar(pines, automaticos=self.auto.leds())
        self.mover(17)
        self.auto.paso()
        self.assertEqual(self.gpio.llamadas_brillo, 0, 'en manual la automatización no maneja el brillo')
        self.assertEqual([self.gpio.salidas.get(b) for b in LEDS], [True, False, False])
        self.assertEqual(self.auto.estado(), {'modo': 'manual'})

    def test_volver_a_automatico_reconfigura_con_pwm_y_aplica_el_brillo_enseguida(self):
        self.aplicar(config('manual'))
        self.assertFalse(self.gpio.modos[22][2], 'en manual el LED es una salida simple')
        self.aplicar(config('auto'))
        self.assertTrue(self.gpio.modos[22][2], 'en automático el LED va con PWM')
        self.auto.paso()
        self.assertEqual(self.brillo_leds(), [15, 15, 15])


class PinesEquivocados(Base):
    def test_solo_lee_entradas_y_solo_maneja_salidas(self):
        # Por error, la configuración dice que el LED 1 es un PIR y que el PIR 1 es un LED
        self.aplicar(config(pir=[22, 27], leds=[17, 23]))
        self.gpio.entradas[22] = '1'
        self.auto.paso()
        self.assertNotIn(17, self.gpio.brillos, 'un pin de entrada nunca recibe brillo')
        self.assertFalse(self.auto.estado()['hay_gente'], 'un LED no cuenta como sensor')


if __name__ == '__main__':
    unittest.main()
