import math
from collections import defaultdict

from django.db.models import Count
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from cuentas.permisos import EsAdminOSoloLectura

from .models import Operador, Paradero, Ruta, RutaParadero
from .serializers import OperadorSerializer, ParaderoSerializer, RutaDetalleSerializer, RutaListaSerializer


def reducir(puntos, maximo=220):
    """Deja como mucho `maximo` puntos del trazado (conserva el primero y el último)."""
    if len(puntos) <= maximo:
        return puntos
    paso = (len(puntos) - 1) / (maximo - 1)
    return [puntos[round(i * paso)] for i in range(maximo)]


def calles(nombre):
    """'Avenida Goyeneche y Calle Tacna' -> ['Avenida Goyeneche', 'Calle Tacna'] (sin 'Innominada')."""
    return [c.strip() for c in (nombre or '').split(' y ') if c.strip() and c.strip() != 'Innominada']


def minutos(t):
    return t.hour * 60 + t.minute


def proxima_pasada(ruta, ahora):
    """
    Minutos estimados hasta el siguiente micro según la frecuencia del GTFS (no hay GPS de buses).
    Devuelve (en_servicio, minutos o None).
    """
    actual = minutos(ahora)
    if ruta.servicio_inicio and ruta.servicio_fin:
        ini, fin = minutos(ruta.servicio_inicio), minutos(ruta.servicio_fin)
        if not ini <= actual <= fin:
            return False, None
    else:
        ini = 5 * 60
    if not ruta.frecuencia_min:
        return True, None
    f = ruta.frecuencia_min
    # desfase fijo por ruta para que no lleguen todas a la vez en la pantalla
    return True, f - (actual - ini + ruta.id * 7) % f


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

    @action(detail=True)
    def tablero(self, request, pk=None):
        """
        GET /api/paraderos/{id}/tablero/ — todo lo que necesita la pantalla del paradero: las rutas
        con el color y el micro de su empresa, su trazado, por dónde siguen desde aquí y la
        próxima pasada estimada según la frecuencia. Con ?hora=HH:MM se simula otra hora (vista previa).
        """
        paradero = self.get_object()
        rutas = list(paradero.rutas.select_related('operador').distinct())
        ahora = timezone.localtime()
        try:
            h, m = (int(x) for x in request.query_params['hora'].split(':'))
            ahora = ahora.replace(hour=h, minute=m)
        except (KeyError, ValueError):
            pass

        # Paradas de todas las rutas en una sola consulta, para saber por qué calles siguen
        paradas = defaultdict(list)
        for ruta_id, paradero_id, nombre in (RutaParadero.objects.filter(ruta__in=rutas)
                                             .order_by('ruta_id', 'orden')
                                             .values_list('ruta_id', 'paradero_id', 'paradero__nombre')):
            paradas[ruta_id].append((paradero_id, nombre))

        datos = []
        for ruta, base in zip(rutas, RutaListaSerializer(rutas, many=True).data):
            lista = paradas[ruta.id]
            aqui = next((i for i, (pid, _) in enumerate(lista) if pid == paradero.id), 0)
            # Calles por las que sigue el micro desde aquí (sin repetir, en orden)
            pasa_por, aqui_calles = [], calles(paradero.nombre)
            for _, nombre in lista[aqui + 1:]:
                for calle in calles(nombre):
                    if calle not in pasa_por and calle not in aqui_calles:
                        pasa_por.append(calle)
                if len(pasa_por) >= 5:
                    break
            pasa_por = pasa_por[:5]
            trazado = ruta.trazado or []
            indice = min(range(len(trazado)), default=None,
                         key=lambda i: (trazado[i][0] - paradero.lat) ** 2 + (trazado[i][1] - paradero.lon) ** 2)
            en_servicio, proxima = proxima_pasada(ruta, ahora)
            datos.append({**base, 'trazado': reducir(trazado), 'avance': round(indice / max(len(trazado) - 1, 1), 3)
                          if indice is not None else None, 'pasa_por': pasa_por,
                          'en_servicio': en_servicio, 'proxima_min': proxima})
        # Primero las que están en servicio y pasan antes
        datos.sort(key=lambda r: (not r['en_servicio'], r['proxima_min'] if r['proxima_min'] is not None else 999))
        return Response({
            'paradero': {'id': paradero.id, 'nombre': paradero.nombre, 'lat': paradero.lat, 'lon': paradero.lon},
            'hora': ahora.strftime('%H:%M'),
            'rutas': datos,
        })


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
