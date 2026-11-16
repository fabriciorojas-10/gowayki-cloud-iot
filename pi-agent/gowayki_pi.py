#!/usr/bin/env python3
"""
Agente GoWayki para la Raspberry Pi del paradero.

- Se vincula con el backend Django usando el código de 6 dígitos de /etc/gowayki/pair.code.
- Cada INTERVALO segundos envía un latido con temperatura, IP, modelo, uptime y lecturas de
  las entradas/sensores; aplica el estado de los pines de salida y los comandos del panel
  (reload, reboot, unpair).
- Abre la pantalla del paradero en Chromium en modo kiosco.

Solo usa la biblioteca estándar de Python; el GPIO real usa gpiozero (+ lgpio en Bookworm) y,
si está instalado, adafruit_dht para el DHT22. Con MOCK_GPIO=1 (o sin GPIO) simula los pines.
"""
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

VERSION = 'gowayki-pi 1.1.0'


# ----------------------------------------------------------------------------- configuración

def cargar_env(ruta):
    """Lee un archivo KEY=valor; las variables ya definidas en el entorno tienen prioridad."""
    p = Path(ruta)
    if not p.exists():
        return
    for linea in p.read_text(encoding='utf-8').splitlines():
        linea = linea.strip()
        if not linea or linea.startswith('#') or '=' not in linea:
            continue
        clave, valor = linea.split('=', 1)
        os.environ.setdefault(clave.strip(), valor.strip().strip('"').strip("'"))


cargar_env(os.environ.get('CONFIG_FILE', '/etc/gowayki/agent.env'))

API = os.environ.get('API_BASE_URL', 'https://paradero.172-214-154-175.sslip.io').rstrip('/')
INTERVALO = max(2, int(os.environ.get('INTERVALO', '5')))
ENABLE_KIOSK = os.environ.get('ENABLE_KIOSK', '1') == '1'
MOCK_GPIO = os.environ.get('MOCK_GPIO', '0') == '1'
SESSION_FILE = Path(os.environ.get('SESSION_FILE', '/var/lib/gowayki/session.json'))
PAIR_CODE_FILE = Path(os.environ.get('PAIR_CODE_FILE', '/etc/gowayki/pair.code'))
KIOSK_USER = os.environ.get('KIOSK_USER', '')


def log(msg):
    print(f'[{time.strftime("%H:%M:%S")}] {msg}', flush=True)


# ----------------------------------------------------------------------------- HTTP

class ErrorRed(Exception):
    """Sin conexión o el servidor no respondió (se reintenta)."""


def http(metodo, ruta, datos=None, token=None, timeout=10):
    cuerpo = json.dumps(datos or {}).encode()
    req = urllib.request.Request(API + ruta, data=cuerpo, method=metodo)
    req.add_header('Content-Type', 'application/json')
    req.add_header('Accept', 'application/json')
    req.add_header('User-Agent', VERSION)
    if token:
        req.add_header('Authorization', f'Bearer {token}')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b'{}')
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, socket.timeout, ConnectionError, OSError) as e:
        raise ErrorRed(str(getattr(e, 'reason', e)))


# ----------------------------------------------------------------------------- datos del equipo

def leer(ruta, por_defecto=None):
    try:
        return Path(ruta).read_text(encoding='utf-8', errors='replace').strip('\x00 \n')
    except OSError:
        return por_defecto


def temperatura_cpu():
    t = leer('/sys/class/thermal/thermal_zone0/temp')
    try:
        return round(int(t) / 1000, 1)
    except (TypeError, ValueError):
        return 45.0 if MOCK_GPIO else None  # en un PC no existe el sensor de la CPU de la Pi


