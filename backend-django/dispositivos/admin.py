from django.contrib import admin

import csv

from django.http import HttpResponse
from django.utils import timezone

from .models import Dispositivo, EventoSensor, PinGPIO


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


@admin.register(EventoSensor)
class EventoSensorAdmin(admin.ModelAdmin):
    """Historial de sensores y luces: solo lectura (lo escribe la Raspberry y el panel)."""

    list_display = ['creado', 'dispositivo', 'tipo', 'sensor_o_luz', 'valor', 'origen']
    list_filter = ['tipo', 'origen', 'dispositivo', 'creado']
    date_hierarchy = 'creado'
    search_fields = ['valor', 'dispositivo__nombre']
    actions = ['exportar_csv']
    list_per_page = 50

    @admin.display(description='Sensor / luz')
    def sensor_o_luz(self, obj):
        return obj.nombre()

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    @admin.action(description='Exportar a CSV (Excel)')
    def exportar_csv(self, request, queryset):
        resp = HttpResponse(content_type='text/csv; charset=utf-8')
        resp['Content-Disposition'] = 'attachment; filename="historial-sensores.csv"'
        resp.write('\ufeff')  # para que Excel lea bien las tildes
        w = csv.writer(resp)
        w.writerow(['fecha', 'hora', 'dispositivo', 'tipo', 'sensor_o_luz', 'gpio', 'valor', 'origen'])
        for e in queryset.select_related('dispositivo').order_by('creado'):
            local = timezone.localtime(e.creado)
            w.writerow([local.strftime('%d/%m/%Y'), local.strftime('%H:%M:%S'), e.dispositivo.nombre,
                        e.get_tipo_display(), e.nombre(), e.gpio if e.gpio is not None else '', e.valor, e.get_origen_display()])
        return resp
