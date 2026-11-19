"""Piezas compartidas por las pruebas del agente: carga del módulo, GPIO falso y reloj falso."""
import importlib.util
import os
import sys
import tempfile
from pathlib import Path

CARPETA = Path(__file__).resolve().parent.parent  # pi-agent/


def cargar_agente():
    """Importa gowayki_pi.py sin tocar /etc ni /var: todo va a una carpeta temporal."""
    tmp = Path(tempfile.mkdtemp(prefix='gowayki-pruebas-'))
    os.environ.update({
        'CONFIG_FILE': os.devnull, 'MOCK_GPIO': '1', 'ENABLE_KIOSK': '0', 'NO_REBOOT': '1',
        'SESSION_FILE': str(tmp / 'session.json'), 'PAIR_CODE_FILE': str(tmp / 'pair.code'),
        'API_BASE_URL': 'http://servidor.prueba',
    })
    spec = importlib.util.spec_from_file_location('gowayki_pi', CARPETA / 'gowayki_pi.py')
    modulo = importlib.util.module_from_spec(spec)
    sys.modules['gowayki_pi'] = modulo
    spec.loader.exec_module(modulo)
    modulo.log = lambda *_: None  # las pruebas no necesitan los mensajes
    return modulo


class GPIOFalso:
    """Registra lo que el agente le pide a los pines; las pruebas deciden qué leen los PIR."""

    real = False

    def __init__(self):
        self.modos = {}         # bcm -> (modo, nombre, pwm)
        self.entradas = {}      # bcm -> '1' / '0'
        self.salidas = {}       # bcm -> True / False (ON/OFF)
        self.brillos = {}       # bcm -> % (último valor pedido)
        self.llamadas_brillo = 0
        self.ocupados = {}      # bcm -> mensaje de error al configurar (p. ej. otro programa usa el pin)

    def configurar(self, bcm, modo, nombre, pwm=False):
        if bcm in self.ocupados:
            raise RuntimeError(self.ocupados[bcm])
        self.modos[bcm] = (modo, nombre, pwm)

    def escribir(self, bcm, encendido):
        self.salidas[bcm] = encendido

    def brillo(self, bcm, pct):
        self.brillos[bcm] = pct
        self.llamadas_brillo += 1

    def leer(self, bcm):
        return self.entradas.get(bcm, '0')

    def liberar(self, bcm):
        self.modos.pop(bcm, None)

    def cerrar(self):
        self.modos.clear()


class Reloj:
    """Reloj que avanza solo cuando la prueba lo pide."""

    def __init__(self, t=1000.0):
        self.t = t

    def __call__(self):
        return self.t

    def avanzar(self, segundos):
        self.t += segundos


# Cableado del paradero smart: 2 PIR HC-SR501 y 3 LED (igual que la plantilla del panel)
PINES_SMART = [
    {'gpio_bcm': 17, 'pin_fisico': 11, 'nombre': 'PIR 1 (HC-SR501)', 'modo': 'entrada', 'estado': ''},
    {'gpio_bcm': 27, 'pin_fisico': 13, 'nombre': 'PIR 2 (HC-SR501)', 'modo': 'entrada', 'estado': ''},
    {'gpio_bcm': 22, 'pin_fisico': 15, 'nombre': 'LED 1', 'modo': 'salida', 'estado': 'OFF'},
    {'gpio_bcm': 23, 'pin_fisico': 16, 'nombre': 'LED 2', 'modo': 'salida', 'estado': 'OFF'},
    {'gpio_bcm': 24, 'pin_fisico': 18, 'nombre': 'LED 3', 'modo': 'salida', 'estado': 'OFF'},
]
LEDS = [22, 23, 24]


def config(modo='auto', **cambios):
    return {'modo': modo, 'pir': [17, 27], 'leds': list(LEDS), 'brillo_activo': 100,
            'brillo_ahorro': 15, 'espera_seg': 30, **cambios}
