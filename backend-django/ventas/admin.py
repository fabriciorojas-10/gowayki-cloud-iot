from django.contrib import admin

from .models import Orden


@admin.register(Orden)
class OrdenAdmin(admin.ModelAdmin):
    list_display = ['codigo_corto', 'empresa', 'monto', 'moneda', 'estado', 'comprobante', 'referencia_pago', 'creada', 'pagada_en']
    list_filter = ['estado', 'moneda', 'creada']
    search_fields = ['codigo', 'empresa__empresa__razon_social', 'referencia_pago', 'comprobante']
    readonly_fields = ['codigo', 'creada', 'pagada_en', 'referencia_pago', 'comprobante']
    date_hierarchy = 'creada'

    @admin.display(description='Orden')
    def codigo_corto(self, obj):
        return str(obj.codigo)[:8]
