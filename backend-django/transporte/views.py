import math

from django.db.models import Count
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from cuentas.permisos import EsAdminOSoloLectura

from .models import Operador, Paradero, Ruta
from .serializers import OperadorSerializer, ParaderoSerializer, RutaDetalleSerializer, RutaListaSerializer


def distancia_m(lat1, lon1, lat2, lon2):
    """Distancia en metros (fórmula de Haversine)."""
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class OperadorViewSet(viewsets.ModelViewSet):
    queryset = Operador.objects.annotate(total_rutas=Count('rutas'))
    serializer_class = OperadorSerializer
    permission_classes = [EsAdminOSoloLectura]
    search_fields = ['nombre']


class ParaderoViewSet(viewsets.ModelViewSet):
    """Paraderos de Arequipa. Lectura pública; edición solo administrador."""

    queryset = Paradero.objects.select_related('responsable')
    serializer_class = ParaderoSerializer
    permission_classes = [EsAdminOSoloLectura]
    filterset_fields = ['con_pantalla', 'responsable']
    search_fields = ['nombre', 'gtfs_id']
    ordering_fields = ['nombre']

    @action(detail=False)
    def cercanos(self, request):
        """GET /api/paraderos/cercanos/?lat=&lon=&radio=500 — paraderos cerca de un punto."""
        try:
            lat, lon = float(request.query_params['lat']), float(request.query_params['lon'])
            radio = min(float(request.query_params.get('radio', 500)), 3000)
        except (KeyError, ValueError):
            return Response({'detail': 'Envía lat, lon y opcionalmente radio (m).'}, status=status.HTTP_400_BAD_REQUEST)
        d = radio / 111000  # filtro previo por caja (grados aproximados)
        candidatos = Paradero.objects.filter(lat__range=(lat - d, lat + d), lon__range=(lon - d * 1.2, lon + d * 1.2))
        cerca = sorted(
            ((distancia_m(lat, lon, p.lat, p.lon), p) for p in candidatos), key=lambda x: x[0]
        )
        datos = [{**ParaderoSerializer(p).data, 'distancia_m': round(m)} for m, p in cerca if m <= radio][:30]
        return Response(datos)

    @action(detail=True)
    def rutas(self, request, pk=None):
        """GET /api/paraderos/{id}/rutas/ — rutas que pasan por el paradero."""
        rutas = self.get_object().rutas.select_related('operador').distinct()
        return Response(RutaListaSerializer(rutas, many=True).data)


class RutaViewSet(viewsets.ModelViewSet):
    queryset = Ruta.objects.select_related('operador')
    permission_classes = [EsAdminOSoloLectura]
    filterset_fields = ['operador']
    search_fields = ['codigo', 'nombre']
    ordering_fields = ['codigo', 'frecuencia_min']

    def get_serializer_class(self):
        return RutaDetalleSerializer if self.action == 'retrieve' else RutaListaSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == 'retrieve':
            qs = qs.prefetch_related('rutaparadero_set__paradero')
        return qs