def ip_local():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('1.1.1.1', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def wifi():
    """Señal de la primera interfaz Wi-Fi activa: {'wifi_dbm': -52, 'wifi_ssid': 'red'}; por cable: {'red': 'cable'}."""
    try:
        for linea in (leer('/proc/net/wireless') or '').splitlines()[2:]:
            interfaz, resto = linea.split(':', 1)
            dbm = int(float(resto.split()[2]))
            datos = {'wifi_dbm': dbm}
            try:
                ssid = subprocess.run(['iwgetid', interfaz.strip(), '-r'], capture_output=True, text=True, timeout=3).stdout.strip()
                if ssid:
                    datos['wifi_ssid'] = ssid[:32]
            except (OSError, subprocess.SubprocessError):
                pass
            return datos
    except (ValueError, IndexError):
        pass
    return {'red': 'cable'} if ip_local() else {}


def uptime_s():
    u = leer('/proc/uptime')
    try:
        return int(float(u.split()[0]))
    except (AttributeError, ValueError, IndexError):
        return None


# ----------------------------------------------------------------------------- sesión

def cargar_sesion():
    try:
        return json.loads(SESSION_FILE.read_text())
    except (OSError, ValueError):
        return None


def guardar_sesion(sesion):
    SESSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    SESSION_FILE.write_text(json.dumps(sesion))
    os.chmod(SESSION_FILE, 0o600)


def borrar_sesion():
    try:
        SESSION_FILE.unlink()
    except OSError:
        pass


def leer_codigo():
    codigo = os.environ.get('PAIR_CODE') or leer(PAIR_CODE_FILE, '')
    codigo = ''.join(ch for ch in (codigo or '') if ch.isdigit())
    return codigo if len(codigo) == 6 else None


def borrar_codigo():
    os.environ.pop('PAIR_CODE', None)
    try:
        PAIR_CODE_FILE.unlink()
    except OSError:
        pass


# ----------------------------------------------------------------------------- GPIO

def es_boton(nombre):
    n = nombre.lower()
    return any(p in n for p in ('botón', 'boton', 'button', 'sos', 'pulsador'))


def es_dht(nombre):
    return 'dht' in nombre.lower()


class GPIOSimulado:
    """Para probar en un PC: imprime los cambios y devuelve lecturas de ejemplo."""

    real = False

    def __init__(self):
        self.pines = {}

    def configurar(self, bcm, modo, nombre):
        self.pines[bcm] = {'modo': modo, 'nombre': nombre, 'valor': 'OFF'}
        log(f'[GPIO simulado] GPIO{bcm} configurado como {modo} ({nombre})')

    def escribir(self, bcm, encendido):
        p = self.pines[bcm]
        nuevo = 'ON' if encendido else 'OFF'
        if p['valor'] != nuevo:
            p['valor'] = nuevo
            log(f'[GPIO simulado] GPIO{bcm} ({p["nombre"]}) -> {nuevo}')

    def leer(self, bcm):
        p = self.pines[bcm]
        if p['modo'] == 'sensor':
            return '22.0C 40%' if es_dht(p['nombre']) else 'simulado'
        return '0'

    def liberar(self, bcm):
        self.pines.pop(bcm, None)

    def cerrar(self):
        self.pines.clear()


class GPIOReal:
    """gpiozero (con lgpio en Raspberry Pi OS Bookworm)."""

    real = True

    def __init__(self):
        import gpiozero  # noqa: F401  (falla aquí si no hay GPIO)
        self.gz = gpiozero
        self.dispositivos = {}
        self.dht = {}
        self.ultima_dht = {}

    def configurar(self, bcm, modo, nombre):
        self.liberar(bcm)
        if modo == 'salida':
            self.dispositivos[bcm] = self.gz.OutputDevice(bcm, active_high=True, initial_value=False)
        elif modo == 'entrada':
            # Botón con pull-up interno (cerrado = presionado); PIR y otros con su propia salida
            self.dispositivos[bcm] = self.gz.DigitalInputDevice(bcm, pull_up=True if es_boton(nombre) else False)
        elif es_dht(nombre):
            try:
                import adafruit_dht
                import board
                self.dht[bcm] = adafruit_dht.DHT22(getattr(board, f'D{bcm}'), use_pulseio=False)
            except Exception as e:  # noqa: BLE001
                log(f'DHT22 en GPIO{bcm} sin driver ({e}); instala adafruit-circuitpython-dht')
        log(f'GPIO{bcm} configurado como {modo} ({nombre})')

    def escribir(self, bcm, encendido):
        d = self.dispositivos.get(bcm)
        if d is not None and bool(d.value) != encendido:
            d.on() if encendido else d.off()
            log(f'GPIO{bcm} -> {"ON" if encendido else "OFF"}')

    def leer(self, bcm):
        if bcm in self.dispositivos:
            return '1' if self.dispositivos[bcm].is_active else '0'
        if bcm in self.dht:
            ahora = time.time()
            ult = self.ultima_dht.get(bcm)
            if ult and ahora - ult[0] < 3:  # el DHT22 no admite lecturas muy seguidas
                return ult[1]
            try:
                t, h = self.dht[bcm].temperature, self.dht[bcm].humidity
                lectura = f'{t:.1f}C {h:.0f}%' if t is not None and h is not None else (ult[1] if ult else 'sin-dato')
            except RuntimeError:
                lectura = ult[1] if ult else 'sin-dato'  # lecturas fallidas son normales en el DHT22
            self.ultima_dht[bcm] = (ahora, lectura)
            return lectura
        return 'sin-driver'

    def liberar(self, bcm):
        d = self.dispositivos.pop(bcm, None)
        if d is not None:
            d.close()
        s = self.dht.pop(bcm, None)
        if s is not None:
            try:
                s.exit()
            except Exception:  # noqa: BLE001
                pass

    def cerrar(self):
        for bcm in list(self.dispositivos) + list(self.dht):
            self.liberar(bcm)


def crear_gpio():
    if MOCK_GPIO:
        log('GPIO en modo simulado (MOCK_GPIO=1)')
        return GPIOSimulado()
    try:
        g = GPIOReal()
        log('GPIO real con gpiozero')
        return g
    except Exception as e:  # noqa: BLE001
        log(f'No hay GPIO disponible ({e}); uso GPIO simulado')
        return GPIOSimulado()


class Pines:
    """Mantiene los pines configurados según lo que manda el servidor."""

    def __init__(self, gpio):
        self.gpio = gpio
        self.config = {}  # bcm -> (modo, nombre)

    def aplicar(self, lista):
        deseado = {int(p['gpio_bcm']): p for p in lista or []}
        for bcm in list(self.config):
            if bcm not in deseado:
                self.gpio.liberar(bcm)
                del self.config[bcm]
                log(f'GPIO{bcm} liberado (ya no está en el panel)')
        for bcm, p in deseado.items():
            clave = (p.get('modo'), p.get('nombre', ''))
            if self.config.get(bcm) != clave:
                try:
                    self.gpio.configurar(bcm, *clave)
                    self.config[bcm] = clave
                except Exception as e:  # noqa: BLE001
                    log(f'No se pudo configurar GPIO{bcm}: {e}')
                    continue
            if p.get('modo') == 'salida':
                try:
                    self.gpio.escribir(bcm, str(p.get('estado', '')).upper() == 'ON')
                except Exception as e:  # noqa: BLE001
                    log(f'No se pudo escribir GPIO{bcm}: {e}')

    def lecturas(self):
        datos = {}
        for bcm, (modo, _) in self.config.items():
            if modo in ('entrada', 'sensor'):
                try:
                    datos[str(bcm)] = str(self.gpio.leer(bcm))[:20]
                except Exception:  # noqa: BLE001
                    datos[str(bcm)] = 'error'
        return datos

    def cerrar(self):
        self.gpio.cerrar()
        self.config.clear()


# ----------------------------------------------------------------------------- Chromium kiosco

class Kiosco:
    def __init__(self):
        self.proc = None
        self.url = None

    def _comando_base(self):
        for nombre in ('chromium-browser', 'chromium', 'google-chrome'):
            ruta = shutil.which(nombre)
            if ruta:
                return ruta
        return None

    def _usuario_escritorio(self):
        if os.geteuid() != 0:
            return None
        if KIOSK_USER:
            return KIOSK_USER
        try:  # primer usuario normal (uid 1000) = el del escritorio en Raspberry Pi OS
            import pwd
            return pwd.getpwuid(1000).pw_name
        except (KeyError, ImportError):
            return None

    def abrir(self, url):
        self.url = url
        if not ENABLE_KIOSK:
            log(f'Kiosco desactivado (ENABLE_KIOSK=0). Pantalla: {url}')
            return
        if not url:
            log('El dispositivo aún no tiene paradero asignado: no hay pantalla que abrir')
            return
        chromium = self._comando_base()
        if not chromium:
            log('No encontré Chromium; instala chromium-browser para mostrar la pantalla')
            return
        self.cerrar()
        args = [chromium, '--kiosk', '--noerrdialogs', '--disable-infobars', '--incognito',
                '--check-for-update-interval=31536000', '--autoplay-policy=no-user-gesture-required', url]
        env = dict(os.environ)
        usuario = self._usuario_escritorio()
        if usuario:
            import pwd
            uid = pwd.getpwnam(usuario).pw_uid
            runtime = f'/run/user/{uid}'
            env.update({'DISPLAY': env.get('DISPLAY', ':0'), 'XDG_RUNTIME_DIR': runtime, 'HOME': pwd.getpwnam(usuario).pw_dir})
            if Path(runtime, 'wayland-1').exists():
                env['WAYLAND_DISPLAY'] = 'wayland-1'
            elif Path(runtime, 'wayland-0').exists():
                env['WAYLAND_DISPLAY'] = 'wayland-0'
            args = ['runuser', '-u', usuario, '--'] + args
        elif 'DISPLAY' not in env and 'WAYLAND_DISPLAY' not in env:
            env['DISPLAY'] = ':0'
        try:
            self.proc = subprocess.Popen(args, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                         start_new_session=True)
            log(f'Pantalla abierta en Chromium: {url}')
        except OSError as e:
            log(f'No se pudo abrir Chromium: {e}')

    def cerrar(self):
        if self.proc and self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGTERM)
                self.proc.wait(timeout=5)
            except (OSError, subprocess.TimeoutExpired):
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except OSError:
                    pass
        self.proc = None

    def recargar(self):
        log('Recargando la pantalla del paradero')
        self.abrir(self.url)


