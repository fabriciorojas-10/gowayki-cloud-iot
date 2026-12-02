"""install.sh probado en una carpeta temporal: apt-get, systemctl, id y python3 -m venv son falsos.

Lo importante: si en la Raspberry ya está el agente de /iot (main.py) o el servicio gpio-monitor,
el instalador no los pisa salvo que se pida con GOWAYKI_REEMPLAZAR=1, y entonces deja un respaldo.
"""
import os
import shutil
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

CARPETA = Path(__file__).resolve().parent.parent

FALSOS = {
    # apt-get: falla si se pide un paquete listado en $PAQUETES_FALTANTES (como pasaría en otra versión del sistema)
    'apt-get': 'for p in $PAQUETES_FALTANTES; do for a in "$@"; do [ "$a" = "$p" ] && { echo "E: Unable to locate package $p"; exit 100; }; done; done; exit 0',
    'id': '[ "$1" = "-u" ] && echo 0 || command -p id "$@"',
    'chown': 'exit 0',
    # systemctl: anota cada llamada; "list-unit-files X" responde si existe $RAIZ/unidades/X
    'systemctl': ('echo "$*" >> "$RAIZ/systemctl.log"\n'
                  'if [ "$1" = list-unit-files ]; then for u in "$@"; do\n'
                  '  [ -f "$RAIZ/unidades/$u" ] && echo "$u enabled enabled"; done; fi\nexit 0'),
    # python3 -m venv: crea un pip falso (sin red); el resto va al python3 de verdad
    'python3': ('if [ "$1" = -m ] && [ "$2" = venv ]; then d="${@: -1}"; mkdir -p "$d/bin";\n'
                '  printf "#!/bin/sh\\nexit 0\\n" > "$d/bin/pip"; chmod +x "$d/bin/pip"; exit 0; fi\n'
                'exec "$PYTHON_REAL" "$@"'),
}


