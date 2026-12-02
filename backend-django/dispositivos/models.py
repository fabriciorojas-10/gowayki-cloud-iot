import hashlib
import secrets

from django.db import models
from django.utils import timezone

from transporte.models import Paradero


class Dispositivo(models.Model):
    """Pantalla del paradero: tablet (kiosco) o Raspberry Pi. Se vincula con un código de 6 dígitos."""

    class Tipo(models.TextChoices):
        KIOSCO = 'kiosco', 'Tablet / kiosco'
        RASPBERRY = 'raspberry', 'Raspberry Pi'

    class Comando(models.TextChoices):
        NINGUNO = '', 'Ninguno'
        RECARGAR = 'reload', 'Recargar pantalla'
        DESVINCULAR = 'unpair', 'Desvincular'
        REINICIAR = 'reboot', 'Reiniciar (solo Raspberry)'

    nombre = models.CharField(max_length=80)
    tipo = models.CharField(max_length=10, choices=Tipo.choices, default=Tipo.RASPBERRY)
    paradero = models.ForeignKey(Paradero, on_delete=models.SET_NULL, null=True, blank=True, related_name='dispositivos')
    codigo_vinculacion = models.CharField(max_length=6, unique=True, null=True, blank=True)
    codigo_expira = models.DateTimeField(null=True, blank=True)
    token_hash = models.CharField(max_length=64, blank=True, editable=False)
    # Va en la URL de la pantalla (?k=...) para que solo las pantallas vinculadas cuenten impresiones
    clave_pantalla = models.CharField(max_length=32, blank=True, editable=False)
    comando_pendiente = models.CharField(max_length=10, choices=Comando.choices, blank=True, default='')
    # Telemetría del último latido
    ultimo_latido = models.DateTimeField(null=True, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    version_agente = models.CharField(max_length=40, blank=True)
    temperatura_cpu = models.FloatField(null=True, blank=True)
    info = models.JSONField(default=dict, blank=True)
    # Automatización por presencia que ejecuta la propia Raspberry (sigue funcionando sin internet)
    automatizacion = models.JSONField(default=dict, blank=True)
    creado = models.DateTimeField(auto_now_add=True)

    ONLINE_SEGUNDOS = 120

    # modo: manual (cada pin desde el panel) · auto (PIR → LEDs) · encendido · ahorro · apagado
    MODOS_AUTOMATIZACION = ('manual', 'auto', 'encendido', 'ahorro', 'apagado')
    AUTOMATIZACION_DEFECTO = {'modo': 'manual', 'pir': [], 'leds': [], 'brillo_activo': 100,
                              'brillo_ahorro': 15, 'espera_seg': 30}

    def config_automatizacion(self):
        """Configuración completa (con valores por defecto) que recibe la Raspberry en cada latido."""
        return {**self.AUTOMATIZACION_DEFECTO, **(self.automatizacion or {})}

    class Meta:
        ordering = ['nombre']

    def __str__(self):
        return f'{self.nombre} ({self.get_tipo_display()})'

    @property
    def en_linea(self):
        return bool(self.ultimo_latido and (timezone.now() - self.ultimo_latido).total_seconds() < self.ONLINE_SEGUNDOS)

    @property
    def vinculado(self):
        return bool(self.token_hash)

    @staticmethod
    def hash_token(token):
        return hashlib.sha256(token.encode()).hexdigest()

    def generar_codigo(self, minutos=30):
        """Código de 6 dígitos de un solo uso para vincular la pantalla."""
        while True:
            codigo = f'{secrets.randbelow(10**6):06d}'
            if not Dispositivo.objects.filter(codigo_vinculacion=codigo).exclude(pk=self.pk).exists():
                break
        self.codigo_vinculacion = codigo
        self.codigo_expira = timezone.now() + timezone.timedelta(minutes=minutos)
        self.save(update_fields=['codigo_vinculacion', 'codigo_expira'])
        return codigo

    def vincular(self):
        """Canjea el código: devuelve el token que el dispositivo usará en cada latido."""
        token = secrets.token_urlsafe(32)
        self.token_hash = self.hash_token(token)
        self.codigo_vinculacion = None
        self.codigo_expira = None
        self.comando_pendiente = ''
        self.clave_pantalla = secrets.token_urlsafe(16)
        self.save(update_fields=['token_hash', 'codigo_vinculacion', 'codigo_expira', 'comando_pendiente', 'clave_pantalla'])
        return token

    def asegurar_clave_pantalla(self):
        """Pantallas vinculadas antes de existir la clave: se les crea en su siguiente latido."""
        if not self.clave_pantalla:
            self.clave_pantalla = secrets.token_urlsafe(16)
            self.save(update_fields=['clave_pantalla'])
        return self.clave_pantalla


class PinGPIO(models.Model):
    """Pin del conector de 40 pines de la Raspberry y lo que tiene conectado."""

    class Modo(models.TextChoices):
        SALIDA = 'salida', 'Salida (LED, buzzer, relé)'
        ENTRADA = 'entrada', 'Entrada (botón, PIR)'
        SENSOR = 'sensor', 'Sensor de datos (DHT22, etc.)'

    dispositivo = models.ForeignKey(Dispositivo, on_delete=models.CASCADE, related_name='pines')
    gpio_bcm = models.PositiveSmallIntegerField(help_text='Número GPIO (BCM)')
    pin_fisico = models.PositiveSmallIntegerField(help_text='Posición en el conector (1-40)')
    nombre = models.CharField(max_length=60)
    modo = models.CharField(max_length=8, choices=Modo.choices, default=Modo.SALIDA)
    estado = models.CharField(max_length=20, blank=True, default='OFF', help_text='ON/OFF o lectura del sensor')
    descripcion = models.CharField(max_length=160, blank=True)
    actualizado = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['dispositivo', 'pin_fisico']
        unique_together = [('dispositivo', 'gpio_bcm'), ('dispositivo', 'pin_fisico')]
        verbose_name = 'pin GPIO'
        verbose_name_plural = 'pines GPIO'

    def __str__(self):
        return f'GPIO{self.gpio_bcm} (pin {self.pin_fisico}) · {self.nombre}'


class EventoSensor(models.Model):
    """Historial de la Raspberry: cada cambio de un PIR, de las luces o del modo, con fecha y hora.

    Solo se guardan los CAMBIOS (no cada latido): así la tabla cuenta lo que pasó en el paradero sin crecer de más.
    """

    class Tipo(models.TextChoices):
        PRESENCIA = 'presencia', 'Sensor PIR'
        LUCES = 'luces', 'Brillo de las luces'
        LED = 'led', 'LED manual'
        MODO = 'modo', 'Modo de las luces'

    class Origen(models.TextChoices):
        RASPBERRY = 'raspberry', 'Raspberry Pi (latido)'
        PANEL = 'panel', 'Panel / administrador'

    dispositivo = models.ForeignKey(Dispositivo, on_delete=models.CASCADE, related_name='eventos')
    creado = models.DateTimeField('fecha y hora', auto_now_add=True, db_index=True)
    tipo = models.CharField(max_length=10, choices=Tipo.choices)
    gpio = models.PositiveSmallIntegerField('GPIO', null=True, blank=True)
    valor = models.CharField(max_length=30)
    origen = models.CharField(max_length=10, choices=Origen.choices, default=Origen.RASPBERRY)

    class Meta:
        ordering = ['-creado', '-id']
        verbose_name = 'evento de sensor o luz'
        verbose_name_plural = 'historial de sensores y luces'
        indexes = [models.Index(fields=['dispositivo', '-creado'])]

    def nombre(self):
        if self.gpio is None:
            return {'luces': 'Luces (LED 1-3)', 'modo': 'Modo de las luces'}.get(self.tipo, '')
        pin = self.dispositivo.pines.filter(gpio_bcm=self.gpio).first()
        return pin.nombre if pin else f'GPIO{self.gpio}'

    def descripcion(self):
        return f'{self.nombre()}: {self.valor}'

    def __str__(self):
        return f'{self.creado:%d/%m/%Y %H:%M:%S} · {self.dispositivo.nombre} · {self.descripcion()}'

    @classmethod
    def registrar_latido(cls, dispositivo, anterior, presencia):
        """Compara la presencia del latido con la anterior y guarda solo lo que cambió."""
        if not isinstance(presencia, dict):
            return []
        anterior = anterior if isinstance(anterior, dict) else {}
        nuevos = []
        pir_antes = anterior.get('pir') or {}
        for bcm, valor in sorted((presencia.get('pir') or {}).items(), key=lambda kv: int(kv[0])):
            if not str(bcm).isdigit():
                continue
            if bool(valor) != bool(pir_antes.get(str(bcm), False)):  # sin dato previo cuenta como «quieto»
                nuevos.append(cls(dispositivo=dispositivo, tipo=cls.Tipo.PRESENCIA, gpio=int(bcm),
                                  valor='movimiento' if valor else 'quieto'))
        brillo = presencia.get('brillo')
        if isinstance(brillo, (int, float)) and brillo != anterior.get('brillo'):
            nuevos.append(cls(dispositivo=dispositivo, tipo=cls.Tipo.LUCES, valor=f'{int(brillo)} %'))
        return cls.objects.bulk_create(nuevos) if nuevos else []
