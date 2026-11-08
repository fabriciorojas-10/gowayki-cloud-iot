from django.conf import settings
from django.db import models


class Operador(models.Model):
    """Empresa de transporte (agency del GTFS)."""

    gtfs_id = models.CharField(max_length=64, unique=True)
    nombre = models.CharField(max_length=150)
    url = models.URLField(blank=True)
    tarifa = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ['nombre']
        verbose_name_plural = 'operadores'

    def __str__(self):
        return self.nombre


class Paradero(models.Model):
    """Paradero (stop del GTFS). Los destacados tienen pantalla GoWayki."""

    gtfs_id = models.CharField(max_length=64, unique=True)
    nombre = models.CharField(max_length=200)
    lat = models.FloatField()
    lon = models.FloatField()
    descripcion = models.CharField(max_length=255, blank=True)
    con_pantalla = models.BooleanField(default=False, help_text='Tiene kiosco o Raspberry instalada')
    # Integrante del equipo que administra la publicidad de este paradero
    responsable = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='paraderos', limit_choices_to={'rol': 'integrante'},
    )

    class Meta:
        ordering = ['nombre']
        indexes = [models.Index(fields=['lat', 'lon']), models.Index(fields=['con_pantalla'])]

    def __str__(self):
        return self.nombre


class Ruta(models.Model):
    """Ruta de transporte (route del GTFS), con su recorrido y los paraderos por los que pasa."""

    gtfs_id = models.CharField(max_length=64, unique=True)
    operador = models.ForeignKey(Operador, on_delete=models.PROTECT, related_name='rutas')
    codigo = models.CharField(max_length=60, help_text='Nombre corto (route_short_name)')
    nombre = models.CharField(max_length=255, help_text='Nombre largo (route_long_name)')
    color = models.CharField(max_length=7, default='#FF6B00')
    frecuencia_min = models.PositiveSmallIntegerField(null=True, blank=True, help_text='Cada cuántos minutos pasa')
    servicio_inicio = models.TimeField(null=True, blank=True, help_text='Primera salida (frequencies.txt)')
    servicio_fin = models.TimeField(null=True, blank=True, help_text='Última salida (frequencies.txt)')
    trazado = models.JSONField(default=list, blank=True, help_text='Polilínea simplificada [[lat, lon], ...]')
    paraderos = models.ManyToManyField(Paradero, through='RutaParadero', related_name='rutas')

    class Meta:
        ordering = ['codigo', 'nombre']

    def __str__(self):
        return f'{self.codigo} · {self.nombre}'


class RutaParadero(models.Model):
    """Tabla intermedia: orden del paradero dentro del recorrido de la ruta."""

    ruta = models.ForeignKey(Ruta, on_delete=models.CASCADE)
    paradero = models.ForeignKey(Paradero, on_delete=models.CASCADE)
    orden = models.PositiveIntegerField()

    class Meta:
        ordering = ['ruta', 'orden']
        unique_together = [('ruta', 'orden')]
        verbose_name = 'paradero de la ruta'
        verbose_name_plural = 'paraderos de la ruta'
