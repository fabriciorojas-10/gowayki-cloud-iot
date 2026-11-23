from django.contrib import admin

from .models import Dispositivo, PinGPIO


class PinGPIOInline(admin.TabularInline):
    model = PinGPIO
    extra = 0


@admin.register(Dispositivo)
class DispositivoAdmin(admin.ModelAdmin):
    list_display = ['nombre', 'tipo', 'paradero', 'en_linea', 'vinculado', 'ultimo_latido', 'temperatura_cpu', 'version_agente']
    list_filter = ['tipo']
    search_fields = ['nombre', 'paradero__nombre']
    raw_id_fields = ['paradero']
    readonly_fields = ['codigo_vinculacion', 'codigo_expira', 'ultimo_latido', 'ip', 'version_agente', 'temperatura_cpu', 'info']
    inlines = [PinGPIOInline]
    actions = ['generar_codigo', 'pedir_recarga']

    @admin.display(boolean=True, description='En línea')
    def en_linea(self, obj):
        return obj.en_linea

    @admin.display(boolean=True, description='Vinculado')
    def vinculado(self, obj):
        return obj.vinculado

    @admin.action(description='Generar código de vinculación')
    def generar_codigo(self, request, queryset):
        codigos = [f'{d.nombre}: {d.generar_codigo()}' for d in queryset]
        self.message_user(request, 'Códigos (30 min): ' + ' · '.join(codigos))

    @admin.action(description='Recargar pantalla')
    def pedir_recarga(self, request, queryset):
        queryset.update(comando_pendiente='reload')


@admin.register(PinGPIO)
class PinGPIOAdmin(admin.ModelAdmin):
    list_display = ['dispositivo', 'pin_fisico', 'gpio_bcm', 'nombre', 'modo', 'estado', 'actualizado']
    list_filter = ['modo', 'dispositivo']
    search_fields = ['nombre']
