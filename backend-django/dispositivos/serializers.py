from rest_framework import serializers

from .models import Dispositivo, PinGPIO

# Pines físicos del conector de 40 pines que son GPIO (BCM) en Raspberry Pi 3/4/5
PIN_FISICO_A_BCM = {
    3: 2, 5: 3, 7: 4, 8: 14, 10: 15, 11: 17, 12: 18, 13: 27, 15: 22, 16: 23, 18: 24, 19: 10, 21: 9,
    22: 25, 23: 11, 24: 8, 26: 7, 27: 0, 28: 1, 29: 5, 31: 6, 32: 12, 33: 13, 35: 19, 36: 16, 37: 26,
    38: 20, 40: 21,
}


class PinGPIOSerializer(serializers.ModelSerializer):
    class Meta:
        model = PinGPIO
        fields = ['id', 'dispositivo', 'gpio_bcm', 'pin_fisico', 'nombre', 'modo', 'estado', 'descripcion', 'actualizado']
        read_only_fields = ['actualizado']
        validators = []  # la unicidad por dispositivo se valida en validate() con un mensaje claro

    def validate(self, data):
        fisico = data.get('pin_fisico', getattr(self.instance, 'pin_fisico', None))
        bcm = data.get('gpio_bcm', getattr(self.instance, 'gpio_bcm', None))
        dispositivo = data.get('dispositivo', getattr(self.instance, 'dispositivo', None))
        ocupado = (PinGPIO.objects.filter(dispositivo=dispositivo, pin_fisico=fisico)
                   | PinGPIO.objects.filter(dispositivo=dispositivo, gpio_bcm=bcm))
        if self.instance:
            ocupado = ocupado.exclude(pk=self.instance.pk)
        if ocupado.exists():
            raise serializers.ValidationError(
                {'pin_fisico': f'El pin {fisico} (GPIO{bcm}) ya está en uso: {ocupado.first().nombre}.'})
        if PIN_FISICO_A_BCM.get(fisico) != bcm:
            raise serializers.ValidationError(
                {'pin_fisico': f'El pin físico {fisico} no corresponde a GPIO{bcm}. '
                               'Es alimentación/tierra o el número BCM no coincide.'})
        return data


class AutomatizacionSerializer(serializers.Serializer):
    """Valida la automatización por presencia de una Raspberry (los GPIO deben ser pines suyos)."""

    modo = serializers.ChoiceField(choices=Dispositivo.MODOS_AUTOMATIZACION)
    pir = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=27), max_length=8)
    leds = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=27), max_length=8)
    brillo_activo = serializers.IntegerField(min_value=1, max_value=100)
    brillo_ahorro = serializers.IntegerField(min_value=0, max_value=100)
    espera_seg = serializers.IntegerField(min_value=5, max_value=1800)

    def validate(self, data):
        d = self.context['dispositivo']
        modos = {p.gpio_bcm: p.modo for p in d.pines.all()}
        for campo, modo, que in (('pir', PinGPIO.Modo.ENTRADA, 'entrada'), ('leds', PinGPIO.Modo.SALIDA, 'salida')):
            data[campo] = sorted(set(data[campo]))
            malos = [f'GPIO{b}' for b in data[campo] if modos.get(b) != modo]
            if malos:
                raise serializers.ValidationError({campo: f'{", ".join(malos)} no es un pin de {que} de esta Raspberry.'})
        if data['modo'] == 'auto' and not data['pir']:
            raise serializers.ValidationError({'pir': 'El modo automático necesita al menos un sensor PIR.'})
        if data['modo'] != 'manual' and not data['leds']:
            raise serializers.ValidationError({'leds': 'Elige qué LEDs controla la automatización.'})
        if data['brillo_ahorro'] > data['brillo_activo']:
            raise serializers.ValidationError({'brillo_ahorro': 'El brillo de ahorro no puede ser mayor que el de presencia.'})
        return data


class DispositivoSerializer(serializers.ModelSerializer):
    en_linea = serializers.BooleanField(read_only=True)
    automatizacion = serializers.SerializerMethodField()
    vinculado = serializers.BooleanField(read_only=True)
    paradero_nombre = serializers.CharField(source='paradero.nombre', read_only=True, default=None)
    pines = PinGPIOSerializer(many=True, read_only=True)

    class Meta:
        model = Dispositivo
        fields = ['id', 'nombre', 'tipo', 'paradero', 'paradero_nombre', 'en_linea', 'vinculado',
                  'codigo_vinculacion', 'codigo_expira', 'comando_pendiente', 'ultimo_latido', 'ip',
                  'version_agente', 'temperatura_cpu', 'info', 'automatizacion', 'pines', 'creado']
        read_only_fields = ['codigo_vinculacion', 'codigo_expira', 'comando_pendiente', 'ultimo_latido', 'ip',
                            'version_agente', 'temperatura_cpu', 'info', 'creado']

    def get_automatizacion(self, obj):
        return obj.config_automatizacion()


class VincularSerializer(serializers.Serializer):
    codigo = serializers.RegexField(r'^\d{6}$', error_messages={'invalid': 'El código tiene 6 dígitos.'})


class LatidoSerializer(serializers.Serializer):
    version = serializers.CharField(max_length=40, required=False, allow_blank=True)
    temperatura_cpu = serializers.FloatField(required=False, allow_null=True)
    # Lecturas de las entradas/sensores: {"4": "1", "23": "21.5C 40%"}
    pines = serializers.DictField(child=serializers.CharField(max_length=20), required=False)
    info = serializers.DictField(required=False)
