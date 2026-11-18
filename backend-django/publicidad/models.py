from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from transporte.models import Paradero


class Plan(models.Model):
    """Paquete de publicidad que compran las empresas."""

    nombre = models.CharField(max_length=60, unique=True)
    descripcion = models.CharField(max_length=255, blank=True)
    dias = models.PositiveSmallIntegerField()
    max_paraderos = models.PositiveSmallIntegerField()
    precio = models.DecimalField(max_digits=8, decimal_places=2, help_text='Soles (PEN)')
    prioridad = models.PositiveSmallIntegerField(default=1, help_text='Más alto = aparece más seguido')
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ['precio']
        verbose_name_plural = 'planes'

    def __str__(self):
        return f'{self.nombre} · S/ {self.precio}'


class Anuncio(models.Model):
    """Pieza publicitaria: imagen o video con enlace (se muestra con código QR en el paradero)."""

    class Tipo(models.TextChoices):
        IMAGEN = 'imagen', 'Imagen'
        VIDEO = 'video', 'Video'

    class Estado(models.TextChoices):
        BORRADOR = 'borrador', 'Borrador'
        PENDIENTE = 'pendiente', 'Pendiente de revisión'
        APROBADO = 'aprobado', 'Aprobado'
        RECHAZADO = 'rechazado', 'Rechazado'

    propietario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='anuncios')
    titulo = models.CharField(max_length=100)
    descripcion = models.CharField(max_length=255, blank=True)
    tipo = models.CharField(max_length=6, choices=Tipo.choices, default=Tipo.IMAGEN)
    archivo = models.FileField(upload_to='anuncios/%Y/%m/', blank=True)
    media_url = models.CharField(
        max_length=500, blank=True,
        help_text='URL https directa a la imagen o video, o ruta /static/... (si no se sube archivo)',
    )
    enlace = models.URLField(blank=True, help_text='Adónde lleva el QR del anuncio')
    duracion_seg = models.PositiveSmallIntegerField(default=10)
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PENDIENTE)
    motivo_rechazo = models.CharField(max_length=200, blank=True)
    # Predeterminados: anuncios de servicio público/institucionales que se muestran siempre
    predeterminado = models.BooleanField(default=False)
    # Si lo crea un integrante, queda en los paraderos que administra
    paraderos = models.ManyToManyField(Paradero, blank=True, related_name='anuncios_directos')
    creado = models.DateTimeField(auto_now_add=True)

    EXT_IMAGEN = ('.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg')
    EXT_VIDEO = ('.mp4', '.webm', '.mov', '.m4v')

    class Meta:
        ordering = ['-creado']

    def __str__(self):
        return self.titulo

    def clean(self):
        if not self.archivo and not self.media_url:
            raise ValidationError('Sube un archivo o indica la URL de la imagen o video.')
        if self.media_url and not self.media_url.startswith(('https://', 'http://', '/static/')):
            raise ValidationError('La URL debe empezar con https:// (o /static/ para archivos de la app).')
        if any(d in self.media_url.lower() for d in ('youtube.com', 'youtu.be', 'vimeo.com', 'tiktok.com')):
            raise ValidationError('Usa un enlace directo al archivo; no se aceptan páginas de YouTube, Vimeo o TikTok.')
        nombre = (self.archivo.name if self.archivo else self.media_url).lower().split('?')[0]
        permitidas = self.EXT_VIDEO if self.tipo == self.Tipo.VIDEO else self.EXT_IMAGEN
        if self.archivo and nombre.endswith('.svg'):
            raise ValidationError('No se aceptan archivos SVG subidos; usa JPG, PNG, WebP o GIF.')
        if not nombre.endswith(permitidas):
            raise ValidationError(f'Para {self.get_tipo_display().lower()} se aceptan: {", ".join(permitidas)}')

    @property
    def url(self):
        if self.archivo:
            return f'{settings.MEDIA_URL}{self.archivo.name}'
        return self.media_url


class Campania(models.Model):
    """Compra de un plan: qué anuncio se muestra, en qué paraderos y entre qué fechas."""

    class Estado(models.TextChoices):
        PENDIENTE_PAGO = 'pendiente_pago', 'Pendiente de pago'
        PAGADA = 'pagada', 'Pagada (en revisión)'
        ACTIVA = 'activa', 'Activa'
        FINALIZADA = 'finalizada', 'Finalizada'
        CANCELADA = 'cancelada', 'Cancelada'

    anuncio = models.ForeignKey(Anuncio, on_delete=models.CASCADE, related_name='campanias')
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name='campanias')
    paraderos = models.ManyToManyField(Paradero, related_name='campanias')
    inicio = models.DateField(null=True, blank=True)
    fin = models.DateField(null=True, blank=True)
    estado = models.CharField(max_length=15, choices=Estado.choices, default=Estado.PENDIENTE_PAGO)
    creado = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-creado']
        verbose_name = 'campaña'
        verbose_name_plural = 'campañas'

    def __str__(self):
        return f'{self.anuncio} · {self.plan.nombre}'

    def activar(self):
        """Se llama cuando el pago se confirma y el anuncio está aprobado."""
        hoy = timezone.localdate()
        self.inicio = self.inicio or hoy
        self.fin = self.fin or (self.inicio + timezone.timedelta(days=self.plan.dias))
        self.estado = self.Estado.ACTIVA
        self.save(update_fields=['inicio', 'fin', 'estado'])
        # Tablets /iot: refrescar playlist SSE de los paraderos de esta campaña
        from .iot_sync import avisar_playlist
        avisar_playlist(list(self.paraderos.values_list('id', flat=True)))

    @property
    def vigente(self):
        hoy = timezone.localdate()
        return self.estado == self.Estado.ACTIVA and self.inicio and self.fin and self.inicio <= hoy <= self.fin


class EventoAnuncio(models.Model):
    """Métrica: cada vez que el anuncio se muestra (impresión) o se escanea su QR (clic)."""

    class Tipo(models.TextChoices):
        IMPRESION = 'impresion', 'Impresión'
        CLIC = 'clic', 'Clic / escaneo QR'

    anuncio = models.ForeignKey(Anuncio, on_delete=models.CASCADE, related_name='eventos')
    paradero = models.ForeignKey(Paradero, on_delete=models.SET_NULL, null=True, blank=True, related_name='eventos_anuncio')
    tipo = models.CharField(max_length=9, choices=Tipo.choices)
    fecha = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-fecha']
        verbose_name = 'evento de anuncio'
        verbose_name_plural = 'eventos de anuncio'
