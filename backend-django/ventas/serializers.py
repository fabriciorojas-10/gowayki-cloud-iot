from rest_framework import serializers

from .models import Orden


class OrdenSerializer(serializers.ModelSerializer):
    empresa_nombre = serializers.SerializerMethodField()
    campania_id = serializers.IntegerField(source='campania.id', read_only=True)
    plan = serializers.CharField(source='campania.plan.nombre', read_only=True)
    anuncio = serializers.CharField(source='campania.anuncio.titulo', read_only=True)
    campania_estado = serializers.CharField(source='campania.estado', read_only=True)

    class Meta:
        model = Orden
        fields = ['id', 'codigo', 'empresa', 'empresa_nombre', 'campania_id', 'plan', 'anuncio', 'campania_estado',
                  'monto', 'moneda', 'estado', 'referencia_pago', 'comprobante', 'detalle_error', 'creada', 'pagada_en']
        read_only_fields = fields

    def get_empresa_nombre(self, obj):
        e = getattr(obj.empresa, 'empresa', None)
        return e.razon_social if e else obj.empresa.username


class ConfirmacionPagoSerializer(serializers.Serializer):
    """Lo que envía el servicio Spring Boot después de cobrar en Culqi."""

    estado = serializers.ChoiceField(choices=['pagada', 'fallida'])
    referencia_pago = serializers.CharField(max_length=80, required=False, allow_blank=True)
    comprobante = serializers.CharField(max_length=30, required=False, allow_blank=True)
    detalle_error = serializers.CharField(max_length=255, required=False, allow_blank=True)
