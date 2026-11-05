from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from cuentas.views import RegistroEmpresaView, UsuarioViewSet, YoView, espacio_integrante
from dispositivos.views import DispositivoViewSet, PinGPIOViewSet, latido, vincular
from publicidad.views import AnuncioViewSet, CampaniaViewSet, PlanViewSet, playlist, redirigir_qr, registrar_evento
from transporte.views import OperadorViewSet, ParaderoViewSet, RutaViewSet
from ventas.views import OrdenViewSet, interno_confirmar, interno_orden, resumen

router = DefaultRouter()
router.register('usuarios', UsuarioViewSet, basename='usuario')
router.register('operadores', OperadorViewSet)
router.register('paraderos', ParaderoViewSet)
router.register('rutas', RutaViewSet)
router.register('dispositivos', DispositivoViewSet)
router.register('pines', PinGPIOViewSet)
router.register('planes', PlanViewSet)
router.register('anuncios', AnuncioViewSet, basename='anuncio')
router.register('campanias', CampaniaViewSet, basename='campania')
router.register('ordenes', OrdenViewSet, basename='orden')

admin.site.site_header = 'GoWayki · Paradero Digital'
admin.site.site_title = 'GoWayki Admin'
admin.site.index_title = 'Administración'

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/health/', lambda r: JsonResponse({'ok': True, 'servicio': 'django'})),
    path('api/auth/token/', TokenObtainPairView.as_view(), name='token'),
    path('api/auth/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/auth/registro/', RegistroEmpresaView.as_view(), name='registro'),
    path('api/auth/yo/', YoView.as_view(), name='yo'),
    path('api/espacios/<slug:subdominio>/', espacio_integrante, name='espacio'),
    path('api/paraderos/<int:paradero_id>/playlist/', playlist, name='playlist'),
    path('api/eventos/', registrar_evento, name='eventos'),
    path('api/kiosco/vincular/', vincular, name='kiosco_vincular'),
    path('api/kiosco/latido/', latido, name='kiosco_latido'),
    path('api/ventas/resumen/', resumen, name='ventas_resumen'),
    path('api/interno/ordenes/<uuid:codigo>/', interno_orden, name='interno_orden'),
    path('api/interno/ordenes/<uuid:codigo>/confirmar/', interno_confirmar, name='interno_confirmar'),
    path('api/', include(router.urls)),
    path('r/<int:anuncio_id>/', redirigir_qr, name='qr'),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
