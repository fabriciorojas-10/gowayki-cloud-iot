from django.conf import settings
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404, redirect
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from cuentas.permisos import EsAdmin, EsAdminOSoloLectura, EsEmpresa, EsPropietarioOAdmin, es_admin
from dispositivos.models import Dispositivo
from transporte.models import Paradero
from ventas.models import Orden

from .models import Anuncio, Campania, EventoAnuncio, Plan
from .serializers import AnuncioSerializer, CampaniaSerializer, EventoSerializer, PlanSerializer, PlaylistItemSerializer


class PlanViewSet(viewsets.ModelViewSet):
    queryset = Plan.objects.all()
    serializer_class = PlanSerializer
    permission_classes = [EsAdminOSoloLectura]
    filterset_fields = ['activo']

    def get_queryset(self):
        qs = super().get_queryset()
        return qs if es_admin(self.request.user) else qs.filter(activo=True)


class AnuncioViewSet(viewsets.ModelViewSet):
    """Anuncios: cada empresa/integrante ve y edita los suyos; el administrador ve todos y los aprueba."""

    serializer_class = AnuncioSerializer
    permission_classes = [permissions.IsAuthenticated, EsPropietarioOAdmin]
    filterset_fields = ['estado', 'tipo', 'predeterminado']
    search_fields = ['titulo', 'descripcion', 'propietario__empresa__razon_social']

    def get_queryset(self):
        qs = (Anuncio.objects.select_related('propietario__empresa').prefetch_related('paraderos')
              .annotate(impresiones=Count('eventos', filter=Q(eventos__tipo='impresion')),
                        clics=Count('eventos', filter=Q(eventos__tipo='clic'))))
        return qs if es_admin(self.request.user) else qs.filter(propietario=self.request.user)

    def perform_create(self, serializer):
        user = self.request.user
        # Los anuncios de integrantes y del admin no pasan por revisión; los de empresas sí
        estado = Anuncio.Estado.PENDIENTE if user.rol == 'empresa' else Anuncio.Estado.APROBADO
        serializer.save(propietario=user, estado=estado, predeterminado=es_admin(user))

    def perform_update(self, serializer):
        # Si una empresa edita su anuncio, vuelve a revisión
        if self.request.user.rol == 'empresa':
            serializer.save(estado=Anuncio.Estado.PENDIENTE, motivo_rechazo='')
        else:
            serializer.save()

    @action(detail=True, methods=['post'], permission_classes=[EsAdmin])
    def aprobar(self, request, pk=None):
        anuncio = self.get_object()
        anuncio.estado, anuncio.motivo_rechazo = Anuncio.Estado.APROBADO, ''
        anuncio.save(update_fields=['estado', 'motivo_rechazo'])
        # Las campañas ya pagadas de este anuncio se activan al aprobarlo
        for c in anuncio.campanias.filter(estado=Campania.Estado.PAGADA):
            c.activar()
        # Anuncios directos / sin campaña nueva: igual empujar playlist a tablets /iot
        from .iot_sync import avisar_playlist
        ids = list(anuncio.paraderos.values_list('id', flat=True))
        if not ids:
            ids = list(
                Campania.objects.filter(anuncio=anuncio, estado=Campania.Estado.ACTIVA)
                .values_list('paraderos__id', flat=True)
            )
        avisar_playlist([i for i in ids if i] or None)
        return Response(self.get_serializer(self.get_queryset().get(pk=anuncio.pk)).data)

    @action(detail=True, methods=['post'], permission_classes=[EsAdmin])
    def rechazar(self, request, pk=None):
        motivo = str(request.data.get('motivo', '')).strip()
        if not motivo:
            return Response({'motivo': 'Indica el motivo del rechazo.'}, status=status.HTTP_400_BAD_REQUEST)
        anuncio = self.get_object()
        anuncio.estado, anuncio.motivo_rechazo = Anuncio.Estado.RECHAZADO, motivo[:200]
        anuncio.save(update_fields=['estado', 'motivo_rechazo'])
        return Response(self.get_serializer(self.get_queryset().get(pk=anuncio.pk)).data)

    @action(detail=True)
    def metricas(self, request, pk=None):
        """GET /api/anuncios/{id}/metricas/ — impresiones y clics por paradero y por día."""
        anuncio = self.get_object()
        por_paradero = (anuncio.eventos.values('paradero__nombre', 'tipo').annotate(total=Count('id'))
                        .order_by('paradero__nombre'))
        desde = timezone.now() - timezone.timedelta(days=14)
        por_dia = (anuncio.eventos.filter(fecha__gte=desde).annotate(dia=TruncDate('fecha'))
                   .values('dia', 'tipo').annotate(total=Count('id')).order_by('dia'))
        return Response({'por_paradero': list(por_paradero), 'por_dia': list(por_dia)})


