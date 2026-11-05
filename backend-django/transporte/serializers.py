from rest_framework import serializers

from .models import Operador, Paradero, Ruta, RutaParadero


class OperadorSerializer(serializers.ModelSerializer):
    total_rutas = serializers.IntegerField(read_only=True)

    class Meta:
        model = Operador
        fields = ['id', 'gtfs_id', 'nombre', 'url', 'tarifa', 'total_rutas']


class ParaderoSerializer(serializers.ModelSerializer):
    responsable_nombre = serializers.CharField(source='responsable.get_full_name', read_only=True, default=None)
    responsable_usuario = serializers.CharField(source='responsable.username', read_only=True, default=None)

    class Meta:
        model = Paradero
        fields = ['id', 'gtfs_id', 'nombre', 'lat', 'lon', 'descripcion', 'con_pantalla',
                  'responsable', 'responsable_nombre', 'responsable_usuario']

    def validate(self, data):
        lat, lon = data.get('lat'), data.get('lon')
        if lat is not None and not -90 <= lat <= 90:
            raise serializers.ValidationError({'lat': 'Latitud fuera de rango.'})
        if lon is not None and not -180 <= lon <= 180:
            raise serializers.ValidationError({'lon': 'Longitud fuera de rango.'})
        return data


class RutaListaSerializer(serializers.ModelSerializer):
    """Versión liviana (sin el trazado) para listados."""

    operador_nombre = serializers.CharField(source='operador.nombre', read_only=True)
    tarifa = serializers.DecimalField(source='operador.tarifa', max_digits=6, decimal_places=2, read_only=True)

    class Meta:
        model = Ruta
        fields = ['id', 'gtfs_id', 'codigo', 'nombre', 'color', 'frecuencia_min', 'operador', 'operador_nombre', 'tarifa']


class RutaParaderoSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source='paradero.id')
    nombre = serializers.CharField(source='paradero.nombre')
    lat = serializers.FloatField(source='paradero.lat')
    lon = serializers.FloatField(source='paradero.lon')

    class Meta:
        model = RutaParadero
        fields = ['orden', 'id', 'nombre', 'lat', 'lon']


class RutaDetalleSerializer(RutaListaSerializer):
    paradas = RutaParaderoSerializer(source='rutaparadero_set', many=True, read_only=True)

    class Meta(RutaListaSerializer.Meta):
        fields = RutaListaSerializer.Meta.fields + ['trazado', 'paradas']
