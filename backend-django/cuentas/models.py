from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator
from django.db import models


class Usuario(AbstractUser):
    """Usuario del sistema con rol: administrador GoWayki, integrante del equipo o empresa anunciante."""

    class Rol(models.TextChoices):
        ADMIN = 'admin', 'Administrador GoWayki'
        INTEGRANTE = 'integrante', 'Integrante (gestiona un paradero)'
        EMPRESA = 'empresa', 'Empresa anunciante'

    rol = models.CharField(max_length=12, choices=Rol.choices, default=Rol.EMPRESA)
    # Subdominio del espacio del integrante: sharon.<dominio>
    subdominio = models.SlugField(max_length=30, unique=True, null=True, blank=True)
    telefono = models.CharField(max_length=20, blank=True)

    class Meta:
        ordering = ['username']

    @property
    def es_admin(self):
        return self.is_superuser or self.rol == self.Rol.ADMIN

    def __str__(self):
        return f'{self.get_full_name() or self.username} ({self.get_rol_display()})'


class PerfilEmpresa(models.Model):
    """Datos comerciales de la empresa que compra publicidad (relación 1 a 1 con su usuario)."""

    usuario = models.OneToOneField(Usuario, on_delete=models.CASCADE, related_name='empresa')
    razon_social = models.CharField(max_length=150)
    ruc = models.CharField(
        max_length=11, unique=True,
        validators=[RegexValidator(r'^(10|15|17|20)\d{9}$', 'El RUC debe tener 11 dígitos y empezar con 10, 15, 17 o 20.')],
    )
    rubro = models.CharField(max_length=80, blank=True)
    direccion = models.CharField(max_length=200, blank=True)
    sitio_web = models.URLField(blank=True)
    logo_url = models.URLField(blank=True)
    creado = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['razon_social']
        verbose_name = 'perfil de empresa'
        verbose_name_plural = 'perfiles de empresa'

    def __str__(self):
        return f'{self.razon_social} ({self.ruc})'
