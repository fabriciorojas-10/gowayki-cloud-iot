import hmac
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Sum
from django.db.models.functions import TruncMonth
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from cuentas.permisos import EsAdmin, es_admin
from publicidad.models import Anuncio, Campania

from .models import Orden
from .serializers import ConfirmacionPagoSerializer, OrdenSerializer


class OrdenViewSet(viewsets.ReadOnlyModelViewSet):
    """Órdenes de compra: la empresa ve las suyas, el administrador todas."""

    serializer_class = OrdenSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ['estado']
    search_fields = ['empresa__empresa__razon_social', 'referencia_pago', 'comprobante']
    lookup_field = 'codigo'

    def get_queryset(self):
        qs = Orden.objects.select_related('empresa__empresa', 'campania__plan', 'campania__anuncio')
        return qs if es_admin(self.request.user) else qs.filter(empresa=self.request.user)


class EsServicioPagos(BasePermission):
    """Solo el servicio Spring Boot (con el token interno) puede leer y confirmar órdenes."""

    def has_permission(self, request, view):
        recibido = request.headers.get('X-Internal-Token') or ''
        esperado = settings.PAGOS_INTERNAL_TOKEN
        return bool(esperado) and hmac.compare_digest(recibido.encode(), esperado.encode())


@api_view(['GET'])
@authentication_classes([])  # se autentica con X-Internal-Token
@permission_classes([EsServicioPagos])
def interno_orden(request, codigo):
    """GET /api/interno/ordenes/{codigo}/ — Spring Boot consulta el monto real antes de cobrar."""
    orden = get_object_or_404(Orden.objects.select_related('empresa__empresa', 'campania__plan'), codigo=codigo)
    return Response({**OrdenSerializer(orden).data, 'email': orden.empresa.email,
                     'ruc': getattr(getattr(orden.empresa, 'empresa', None), 'ruc', '')})


@api_view(['POST'])
@authentication_classes([])  # se autentica con X-Internal-Token
@permission_classes([EsServicioPagos])
@transaction.atomic
def interno_confirmar(request, codigo):
    """POST /api/interno/ordenes/{codigo}/confirmar/ — resultado del cobro. Activa la campaña si corresponde."""
    orden = get_object_or_404(Orden.objects.select_for_update().select_related('campania__anuncio'), codigo=codigo)
    if orden.estado == Orden.Estado.PAGADA:
        return Response({'detail': 'La orden ya estaba pagada.'}, status=status.HTTP_409_CONFLICT)
    ser = ConfirmacionPagoSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    datos = ser.validated_data
    campania = orden.campania
    if datos['estado'] == 'pagada':
        orden.estado = Orden.Estado.PAGADA
        orden.pagada_en = timezone.now()
        orden.referencia_pago = datos.get('referencia_pago', '')
        orden.comprobante = datos.get('comprobante', '')
        orden.detalle_error = ''
        campania.estado = Campania.Estado.PAGADA
        campania.save(update_fields=['estado'])
        # Si el anuncio ya estaba aprobado, la campaña sale al aire de inmediato
        if campania.anuncio.estado == Anuncio.Estado.APROBADO:
            campania.activar()
    else:
        orden.estado = Orden.Estado.FALLIDA
        orden.detalle_error = datos.get('detalle_error', '')[:255]
    orden.save()
    return Response(OrdenSerializer(orden).data)


@api_view(['GET'])
@permission_classes([EsAdmin])
def resumen(request):
    """GET /api/ventas/resumen/ — tablero de ingresos para el administrador."""
    pagadas = Orden.objects.filter(estado=Orden.Estado.PAGADA)
    por_mes = (pagadas.annotate(mes=TruncMonth('pagada_en')).values('mes')
               .annotate(total=Sum('monto'), ordenes=Count('id')).order_by('mes'))
    def soles(valor):
        return str(Decimal(valor or 0).quantize(Decimal('0.01')))

    return Response({
        'ingresos_total': soles(pagadas.aggregate(t=Sum('monto'))['t']),
        'ordenes_por_estado': {e['estado']: e['n'] for e in Orden.objects.values('estado').annotate(n=Count('id'))},
        'por_plan': [{'plan': x['campania__plan__nombre'], 'total': soles(x['total']), 'ordenes': x['ordenes']}
                     for x in pagadas.values('campania__plan__nombre').annotate(total=Sum('monto'), ordenes=Count('id'))],
        'por_mes': [{'mes': x['mes'].strftime('%Y-%m'), 'total': soles(x['total']), 'ordenes': x['ordenes']} for x in por_mes],
        'campanias_activas': Campania.objects.filter(estado=Campania.Estado.ACTIVA).count(),
        'anuncios_pendientes': Anuncio.objects.filter(estado=Anuncio.Estado.PENDIENTE).count(),
    })
