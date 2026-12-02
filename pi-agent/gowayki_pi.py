#!/usr/bin/env python3
"""
Agente GoWayki para la Raspberry Pi del paradero.

- Se vincula con el backend Django usando el código de 6 dígitos de /etc/gowayki/pair.code.
- Cada INTERVALO segundos envía un latido con temperatura, IP, modelo, uptime y lecturas de
  las entradas/sensores; aplica el estado de los pines de salida y los comandos del panel
  (reload, reboot, unpair).
- Abre la pantalla del paradero en Chromium en modo kiosco.
- Paradero smart: lee los sensores PIR varias veces por segundo y maneja el brillo de los LEDs
  (presencia → brillo alto; vacío → ahorro). Lo hace aquí mismo, así sigue funcionando sin internet;
  el panel solo cambia la configuración (modo, brillos, tiempo de espera).

- Opcional (MQTT_HOST en agent.env): recibe órdenes de luces por MQTT con TLS y publica su estado
  (docs/demo-mqtt.md). Si no está configurado o falla, todo sigue funcionando por HTTPS.

Usa la biblioteca estándar de Python; el GPIO real usa gpiozero (+ lgpio en Bookworm), paho-mqtt solo si
se activa MQTT, y adafruit_dht para el DHT22 si está instalado. Con MOCK_GPIO=1 (o sin GPIO) simula los pines.
"""
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

VERSION = 'gowayki-pi 1.4.0'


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
# Última configuración recibida (pines + automatización): se aplica al arrancar aunque no haya internet
CONFIG_CACHE = SESSION_FILE.parent / 'config.json'
# Cada cuánto se leen los PIR (segundos)
LECTURA_PIR = float(os.environ.get('LECTURA_PIR', '0.2'))
# Cuánto dura una orden de luces recibida por MQTT antes de volver a lo que dice el panel (segundos)
MQTT_FORZADO_SEG = max(10, int(os.environ.get('MQTT_FORZADO_SEG', '120')))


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


def es_pir(nombre):
    n = nombre.lower()
    return 'pir' in n or 'sr501' in n or 'movimiento' in n or 'presencia' in n


def es_dht(nombre):
    return 'dht' in nombre.lower()


