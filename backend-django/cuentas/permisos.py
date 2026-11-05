from rest_framework.permissions import SAFE_METHODS, BasePermission


def es_admin(user):
    return bool(user and user.is_authenticated and (user.is_superuser or getattr(user, 'rol', '') == 'admin'))


class EsAdmin(BasePermission):
    message = 'Solo el administrador de GoWayki puede hacer esto.'

    def has_permission(self, request, view):
        return es_admin(request.user)


class EsAdminOSoloLectura(BasePermission):
    def has_permission(self, request, view):
        return request.method in SAFE_METHODS or es_admin(request.user)


class EsEmpresa(BasePermission):
    message = 'Esta acción es para cuentas de empresa.'

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.rol == 'empresa')


class EsPropietarioOAdmin(BasePermission):
    """El objeto pertenece al usuario (campo propietario/empresa) o es administrador."""

    def has_object_permission(self, request, view, obj):
        if es_admin(request.user):
            return True
        dueno = getattr(obj, 'propietario', None) or getattr(obj, 'empresa', None)
        return dueno == request.user