class Instalador(unittest.TestCase):
    def setUp(self):
        self.raiz = Path(tempfile.mkdtemp(prefix='gowayki-instalador-'))
        bin_falsos = self.raiz / 'bin-falsos'
        bin_falsos.mkdir()
        for nombre, cuerpo in FALSOS.items():
            f = bin_falsos / nombre
            f.write_text('#!/usr/bin/env bash\n' + cuerpo + '\n')
            f.chmod(f.stat().st_mode | stat.S_IEXEC)
        self.env = {**os.environ, 'RAIZ': str(self.raiz), 'PATH': f'{bin_falsos}:{os.environ["PATH"]}',
                    'PYTHON_REAL': shutil.which('python3')}
        self.env.pop('GOWAYKI_REEMPLAZAR', None)
        self.destino = self.raiz / 'opt/gowayki-pi'
        self.conf = self.raiz / 'etc/gowayki'

    def tearDown(self):
        shutil.rmtree(self.raiz, ignore_errors=True)

    def instalar(self, **env):
        r = subprocess.run(['bash', str(CARPETA / 'install.sh')], env={**self.env, **env},
                           capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def systemctl(self):
        log = self.raiz / 'systemctl.log'
        return log.read_text() if log.exists() else ''

    def agente_de_iot(self):
        """Lo que deja el instalador de /iot (repo gowayki-iot): main.py y su agent.env con MQTT."""
        self.destino.mkdir(parents=True)
        (self.destino / 'main.py').write_text('# agente de /iot\n')
        self.conf.mkdir(parents=True)
        (self.conf / 'agent.env').write_text('API_BASE_URL=https://paradero.ejemplo\nMQTT_HOST=vm\n'
                                             'MQTT_PASSWORD=x\nMQTT_TOPIC_PREFIX=gowayki\n')
        (self.raiz / 'var/lib/gowayki').mkdir(parents=True)
        (self.raiz / 'var/lib/gowayki/session.json').write_text('{"kiosk_id": 7, "token": "de-iot"}')

    def gpio_monitor(self):
        (self.raiz / 'unidades').mkdir(exist_ok=True)
        (self.raiz / 'unidades/gpio-monitor.service').write_text('')

    # ---------------------------------------------------------------- casos

    def test_instalacion_limpia(self):
        codigo, salida = self.instalar()
        self.assertEqual(codigo, 0, salida)
        self.assertTrue((self.destino / 'gowayki_pi.py').exists())
        self.assertTrue((self.raiz / 'etc/systemd/system/gowayki-pi.service').exists())
        self.assertIn('INTERVALO=3', (self.conf / 'agent.env').read_text())
        self.assertIn('enable gowayki-pi.service', self.systemctl())
        self.assertIn('restart gowayki-pi.service', self.systemctl())

    def test_actualizar_conserva_la_configuracion(self):
        self.assertEqual(self.instalar()[0], 0)
        (self.conf / 'agent.env').write_text('API_BASE_URL=https://mi-servidor\nINTERVALO=4\n')
        codigo, salida = self.instalar()
        self.assertEqual(codigo, 0, salida)
        self.assertIn('INTERVALO=4', (self.conf / 'agent.env').read_text())

    def test_no_pisa_el_agente_de_iot(self):
        self.agente_de_iot()
        codigo, salida = self.instalar()
        self.assertNotEqual(codigo, 0)
        self.assertIn('GOWAYKI_REEMPLAZAR=1', salida)
        self.assertFalse((self.destino / 'gowayki_pi.py').exists(), 'no debe copiar nada')
        self.assertIn('MQTT_TOPIC_PREFIX', (self.conf / 'agent.env').read_text(), 'su configuración queda igual')
        self.assertNotIn('restart', self.systemctl())

    def test_no_pisa_gpio_monitor(self):
        self.gpio_monitor()
        codigo, salida = self.instalar()
        self.assertNotEqual(codigo, 0)
        self.assertIn('gpio-monitor', salida)
        self.assertNotIn('stop', self.systemctl())

    def test_reemplazar_deja_respaldo_y_detiene_lo_anterior(self):
        self.agente_de_iot()
        self.gpio_monitor()
        codigo, salida = self.instalar(GOWAYKI_REEMPLAZAR='1')
        self.assertEqual(codigo, 0, salida)
        respaldos = list(self.raiz.glob('opt/gowayki-pi.respaldo-*'))
        self.assertEqual(len(respaldos), 1, salida)
        self.assertTrue((respaldos[0] / 'main.py').exists(), 'el agente anterior queda en el respaldo')
        self.assertTrue((respaldos[0] / 'agent.env').exists())
        self.assertTrue((respaldos[0] / 'session.json').exists())
        self.assertNotIn('MQTT_TOPIC_PREFIX', (self.conf / 'agent.env').read_text(), 'queda nuestra configuración')
        self.assertFalse((self.raiz / 'var/lib/gowayki/session.json').exists(), 'su sesión no sirve aquí')
        for orden in ('stop gpio-monitor.service', 'disable gpio-monitor.service', 'restart gowayki-pi.service'):
            self.assertIn(orden, self.systemctl())
        self.assertIn('respaldo', salida.lower())

    def test_un_paquete_opcional_que_no_existe_no_detiene_la_instalacion(self):
        # Raspberry Pi OS nuevo (Trixie) puede no traer unclutter; lo esencial (gpiozero) sí
        codigo, salida = self.instalar(PAQUETES_FALTANTES='unclutter')
        self.assertEqual(codigo, 0, salida)
        self.assertTrue((self.destino / 'gowayki_pi.py').exists())
        self.assertIn('restart gowayki-pi.service', self.systemctl())

    def test_sin_gpiozero_si_se_detiene(self):
        codigo, _ = self.instalar(PAQUETES_FALTANTES='python3-gpiozero')
        self.assertNotEqual(codigo, 0, 'sin gpiozero el agente no puede manejar los pines')

    def test_reinstalar_el_nuestro_no_pide_reemplazar(self):
        self.assertEqual(self.instalar()[0], 0)
        codigo, salida = self.instalar()
        self.assertEqual(codigo, 0, salida)
        self.assertEqual(list(self.raiz.glob('opt/gowayki-pi.respaldo-*')), [])


if __name__ == '__main__':
    unittest.main()