class GPIOSimulado:
    """Para probar en un PC: imprime los cambios y devuelve lecturas de ejemplo."""

    real = False

    def __init__(self):
        self.pines = {}

    def configurar(self, bcm, modo, nombre, pwm=False):
        self.pines[bcm] = {'modo': modo, 'nombre': nombre, 'valor': 'OFF', 'brillo': 0}
        log(f'[GPIO simulado] GPIO{bcm} configurado como {modo}{" (PWM)" if pwm else ""} ({nombre})')

    def escribir(self, bcm, encendido):
        p = self.pines[bcm]
        nuevo = 'ON' if encendido else 'OFF'
        if p['valor'] != nuevo:
            p['valor'] = nuevo
            log(f'[GPIO simulado] GPIO{bcm} ({p["nombre"]}) -> {nuevo}')

    def brillo(self, bcm, pct):
        p = self.pines[bcm]
        if p['brillo'] != pct:
            p['brillo'] = pct
            log(f'[GPIO simulado] GPIO{bcm} ({p["nombre"]}) -> brillo {pct} %')

    def leer(self, bcm):
        p = self.pines[bcm]
        if p['modo'] == 'sensor':
            return '22.0C 40%' if es_dht(p['nombre']) else 'simulado'
        if p['modo'] == 'entrada' and es_pir(p['nombre']):
            # Gente que llega cada minuto: el PIR 1 la ve 12 s y el PIR 2 (asientos) 6 s más tarde
            t = time.time() % 60
            return '1' if ((t < 12) if bcm % 4 == 1 else (18 <= t < 24)) else '0'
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

    def configurar(self, bcm, modo, nombre, pwm=False):
        self.liberar(bcm)
        if modo == 'salida' and pwm:
            # LED con brillo regulable (PWM por software: sirve en cualquier GPIO)
            self.dispositivos[bcm] = self.gz.PWMLED(bcm, active_high=True, initial_value=0, frequency=200)
        elif modo == 'salida':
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
        log(f'GPIO{bcm} configurado como {modo}{" con PWM" if pwm else ""} ({nombre})')

    def brillo(self, bcm, pct):
        d = self.dispositivos.get(bcm)
        if d is None:
            return
        valor = max(0, min(100, pct)) / 100
        if hasattr(d, 'frequency'):  # PWMLED
            if abs(d.value - valor) > 0.001:
                d.value = valor
        elif bool(d.value) != (valor > 0):  # salida sin PWM: encendido / apagado
            d.on() if valor > 0 else d.off()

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
        self.config = {}  # bcm -> (modo, nombre, pwm)
        self._errores = {}  # bcm -> motivo por el que no se pudo usar (se informa al panel)
        self.lock = threading.RLock()  # el hilo de la automatización usa los mismos pines

    def aplicar(self, lista, automaticos=()):
        """automaticos: GPIO de los LEDs que maneja la automatización (van con PWM y sin estado manual)."""
        with self.lock:
            self._aplicar(lista, set(automaticos))

    def _aplicar(self, lista, automaticos):
        deseado = {int(p['gpio_bcm']): p for p in lista or []}
        for bcm in list(self.config):
            if bcm not in deseado:
                self.gpio.liberar(bcm)
                del self.config[bcm]
                log(f'GPIO{bcm} liberado (ya no está en el panel)')
        for bcm in list(self._errores):
            if bcm not in deseado:
                del self._errores[bcm]
        for bcm, p in deseado.items():
            clave = (p.get('modo'), p.get('nombre', ''), p.get('modo') == 'salida' and bcm in automaticos)
            if self.config.get(bcm) != clave:
                try:
                    self.gpio.configurar(bcm, *clave)
                    self._errores.pop(bcm, None)
                    self.config[bcm] = clave
                except Exception as e:  # noqa: BLE001
                    log(f'No se pudo configurar GPIO{bcm}: {e}')
                    self._errores[bcm] = str(e)[:120] or type(e).__name__
                    continue
            if p.get('modo') == 'salida' and bcm not in automaticos:
                try:
                    self.gpio.escribir(bcm, str(p.get('estado', '')).upper() == 'ON')
                except Exception as e:  # noqa: BLE001
                    log(f'No se pudo escribir GPIO{bcm}: {e}')

    def errores(self):
        """{'17': 'GPIO busy'}: pines que no se pudieron usar en la última configuración."""
        with self.lock:
            return {str(b): m for b, m in self._errores.items()}

    def lecturas(self):
        with self.lock:
            return self._lecturas()

    def _lecturas(self):
        datos = {}
        for bcm, (modo, *_) in self.config.items():
            if modo in ('entrada', 'sensor'):
                try:
                    datos[str(bcm)] = str(self.gpio.leer(bcm))[:20]
                except Exception:  # noqa: BLE001
                    datos[str(bcm)] = 'error'
        return datos

    def cerrar(self):
        with self.lock:
            self.gpio.cerrar()
            self.config.clear()


# ----------------------------------------------------------------------------- paradero smart

