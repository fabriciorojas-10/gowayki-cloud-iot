from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from cuentas.permisos import EsAdmin

from .models import Dispositivo, EventoSensor, PinGPIO
from .serializers import AutomatizacionSerializer, DispositivoSerializer, LatidoSerializer, PIN_FISICO_A_BCM, PinGPIOSerializer, VincularSerializer


# Cableado del paradero smart: 2 sensores PIR HC-SR501 y 3 LED de 220 Ω, cada uno en su GPIO
PARADERO_SMART = [
    (17, 11, 'PIR 1 (HC-SR501)', PinGPIO.Modo.ENTRADA, 'Detecta personas en el paradero · VCC 5 V (pin 2), GND (pin 6)'),
    (27, 13, 'PIR 2 (HC-SR501)', PinGPIO.Modo.ENTRADA, 'Detecta personas sentadas · VCC 5 V (pin 2), GND (pin 6)'),
    (22, 15, 'LED 1', PinGPIO.Modo.SALIDA, 'Iluminación del paradero · 220 Ω en serie'),
    (23, 16, 'LED 2', PinGPIO.Modo.SALIDA, 'Iluminación del paradero · 220 Ω en serie'),
    (24, 18, 'LED 3', PinGPIO.Modo.SALIDA, 'Iluminación del paradero · 220 Ω en serie'),
]


