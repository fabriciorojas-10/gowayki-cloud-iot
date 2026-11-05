from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from transporte.models import Paradero

from .models import Anuncio, Campania, EventoAnuncio, Plan


class PlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Plan
        fields = ['id', 'nombre', 'descripcion', 'dias', 'max_paraderos', 'precio', 'prioridad', 'activo']


class AnuncioSerializer(serializers.ModelSerializer):
    url = serializers.CharField(read_only=True)
    propietario_nombre = serializers.SerializerMethodField()
    impresiones = serializers.IntegerField(read_only=True, default=0)
    clics = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Anuncio
        fields = ['id', 'propietario', 'propietario_nombre', 'titulo', 'descripcion', 'tipo', 'archivo', 'media_url',
                  'url', 'enlace', 'duracion_seg', 'estado', 'motivo_rechazo', 'predeterminado', 'paraderos',
                  'impresiones', 'clics', 'creado']
        read_only_fields = ['propietario', 'estado', 'motivo_rechazo', 'predeterminado', 'creado']
        extra_kwargs = {'archivo': {'required': False}, 'paraderos': {'required': False}}

    def get_propietario_nombre(self, obj):
        u = obj.propietario
        empresa = getattr(u, 'empresa', None)
        return empresa.razon_social if empresa else (u.get_full_name() or u.username)

    def validate_duracion_seg(self, v):
        if not 3 <= v <= 60:
            raise serializers.ValidationError('La duración debe estar entre 3 y 60 segundos.')
        return v

    def validate_paraderos(self, paraderos):
        user = self.context['request'].user
        if user.rol == 'integrante':
            ajenos = [p.nombre for p in paraderos if p.responsable_id != user.id]
            if ajenos:
                raise serializers.ValidationError(f'No administras estos paraderos: {", ".join(ajenos)}')
        return paraderos

    def validate(self, data):
        # Reutiliza las reglas del modelo (archivo o URL, extensiones permitidas)
        datos_modelo = {k: v for k, v in data.items() if k != 'paraderos'}
        instancia = Anuncio(**{**({f.name: getattr(self.instance, f.name) for f in Anuncio._meta.concrete_fields}
                                  if self.instance else {}), **datos_modelo})
        try:
            instancia.clean()
        except DjangoValidationError as e:
            raise serializers.ValidationError({'media_url': e.messages})
        return data


class CampaniaSerializer(serializers.ModelSerializer):
    anuncio_titulo = serializers.CharField(source='anuncio.titulo', read_only=True)
    plan_nombre = serializers.CharField(source='plan.nombre', read_only=True)
    orden = serializers.SerializerMethodField()
    paraderos = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Paradero.objects.filter(con_pantalla=True),
        error_messages={'does_not_exist': 'El paradero {pk_value} no existe o no tiene pantalla GoWayki.'},
    )

    class Meta:
        model = Campania
        fields = ['id', 'anuncio', 'anuncio_titulo', 'plan', 'plan_nombre', 'paraderos', 'inicio', 'fin',
                  'estado', 'orden', 'creado']
        read_only_fields = ['inicio', 'fin', 'estado', 'creado']

    def get_orden(self, obj):
        orden = getattr(obj, 'orden', None)
        if not orden:
            return None
        return {'codigo': str(orden.codigo), 'monto': str(orden.monto), 'estado': orden.estado}

    def validate_anuncio(self, anuncio):
        if anuncio.propietario != self.context['request'].user:
            raise serializers.ValidationError('Solo puedes contratar campañas con tus propios anuncios.')
        if anuncio.estado == Anuncio.Estado.RECHAZADO:
            raise serializers.ValidationError('Ese anuncio fue rechazado; corrígelo antes de contratar.')
        return anuncio

    def validate(self, data):
        plan, paraderos = data['plan'], data['paraderos']
        if not plan.activo:
            raise serializers.ValidationError({'plan': 'Ese plan ya no está disponible.'})
        if not paraderos:
            raise serializers.ValidationError({'paraderos': 'Elige al menos un paradero.'})
        if len(paraderos) > plan.max_paraderos:
            raise serializers.ValidationError(
                {'paraderos': f'El plan {plan.nombre} permite hasta {plan.max_paraderos} paraderos.'})
        return data


class EventoSerializer(serializers.ModelSerializer):
    class Meta:
        model = EventoAnuncio
        fields = ['anuncio', 'paradero', 'tipo']


class PlaylistItemSerializer(serializers.Serializer):
    """Lo que necesita la pantalla del paradero para mostrar un anuncio."""

    id = serializers.IntegerField()
    titulo = serializers.CharField()
    tipo = serializers.CharField()
    url = serializers.SerializerMethodField()
    duracion_seg = serializers.IntegerField()
    enlace = serializers.CharField()
    qr_url = serializers.SerializerMethodField()
    patrocinado = serializers.SerializerMethodField()

    def get_url(self, a):
        url = a.url
        return url if url.startswith('http') else f'{settings.PUBLIC_URL}{url}'

    def get_qr_url(self, a):
        if not a.enlace:
            return None
        return f'{settings.PUBLIC_URL}/r/{a.id}/?p={self.context["paradero"].id}'

    def get_patrocinado(self, a):
        return not a.predeterminado