class Automatizacion(threading.Thread):
    """Presencia → luces, ejecutada en la Raspberry (no depende del servidor ni de internet).

    modos: manual (no hace nada) · auto (PIR → brillo_activo; sin nadie por espera_seg → brillo_ahorro)
           · encendido (siempre brillo_activo) · ahorro (siempre brillo_ahorro) · apagado (0 %)
    """

    def __init__(self, pines, al_cambiar, reloj=time.time):
        super().__init__(daemon=True, name='automatizacion')
        self.reloj = reloj  # time.time en la Raspberry; las pruebas usan un reloj que avanzan a mano
        self.pines = pines
        self.al_cambiar = al_cambiar  # avisa al agente para mandar un latido enseguida
        self.cfg = {'modo': 'manual'}
        self.ultimo_movimiento = None
        self.hay_gente = False
        self.brillo_actual = None
        self.pir_estado = {}
        self.forzado = None  # orden recibida por MQTT: {'orden', 'hasta'}; vence sola
        self.corriendo = True

    def forzar(self, orden, segundos=None):
        """Orden por MQTT: 'encendido' | 'ahorro' | 'apagado' | 0-100 (brillo) | 'auto' (devuelve el control al panel).

        Dura `segundos` (MQTT_FORZADO_SEG, 120 por defecto) y luego vuelve sola a lo que dice el panel.
        """
        if orden == 'auto':
            self.forzado = None
        else:
            self.forzado = {'orden': orden, 'hasta': self.reloj() + (segundos or MQTT_FORZADO_SEG)}
            log(f'Orden MQTT: luces en {orden}{" %" if isinstance(orden, int) else ""}')
        self.brillo_actual = None

    def _orden_vigente(self):
        if self.forzado and self.reloj() >= self.forzado['hasta']:
            log('La orden MQTT venció: las luces vuelven a lo que dice el panel')
            self.forzado, self.brillo_actual = None, None
        return self.forzado['orden'] if self.forzado else None

    def configurar(self, cfg):
        cfg = dict(cfg or {'modo': 'manual'})
        if cfg != self.cfg:
            log(f'Automatización: modo {cfg.get("modo")} · PIR {cfg.get("pir")} · LEDs {cfg.get("leds")} · '
                f'{cfg.get("brillo_activo")} % / ahorro {cfg.get("brillo_ahorro")} % · espera {cfg.get("espera_seg")} s')
            self.cfg = cfg
            self.brillo_actual = None  # vuelve a aplicar el brillo con la nueva configuración

    def leds(self):
        if self.cfg.get('modo', 'manual') == 'manual' and not self.forzado:
            return []
        return [int(b) for b in self.cfg.get('leds') or []]

    def paso(self):
        cfg = self.cfg
        orden = self._orden_vigente()
        modo = cfg.get('modo', 'manual')
        if orden is not None:
            modo = 'fijo' if isinstance(orden, int) else orden
        if modo == 'manual':
            self.hay_gente, self.pir_estado, self.brillo_actual = False, {}, None
            return
        ahora = self.reloj()
        # Solo los PIR configurados AHORA: si uno se quita desde el panel (por ejemplo, porque quedó
        # trabado en "movimiento"), su última lectura no puede seguir contando como gente
        lecturas = {}
        with self.pines.lock:
            for bcm in cfg.get('pir') or []:
                if self.pines.config.get(int(bcm), (None,))[0] == 'entrada':
                    lecturas[int(bcm)] = self.pines.gpio.leer(int(bcm)) == '1'
        self.pir_estado = lecturas
        if any(self.pir_estado.values()):
            self.ultimo_movimiento = ahora
        espera = int(cfg.get('espera_seg') or 30)
        gente = bool(self.ultimo_movimiento and ahora - self.ultimo_movimiento < espera)
        activo, ahorro = int(cfg.get('brillo_activo', 100)), int(cfg.get('brillo_ahorro', 15))
        objetivo = {'auto': activo if gente else ahorro, 'encendido': activo, 'ahorro': ahorro,
                    'fijo': orden if isinstance(orden, int) else 0}.get(modo, 0)
        cambio = gente != self.hay_gente
        if cambio:
            self.hay_gente = gente
            if modo == 'auto':
                log(f'Presencia detectada: LEDs al {activo} %' if gente else f'Paradero vacío {espera} s: LEDs en ahorro ({ahorro} %)')
        # Se aplica en cada vuelta (no cambia nada si ya está igual): así un LED recién reconfigurado
        # con PWM toma el brillo enseguida y no queda apagado
        with self.pines.lock:
            for bcm in self.leds():
                if self.pines.config.get(bcm, (None,))[0] == 'salida':
                    self.pines.gpio.brillo(bcm, objetivo)
        if objetivo != self.brillo_actual:
            self.brillo_actual = objetivo
            cambio = True
        if cambio:  # un solo latido inmediato aunque cambien presencia y brillo a la vez
            self.al_cambiar()

    def estado(self):
        """Lo que ve el panel: va en el latido (info.presencia)."""
        modo = self.cfg.get('modo', 'manual')
        if modo == 'manual' and not self.forzado:
            return {'modo': 'manual'}
        hace = round(self.reloj() - self.ultimo_movimiento) if self.ultimo_movimiento else None
        estado = {'modo': modo, 'hay_gente': self.hay_gente, 'brillo': self.brillo_actual,
                  'pir': {str(b): v for b, v in self.pir_estado.items()}, 'ultimo_movimiento_s': hace}
        if self.forzado:
            estado['mqtt'] = {'orden': self.forzado['orden'],
                              'quedan_s': max(0, round(self.forzado['hasta'] - self.reloj()))}
        return estado

    def run(self):
        while self.corriendo:
            try:
                self.paso()
            except Exception as e:  # noqa: BLE001  — un fallo de lectura no detiene las luces
                log(f'Automatización: {e!r}')
                time.sleep(2)
            time.sleep(LECTURA_PIR)


