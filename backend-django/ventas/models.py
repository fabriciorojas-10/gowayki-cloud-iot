import uuid

from django.conf import settings
from django.db import models

from publicidad.models import Campania


class Orden(models.Model):
    """Orden de compra de una campaña. El cobro lo hace el servicio Spring Boot (Culqi)."""

    class Estado(models.TextChoices):
        PENDIENTE = 'pendiente', 'Pendiente de pago'
        PAGADA = 'pagada', 'Pagada'
        FALLIDA = 'fallida', 'Pago rechazado'
        ANULADA = 'anulada', 'Anulada'

    codigo = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    empresa = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='ordenes')
    campania = models.OneToOneField(Campania, on_delete=models.PROTECT, related_name='orden')
    monto = models.DecimalField(max_digits=8, decimal_places=2)
    moneda = models.CharField(max_length=3, default='PEN')
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PENDIENTE)
    # Datos que devuelve el servicio de pagos
    referencia_pago = models.CharField(max_length=80, blank=True, help_text='Id del cargo en Culqi (chr_...)')
    comprobante = models.CharField(max_length=30, blank=True, help_text='Serie y número de la boleta')
    detalle_error = models.CharField(max_length=255, blank=True)
    creada = models.DateTimeField(auto_now_add=True)
    pagada_en = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-creada']
        verbose_name_plural = 'órdenes'

    def __str__(self):
        return f'Orden {str(self.codigo)[:8]} · S/ {self.monto} · {self.get_estado_display()}'