class CampaniaViewSet(viewsets.ModelViewSet):
    """Campañas. La empresa la crea (y se genera su orden de pago); el administrador ve todas."""

    serializer_class = CampaniaSerializer
    filterset_fields = ['estado', 'plan']
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def get_permissions(self):
        if self.action == 'create':
            return [EsEmpresa()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        qs = Campania.objects.select_related('anuncio', 'plan', 'orden').prefetch_related('paraderos')
        return qs if es_admin(self.request.user) else qs.filter(anuncio__propietario=self.request.user)

    def perform_create(self, serializer):
        campania = serializer.save()
        Orden.objects.create(empresa=self.request.user, campania=campania, monto=campania.plan.precio)

    def destroy(self, request, *args, **kwargs):
        campania = self.get_object()
        if campania.estado != Campania.Estado.PENDIENTE_PAGO:
            return Response({'detail': 'Solo se pueden eliminar campañas que aún no se pagaron.'},
                            status=status.HTTP_400_BAD_REQUEST)
        campania.orden.delete()
        campania.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def anuncios_del_paradero(paradero):
    """Lista de reproducción de un paradero.

    Los anuncios pagados (campañas vigentes) se intercalan con los del integrante y los predeterminados;
    un plan con prioridad N aparece N veces por vuelta, repartido a lo largo de la lista.
    """
    hoy = timezone.localdate()
    campanias = (Campania.objects.filter(paraderos=paradero, estado=Campania.Estado.ACTIVA, inicio__lte=hoy, fin__gte=hoy,
                                         anuncio__estado=Anuncio.Estado.APROBADO)
                 .select_related('anuncio', 'plan').order_by('-plan__prioridad', 'creado'))
    pagados, vistos = [], set()
    for c in campanias:
        if c.anuncio_id not in vistos:
            pagados.append((c.anuncio, max(1, c.plan.prioridad)))
            vistos.add(c.anuncio_id)
    base = []
    directos = paradero.anuncios_directos.filter(estado=Anuncio.Estado.APROBADO).order_by('creado')
    predeterminados = Anuncio.objects.filter(predeterminado=True, estado=Anuncio.Estado.APROBADO).order_by('id')
    for a in list(directos) + list(predeterminados):
        if a.id not in vistos:
            base.append(a)
            vistos.add(a.id)
    if not pagados:
        return base
    vueltas = max(p for _, p in pagados)
    tramo = -(-len(base) // vueltas) if base else 0  # división hacia arriba
    lista = []
    for v in range(vueltas):
        lista.extend(a for a, prioridad in pagados if prioridad > v)
        lista.extend(base[v * tramo:(v + 1) * tramo])
    return lista


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def playlist(request, paradero_id):
    """GET /api/paraderos/{id}/playlist/ — anuncios que debe mostrar la pantalla de ese paradero."""
    paradero = get_object_or_404(Paradero, pk=paradero_id)
    ser = PlaylistItemSerializer(anuncios_del_paradero(paradero), many=True, context={'paradero': paradero})
    return Response({'paradero': {'id': paradero.id, 'nombre': paradero.nombre}, 'anuncios': ser.data})


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
@throttle_classes([AnonRateThrottle])
def registrar_evento(request):
    """POST /api/eventos/ — la pantalla avisa que mostró un anuncio (impresión)."""
    ser = EventoSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    if ser.validated_data['tipo'] != EventoAnuncio.Tipo.IMPRESION:
        return Response({'tipo': 'Los clics se registran al escanear el QR.'}, status=status.HTTP_400_BAD_REQUEST)
    if settings.EVENTOS_SOLO_PANTALLAS:
        clave = str(request.data.get('clave') or '')
        paradero = ser.validated_data.get('paradero')
        if not clave or not paradero or not Dispositivo.objects.filter(paradero=paradero, clave_pantalla=clave).exists():
            return Response({'detail': 'Solo las pantallas vinculadas registran impresiones.'},
                            status=status.HTTP_403_FORBIDDEN)
    ser.save()
    return Response(ser.data, status=status.HTTP_201_CREATED)


def redirigir_qr(request, anuncio_id):
    """GET /r/{anuncio}/?p={paradero} — cuenta el escaneo del QR y redirige al enlace del anunciante."""
    anuncio = get_object_or_404(Anuncio, pk=anuncio_id, estado=Anuncio.Estado.APROBADO)
    if not anuncio.enlace:
        return redirect('/')
    paradero = Paradero.objects.filter(pk=request.GET.get('p') or 0).first()
    EventoAnuncio.objects.create(anuncio=anuncio, paradero=paradero, tipo=EventoAnuncio.Tipo.CLIC)
    return redirect(anuncio.enlace)