class DispositivoViewSet(viewsets.ModelViewSet):
    """Pantallas de paradero (tablet o Raspberry). Solo administrador."""

    queryset = Dispositivo.objects.select_related('paradero').prefetch_related('pines')
    serializer_class = DispositivoSerializer
    permission_classes = [EsAdmin]
    filterset_fields = ['tipo', 'paradero']
    search_fields = ['nombre', 'paradero__nombre']

    @action(detail=True, methods=['post'])
    def codigo(self, request, pk=None):
        """POST /api/dispositivos/{id}/codigo/ — genera el código de vinculación de 6 dígitos."""
        d = self.get_object()
        codigo = d.generar_codigo()
        return Response({'codigo': codigo, 'expira': d.codigo_expira}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def comando(self, request, pk=None):
        """POST /api/dispositivos/{id}/comando/ {"comando": "reload|unpair|reboot"}"""
        d = self.get_object()
        comando = request.data.get('comando', '')
        if comando not in {'reload', 'unpair', 'reboot'}:
            return Response({'comando': 'Usa reload, unpair o reboot.'}, status=status.HTTP_400_BAD_REQUEST)
        if comando == 'reboot' and d.tipo != Dispositivo.Tipo.RASPBERRY:
            return Response({'comando': 'Reiniciar solo aplica a Raspberry Pi.'}, status=status.HTTP_400_BAD_REQUEST)
        d.comando_pendiente = comando
        d.save(update_fields=['comando_pendiente'])
        return Response({'ok': True, 'comando': comando})

    @action(detail=True, methods=['get', 'post'])
    def automatizacion(self, request, pk=None):
        """GET/POST /api/dispositivos/{id}/automatizacion/ — presencia (PIR) → LEDs, la ejecuta la Raspberry."""
        d = self.get_object()
        if request.method == 'GET':
            return Response(d.config_automatizacion())
        ser = AutomatizacionSerializer(data={**d.config_automatizacion(), **request.data}, context={'dispositivo': d})
        ser.is_valid(raise_exception=True)
        modo_antes = d.config_automatizacion()['modo']
        d.automatizacion = ser.validated_data
        d.save(update_fields=['automatizacion'])
        if d.config_automatizacion()['modo'] != modo_antes:
            EventoSensor.objects.create(dispositivo=d, tipo=EventoSensor.Tipo.MODO, valor=d.config_automatizacion()['modo'],
                                        origen=EventoSensor.Origen.PANEL)
        return Response(d.config_automatizacion())

    @action(detail=True)
    def eventos(self, request, pk=None):
        """GET /api/dispositivos/{id}/eventos/?limite=50 — historial de PIR y luces (más reciente primero)."""
        d = self.get_object()
        try:
            limite = max(1, min(500, int(request.query_params.get('limite', 50))))
        except ValueError:
            limite = 50
        nombres = {p.gpio_bcm: p.nombre for p in d.pines.all()}
        eventos = d.eventos.all()[:limite]
        return Response([{
            'id': e.id, 'fecha': e.creado, 'tipo': e.tipo, 'tipo_display': e.get_tipo_display(), 'gpio': e.gpio,
            'nombre': nombres.get(e.gpio, f'GPIO{e.gpio}') if e.gpio is not None else e.nombre(),
            'valor': e.valor, 'origen': e.origen,
            'descripcion': f"{nombres.get(e.gpio, f'GPIO{e.gpio}') if e.gpio is not None else e.nombre()}: {e.valor}",
        } for e in eventos])

    @action(detail=True, methods=['post'], url_path='plantilla-paradero-smart')
    def plantilla_paradero_smart(self, request, pk=None):
        """POST — reemplaza los pines por el cableado del paradero smart (2 PIR HC-SR501 + 3 LED) y activa el modo automático."""
        d = self.get_object()
        if d.tipo != Dispositivo.Tipo.RASPBERRY:
            return Response({'detail': 'La plantilla es para Raspberry Pi.'}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            d.pines.all().delete()
            for bcm, fisico, nombre, modo, desc in PARADERO_SMART:
                PinGPIO.objects.create(dispositivo=d, gpio_bcm=bcm, pin_fisico=fisico, nombre=nombre, modo=modo, descripcion=desc)
            d.automatizacion = {**Dispositivo.AUTOMATIZACION_DEFECTO, 'modo': 'auto', 'pir': [17, 27], 'leds': [22, 23, 24]}
            d.save(update_fields=['automatizacion'])
        return Response(DispositivoSerializer(d).data)

    @action(detail=False, url_path='mapa-pines')
    def mapa_pines(self, request):
        """GET /api/dispositivos/mapa-pines/ — pines físicos que son GPIO (para dibujar el conector)."""
        return Response([{'pin_fisico': f, 'gpio_bcm': b} for f, b in sorted(PIN_FISICO_A_BCM.items())])


class PinGPIOViewSet(viewsets.ModelViewSet):
    queryset = PinGPIO.objects.select_related('dispositivo')
    serializer_class = PinGPIOSerializer
    permission_classes = [EsAdmin]
    filterset_fields = ['dispositivo', 'modo']

    @action(detail=True, methods=['post'])
    def cambiar(self, request, pk=None):
        """POST /api/pines/{id}/cambiar/ {"estado": "ON|OFF"} — la Raspberry lo aplica en su próximo latido."""
        pin = self.get_object()
        estado = str(request.data.get('estado', '')).upper()
        if pin.modo != PinGPIO.Modo.SALIDA:
            return Response({'detail': 'Solo se pueden cambiar pines de salida.'}, status=status.HTTP_400_BAD_REQUEST)
        if estado not in {'ON', 'OFF'}:
            return Response({'estado': 'Usa ON u OFF.'}, status=status.HTTP_400_BAD_REQUEST)
        cambio = pin.estado != estado
        pin.estado = estado
        pin.save(update_fields=['estado', 'actualizado'])
        if cambio:
            EventoSensor.objects.create(dispositivo=pin.dispositivo, tipo=EventoSensor.Tipo.LED, gpio=pin.gpio_bcm,
                                        valor=estado, origen=EventoSensor.Origen.PANEL)
        return Response(PinGPIOSerializer(pin).data)


# ---------------------------------------------------------------- API del dispositivo

def _dispositivo_por_token(request):
    auth = request.headers.get('Authorization', '')
    if not auth.startswith('Bearer '):
        return None
    return Dispositivo.objects.filter(token_hash=Dispositivo.hash_token(auth[7:].strip())).first()


def _url_pantalla(d):
    if not d.paradero_id:
        return None
    return f'{settings.PUBLIC_URL}/paradero/{d.paradero_id}?k={d.asegurar_clave_pantalla()}'


@api_view(['POST'])
@authentication_classes([])  # el dispositivo no usa JWT: se identifica con su propio token
@permission_classes([permissions.AllowAny])
@throttle_classes([ScopedRateThrottle])
def vincular(request):
    """POST /api/kiosco/vincular/ {"codigo": "123456"} — canjea el código por un token."""
    ser = VincularSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    d = Dispositivo.objects.filter(codigo_vinculacion=ser.validated_data['codigo']).first()
    if not d or not d.codigo_expira or d.codigo_expira < timezone.now():
        return Response({'detail': 'Código inválido o vencido.'}, status=status.HTTP_404_NOT_FOUND)
    token = d.vincular()
    return Response({'token': token, 'dispositivo': d.id, 'tipo': d.tipo, 'url_pantalla': _url_pantalla(d)},
                    status=status.HTTP_201_CREATED)


vincular.cls.throttle_scope = 'vinculacion'


@api_view(['POST'])
@authentication_classes([])
@permission_classes([permissions.AllowAny])
def latido(request):
    """POST /api/kiosco/latido/ (Authorization: Bearer <token>) — estado del equipo y órdenes pendientes."""
    d = _dispositivo_por_token(request)
    if not d:
        return Response({'detail': 'Dispositivo no vinculado.'}, status=status.HTTP_401_UNAUTHORIZED)
    ser = LatidoSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    datos = ser.validated_data

    d.ultimo_latido = timezone.now()
    d.ip = request.META.get('HTTP_X_REAL_IP') or request.META.get('REMOTE_ADDR')
    d.version_agente = datos.get('version', d.version_agente)
    d.temperatura_cpu = datos.get('temperatura_cpu', d.temperatura_cpu)
    # Historial: solo lo que cambió respecto del latido anterior (PIR y brillo de las luces)
    presencia_antes = (d.info or {}).get('presencia') or {}
    presencia = dict((datos.get('info') or {}).get('presencia') or {})
    if not presencia.get('pir') and datos.get('pines'):
        # Modo manual: el agente no manda «pir»; se toman las lecturas de los PIR (pines de entrada)
        entradas = {str(p.gpio_bcm): p.estado for p in d.pines.filter(modo=PinGPIO.Modo.ENTRADA)}
        presencia['pir'] = {b: str(v) == '1' for b, v in datos['pines'].items() if str(b) in entradas}
        presencia_antes = {**presencia_antes, 'pir': presencia_antes.get('pir') or {b: v == '1' for b, v in entradas.items()}}
    EventoSensor.registrar_latido(d, presencia_antes, presencia)
    if 'info' in datos:
        d.info = datos['info']
    comando = d.comando_pendiente
    d.comando_pendiente = ''
    if comando == 'unpair':
        d.token_hash = ''
        d.clave_pantalla = ''
    d.save()

    # Las lecturas de entradas y sensores llegan desde la Raspberry
    for bcm, valor in (datos.get('pines') or {}).items():
        PinGPIO.objects.filter(dispositivo=d, gpio_bcm=int(bcm)).exclude(modo=PinGPIO.Modo.SALIDA).update(
            estado=valor[:20], actualizado=timezone.now())

    pines = list(d.pines.values('gpio_bcm', 'pin_fisico', 'nombre', 'modo', 'estado'))
    return Response({'comando': comando or None, 'url_pantalla': _url_pantalla(d), 'pines': pines,
                     'automatizacion': d.config_automatizacion()})
