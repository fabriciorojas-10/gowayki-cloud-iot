from django.contrib import admin
from django.db.models import Count, Q
from django.utils.html import format_html

from .models import Anuncio, Campania, EventoAnuncio, Plan


@admin.register(Plan)
class PlanAdmin(admin.ModelAdmin):
    list_display = ['nombre', 'precio', 'dias', 'max_paraderos', 'prioridad', 'activo']
    list_editable = ['activo']


@admin.register(Anuncio)
class AnuncioAdmin(admin.ModelAdmin):
    list_display = ['vista', 'titulo', 'propietario', 'tipo', 'estado', 'predeterminado', 'impresiones', 'clics', 'creado']
    list_filter = ['estado', 'tipo', 'predeterminado']
    search_fields = ['titulo', 'propietario__username', 'propietario__empresa__razon_social']
    filter_horizontal = ['paraderos']
    actions = ['aprobar', 'rechazar']

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(
            n_imp=Count('eventos', filter=Q(eventos__tipo='impresion')),
            n_clic=Count('eventos', filter=Q(eventos__tipo='clic')))

    @admin.display(description='')
    def vista(self, obj):
        if obj.tipo == 'imagen' and obj.url:
            return format_html('<img src="{}" style="height:38px;border-radius:6px">', obj.url)
        return '🎬'

    @admin.display(description='Impresiones', ordering='n_imp')
    def impresiones(self, obj):
        return obj.n_imp

    @admin.display(description='Clics QR', ordering='n_clic')
    def clics(self, obj):
        return obj.n_clic

    @admin.action(description='Aprobar anuncios seleccionados')
    def aprobar(self, request, queryset):
        for a in queryset:
            a.estado = Anuncio.Estado.APROBADO
            a.save(update_fields=['estado'])
            for c in a.campanias.filter(estado=Campania.Estado.PAGADA):
                c.activar()

    @admin.action(description='Rechazar anuncios seleccionados')
    def rechazar(self, request, queryset):
        queryset.update(estado=Anuncio.Estado.RECHAZADO, motivo_rechazo='Rechazado desde el admin')


@admin.register(Campania)
class CampaniaAdmin(admin.ModelAdmin):
    list_display = ['anuncio', 'plan', 'estado', 'inicio', 'fin', 'total_paraderos', 'creado']
    list_filter = ['estado', 'plan']
    search_fields = ['anuncio__titulo']
    filter_horizontal = ['paraderos']
    date_hierarchy = 'creado'

    @admin.display(description='Paraderos')
    def total_paraderos(self, obj):
        return obj.paraderos.count()


@admin.register(EventoAnuncio)
class EventoAnuncioAdmin(admin.ModelAdmin):
    list_display = ['anuncio', 'tipo', 'paradero', 'fecha']
    list_filter = ['tipo', 'fecha']
    date_hierarchy = 'fecha'