def guardar_config(resp):
    datos = {'pines': resp.get('pines') or [], 'automatizacion': resp.get('automatizacion') or {}}
    try:
        if CONFIG_CACHE.exists() and json.loads(CONFIG_CACHE.read_text()) == datos:
            return
        CONFIG_CACHE.parent.mkdir(parents=True, exist_ok=True)
        CONFIG_CACHE.write_text(json.dumps(datos))
    except (OSError, ValueError) as e:
        log(f'No se pudo guardar la configuración local: {e}')


def cargar_config():
    try:
        return json.loads(CONFIG_CACHE.read_text())
    except (OSError, ValueError):
        return None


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

# ----------------------------------------------------------------------------- MQTT (opcional)

ORDENES_MQTT = ('encendido', 'ahorro', 'apagado', 'auto')


def interpretar_orden(payload):
    """Solo acepta un modo conocido o un brillo entero de 0 a 100; cualquier otra cosa → None."""
    if not isinstance(payload, (bytes, bytearray)) or len(payload) > 16:
        return None
    try:
        texto = payload.decode('ascii').strip().lower()
    except UnicodeDecodeError:
        return None
    if texto in ORDENES_MQTT:
        return texto
    if texto.isdigit() and 0 <= int(texto) <= 100:
        return int(texto)
    return None


class PuenteMQTT:
    """Control de las luces por MQTT con TLS (además del latido HTTPS, que sigue igual).

    Se suscribe SOLO a <base>/luces/set y publica <base>/estado (JSON, retenido) y <base>/online (1/0,
    retenido; el 0 lo publica el bróker si la Pi se desconecta de golpe: última voluntad).
    Las órdenes duran MQTT_FORZADO_SEG y luego las luces vuelven solas a lo que dice el panel.
    """

    PAUSA_ENTRE_ORDENES = 0.5  # segundos: descarta ráfagas de mensajes

    def __init__(self, auto, base, crear_cliente, reloj=time.time):
        self.auto = auto
        self.t_orden = f'{base}/luces/set'
        self.t_estado = f'{base}/estado'
        self.t_online = f'{base}/online'
        self.crear_cliente = crear_cliente
        self.reloj = reloj
        self.cliente = None
        self.ultima_orden = None
        self.ultimo_estado = None
        self.lock = threading.Lock()

    def conectar(self):
        self.cliente = self.crear_cliente()
        self.cliente.will_set(self.t_online, '0', qos=1, retain=True)
        self.cliente.on_connect = self.al_conectar
        self.cliente.on_message = self.al_mensaje
        self.cliente.connect_async(MQTT_HOST_, MQTT_PORT_, keepalive=30)
        self.cliente.loop_start()  # hilo propio de paho: reconecta solo si se cae la red

    def al_conectar(self, cliente, _datos, _flags, rc, *_):
        if (getattr(rc, 'value', rc)) != 0:
            log(f'MQTT: el bróker rechazó la conexión ({rc})')
            return
        log(f'MQTT: conectado; escucho órdenes en {self.t_orden}')
        cliente.subscribe(self.t_orden, qos=1)
        cliente.publish(self.t_online, '1', qos=1, retain=True)
        self.ultimo_estado = None
        self.publicar_estado()

    def al_mensaje(self, _cliente, _datos, msg):
        if msg.topic != self.t_orden:
            return
        ahora = self.reloj()
        if self.ultima_orden is not None and ahora - self.ultima_orden < self.PAUSA_ENTRE_ORDENES:
            log('MQTT: orden descartada (llegaron demasiado seguidas)')
            return
        orden = interpretar_orden(msg.payload)
        if orden is None:
            log(f'MQTT: orden no válida ignorada ({msg.payload[:16]!r})')
            return
        self.ultima_orden = ahora
        self.auto.forzar(orden)
        self.publicar_estado()

    def publicar_estado(self):
        if not self.cliente:
            return
        estado = json.dumps(self.auto.estado(), sort_keys=True)
        with self.lock:
            if estado == self.ultimo_estado:
                return
            self.ultimo_estado = estado
        self.cliente.publish(self.t_estado, estado, qos=0, retain=True)

    def cerrar(self):
        if self.cliente:
            self.cliente.publish(self.t_online, '0', qos=1, retain=True)
            self.cliente.disconnect()
            self.cliente.loop_stop()


MQTT_HOST_, MQTT_PORT_ = '', 8883


