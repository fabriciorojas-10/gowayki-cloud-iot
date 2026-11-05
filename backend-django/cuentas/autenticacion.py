import hmac

from django.conf import settings
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .models import Usuario


class PanelTokenAuthentication(BaseAuthentication):
    """El panel IoT (Express) consulta la API desde el servidor con el encabezado X-Panel-Token.

    Actúa como un usuario de servicio con rol administrador; si PANEL_IOT_TOKEN está vacío, se desactiva.
    """

    def authenticate(self, request):
        token = request.headers.get('X-Panel-Token')
        if not token:
            return None
        if not settings.PANEL_IOT_TOKEN or not hmac.compare_digest(token, settings.PANEL_IOT_TOKEN):
            raise AuthenticationFailed('Token del panel inválido.')
        usuario, creado = Usuario.objects.get_or_create(
            username='panel-iot', defaults={'rol': Usuario.Rol.ADMIN, 'first_name': 'Panel IoT'})
        if creado:
            usuario.set_unusable_password()
            usuario.save(update_fields=['password'])
        return usuario, None
