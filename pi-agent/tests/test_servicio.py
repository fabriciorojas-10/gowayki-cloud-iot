"""gowayki-pi.service: tiene que arrancar solo al prender la Raspberry.

Un target espera (After=) a las unidades que "quiere" (WantedBy=). Si el servicio además pide
After=graphical.target, se forma un ciclo multi-user → gowayki-pi → graphical → multi-user y
systemd lo rompe descartando el arranque del agente: queda "enabled" pero nunca arranca.
"""
import configparser
import unittest
from pathlib import Path

SERVICIO = Path(__file__).resolve().parent.parent / 'gowayki-pi.service'

# Orden de los targets de arranque: cada uno va después de los anteriores
ORDEN = ['network-online.target', 'multi-user.target', 'graphical.target']


def leer():
    cfg = configparser.ConfigParser(strict=False, interpolation=None)
    cfg.optionxform = str
    cfg.read(SERVICIO)
    return cfg


class Servicio(unittest.TestCase):
    def test_arranca_en_el_encendido(self):
        self.assertIn(leer()['Install']['WantedBy'].strip(), ('multi-user.target', 'graphical.target'))

    def test_no_espera_a_un_target_que_a_su_vez_lo_espera_a_el(self):
        cfg = leer()
        quien_lo_quiere = cfg['Install']['WantedBy'].strip()
        despues_de = cfg['Unit'].get('After', '').split()
        for t in despues_de:
            if t in ORDEN and quien_lo_quiere in ORDEN:
                self.assertLess(ORDEN.index(t), ORDEN.index(quien_lo_quiere),
                                f'After={t} con WantedBy={quien_lo_quiere} forma un ciclo: el agente no arrancaría solo')

    def test_se_levanta_solo_si_se_cae(self):
        self.assertEqual(leer()['Service']['Restart'], 'always')


if __name__ == '__main__':
    unittest.main()
