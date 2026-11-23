from django.contrib import admin
from django.utils.html import format_html

from .models import Operador, Paradero, Ruta, RutaParadero


@admin.register(Operador)
class OperadorAdmin(admin.ModelAdmin):
    list_display = ['nombre', 'gtfs_id', 'tarifa', 'total_rutas']
    search_fields = ['nombre']

    @admin.display(description='Rutas')
    def total_rutas(self, obj):
        return obj.rutas.count()


@admin.register(Paradero)
class ParaderoAdmin(admin.ModelAdmin):
    list_display = ['nombre', 'gtfs_id', 'con_pantalla', 'responsable', 'lat', 'lon']
    list_filter = ['con_pantalla', 'responsable']
    list_editable = ['con_pantalla', 'responsable']
    search_fields = ['nombre', 'gtfs_id']
    list_per_page = 50


class RutaParaderoInline(admin.TabularInline):
    model = RutaParadero
    extra = 0
    raw_id_fields = ['paradero']


@admin.register(Ruta)
class RutaAdmin(admin.ModelAdmin):
    list_display = ['codigo', 'nombre', 'muestra_color', 'operador', 'frecuencia_min', 'total_paraderos']
    list_filter = ['operador']
    search_fields = ['codigo', 'nombre', 'gtfs_id']
    inlines = [RutaParaderoInline]
    exclude = ['trazado']

    @admin.display(description='Color')
    def muestra_color(self, obj):
        return format_html('<span style="display:inline-block;width:38px;height:14px;border-radius:4px;background:{}"></span>', obj.color)

    @admin.display(description='Paraderos')
    def total_paraderos(self, obj):
        return obj.paraderos.count()