def crear_puente_mqtt(auto, env=None):
    """Devuelve el puente si MQTT está configurado en agent.env; si no (o falta paho-mqtt), None."""
    global MQTT_HOST_, MQTT_PORT_
    env = os.environ if env is None else env
    host, base = env.get('MQTT_HOST', '').strip(), env.get('MQTT_BASE', '').strip().strip('/')
    usuario, clave = env.get('MQTT_USER', ''), env.get('MQTT_PASS', '')
    if not host:
        return None
    if not base or '#' in base or '+' in base or not usuario or not clave:
        log('MQTT: falta MQTT_BASE (sin comodines), MQTT_USER o MQTT_PASS en agent.env; sigo solo con HTTPS')
        return None
    try:
        import paho.mqtt.client as mqtt
    except ImportError:
        log('MQTT: falta paho-mqtt (sudo apt install python3-paho-mqtt); sigo solo con HTTPS')
        return None
    MQTT_HOST_, MQTT_PORT_ = host, int(env.get('MQTT_PORT', '8883'))
    usar_tls = env.get('MQTT_TLS', '1') == '1'
    ca = env.get('MQTT_CA_FILE') or None  # vacío = CA del sistema (sirve con Let's Encrypt)

    def crear_cliente():
        cid = f'gowayki-pi-{socket.gethostname()}'
        try:
            cliente = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=cid)
        except AttributeError:  # paho-mqtt 1.x (apt de Bookworm)
            cliente = mqtt.Client(client_id=cid)
        cliente.username_pw_set(usuario, clave)
        if usar_tls:
            cliente.tls_set(ca_certs=ca)  # verifica el certificado del bróker (y su nombre)
        cliente.reconnect_delay_set(1, 60)
        return cliente

    return PuenteMQTT(auto, base, crear_cliente)


class Agente:
    def __init__(self, gpio=None):
        self.pines = Pines(gpio or crear_gpio())
        self.despertar = threading.Event()
        self.auto = Automatizacion(self.pines, self._al_cambiar)
        self.mqtt = crear_puente_mqtt(self.auto)
        self.kiosco = Kiosco()
        self.espera_red = 0
        self.ultimo_aviso_codigo = 0
        self.corriendo = True

    def _al_cambiar(self):
        self.despertar.set()  # latido HTTPS enseguida
        if self.mqtt:
            self.mqtt.publicar_estado()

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
                     'uptime_s': uptime_s(), 'gpio_real': self.pines.gpio.real, 'hostname': socket.gethostname(),
                     'presencia': self.auto.estado(), 'errores_gpio': self.pines.errores(), **wifi()},
        }
        estado, resp = http('POST', '/api/kiosco/latido/', datos, token=sesion['token'])
        if estado == 401:
            log('El servidor ya no reconoce este dispositivo: vuelvo a esperar un código')
            self.desvincular()
            return
        if estado != 200:
            raise ErrorRed(f'latido respondió {estado}')

        self.aplicar_config(resp)
        guardar_config(resp)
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

    def aplicar_config(self, datos):
        self.auto.configurar(datos.get('automatizacion'))
        self.pines.aplicar(datos.get('pines'), automaticos=self.auto.leds())

    def cargar_config_guardada(self):
        """Al arrancar: si está vinculada, aplica la última configuración (las luces funcionan sin internet)."""
        guardada = cargar_config() if cargar_sesion() else None
        if not guardada:
            return False
        log('Aplico la última configuración guardada (las luces funcionan aunque no haya internet)')
        self.aplicar_config(guardada)
        return True

    def desvincular(self):
        borrar_sesion()
        self.auto.configurar({'modo': 'manual'})
        try:
            CONFIG_CACHE.unlink()
        except OSError:
            pass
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
        self.cargar_config_guardada()
        self.auto.start()
        if self.mqtt:
            log(f'MQTT: conectando a {MQTT_HOST_}:{MQTT_PORT_}')
            self.mqtt.conectar()
        while self.corriendo:
            try:
                sesion = cargar_sesion() or self.vincular()
                if sesion:
                    self.latido(sesion)
                if self.espera_red:
                    log('✔ Conexión con el servidor restablecida')
                self.espera_red = 0
                # Espera hasta el próximo latido; si cambia la presencia, el latido sale antes
                self.despertar.wait(INTERVALO if sesion else 10)
                if self.despertar.is_set():
                    self.despertar.clear()
                    time.sleep(0.5)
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
        self.auto.corriendo = False
        if self.mqtt:
            self.mqtt.cerrar()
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
