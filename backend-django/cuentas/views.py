from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import Usuario
from .permisos import EsAdmin
from .serializers import RegistroEmpresaSerializer, UsuarioAdminSerializer, UsuarioSerializer


class LoginView(TokenObtainPairView):
    """POST /api/auth/token/ — inicio de sesión, con límite de intentos por IP."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'


class RegistroEmpresaView(generics.CreateAPIView):
    """POST /api/auth/registro/ — alta pública de empresas anunciantes."""

    serializer_class = RegistroEmpresaSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'registro'

    def create(self, request, *args, **kwargs):
        ser = self.get_serializer(data=request.data)
        try:
            ser.is_valid(raise_exception=True)
        except DjangoValidationError as e:
            return Response({'ruc': e.messages}, status=status.HTTP_400_BAD_REQUEST)
        usuario = ser.save()
        return Response(UsuarioSerializer(usuario).data, status=status.HTTP_201_CREATED)


class YoView(generics.RetrieveUpdateAPIView):
    """GET/PUT /api/auth/yo/ — datos del usuario con sesión."""

    serializer_class = UsuarioSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


class UsuarioViewSet(viewsets.ModelViewSet):
    """CRUD de usuarios (solo administrador)."""

    queryset = Usuario.objects.select_related('empresa').all()
    serializer_class = UsuarioAdminSerializer
    permission_classes = [EsAdmin]
    filterset_fields = ['rol', 'is_active']
    search_fields = ['username', 'email', 'first_name', 'last_name', 'empresa__razon_social', 'empresa__ruc']


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def espacio_integrante(request, subdominio):
    """GET /api/espacios/<subdominio>/ — datos públicos del espacio de un integrante."""
    try:
        u = Usuario.objects.get(subdominio=subdominio, rol=Usuario.Rol.INTEGRANTE, is_active=True)
    except Usuario.DoesNotExist:
        return Response({'detail': 'No existe ese espacio.'}, status=status.HTTP_404_NOT_FOUND)
    return Response({
        'subdominio': u.subdominio,
        'nombre': u.get_full_name() or u.username,
        'paraderos': list(u.paraderos.values('id', 'nombre', 'lat', 'lon')),
    })