# ----------------------------------------------------------------------------- agente

class Agente:
    def __init__(self):
        self.pines = Pines(crear_gpio())
        self.kiosco = Kiosco()
        self.espera_red = 0
        self.ultimo_aviso_codigo = 0
        self.corriendo = True

    def vincular(self):
        codigo = leer_codigo()
        if not codigo:
            if time.time() - self.ultimo_aviso_codigo > 60:
                log(f'Esperando código de vinculación en {PAIR_CODE_FILE} '
                    '(genéralo en el panel IoT → pestaña Raspberry Pi)')
                self.ultimo_aviso_codigo = time.time()
            return None
        log(f'Vinculando con el código {codigo} ...')
        estado, datos = http('POST', '/api/kiosco/vincular/', {'codigo': codigo})
        if estado == 201:
            sesion = {'token': datos['token'], 'dispositivo': datos['dispositivo'], 'url_pantalla': datos.get('url_pantalla')}
            guardar_sesion(sesion)
            borrar_codigo()
            log(f'✔ Vinculada como dispositivo {sesion["dispositivo"]}')
            return sesion
        if estado == 429:
            log('Demasiados intentos de vinculación; espero un minuto')
            time.sleep(60)
        else:
            log(f'✖ Código rechazado ({estado}): {datos.get("detail", datos)}. Genera uno nuevo en el panel.')
            borrar_codigo()
        return None

    def latido(self, sesion):
        datos = {
            'version': VERSION,
            'temperatura_cpu': temperatura_cpu(),
            'pines': self.pines.lecturas(),
            'info': {'ip': ip_local(), 'modelo': leer('/proc/device-tree/model', socket.gethostname()),
                     'uptime_s': uptime_s(), 'gpio_real': self.pines.gpio.real, 'hostname': socket.gethostname(), **wifi()},
        }
        estado, resp = http('POST', '/api/kiosco/latido/', datos, token=sesion['token'])
        if estado == 401:
            log('El servidor ya no reconoce este dispositivo: vuelvo a esperar un código')
            self.desvincular()
            return
        if estado != 200:
            raise ErrorRed(f'latido respondió {estado}')

        self.pines.aplicar(resp.get('pines'))
        url = resp.get('url_pantalla')
        if url != sesion.get('url_pantalla') or self.kiosco.url is None:  # primera vez o cambió de paradero
            sesion['url_pantalla'] = url
            guardar_sesion(sesion)
            self.kiosco.abrir(url)
        comando = resp.get('comando')
        if comando:
            log(f'Comando recibido: {comando}')
            if comando == 'reload':
                self.kiosco.recargar()
            elif comando == 'unpair':
                self.desvincular()
            elif comando == 'reboot':
                self.reiniciar()

    def desvincular(self):
        borrar_sesion()
        self.kiosco.cerrar()
        self.kiosco.url = None
        self.pines.cerrar()
        log('Dispositivo desvinculado')

    def reiniciar(self):
        log('Reiniciando la Raspberry Pi ...')
        self.pines.cerrar()
        comando = ['systemctl', 'reboot'] if os.geteuid() == 0 else ['sudo', 'reboot']
        if os.environ.get('NO_REBOOT') == '1':
            log(f'(NO_REBOOT=1: no ejecuto {" ".join(comando)})')
            return
        subprocess.run(comando, check=False)

    def ejecutar(self):
        log(f'{VERSION} · servidor {API} · latido cada {INTERVALO} s')
        while self.corriendo:
            try:
                sesion = cargar_sesion() or self.vincular()
                if sesion:
                    self.latido(sesion)
                if self.espera_red:
                    log('✔ Conexión con el servidor restablecida')
                self.espera_red = 0
                time.sleep(INTERVALO if sesion else 10)
            except ErrorRed as e:
                self.espera_red = min(60, max(5, self.espera_red * 2))
                log(f'Sin conexión con el servidor ({e}); reintento en {self.espera_red} s')
                time.sleep(self.espera_red)
            except Exception as e:  # noqa: BLE001  — el agente nunca se cae
                log(f'Error inesperado: {e!r}; sigo en 10 s')
                time.sleep(10)

    def detener(self, *_):
        log('Deteniendo el agente')
        self.corriendo = False
        self.kiosco.cerrar()
        self.pines.cerrar()
        sys.exit(0)


def main():
    agente = Agente()
    signal.signal(signal.SIGTERM, agente.detener)
    signal.signal(signal.SIGINT, agente.detener)
    agente.ejecutar()


if __name__ == '__main__':
    main()
