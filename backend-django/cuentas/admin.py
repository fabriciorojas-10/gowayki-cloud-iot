from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import PerfilEmpresa, Usuario


class PerfilEmpresaInline(admin.StackedInline):
    model = PerfilEmpresa
    can_delete = False
    extra = 0


@admin.register(Usuario)
class UsuarioAdmin(UserAdmin):
    list_display = ['username', 'nombre_completo', 'email', 'rol', 'subdominio', 'razon_social', 'is_active', 'date_joined']
    list_filter = ['rol', 'is_active', 'is_staff']
    search_fields = ['username', 'email', 'first_name', 'last_name', 'empresa__razon_social', 'empresa__ruc']
    fieldsets = UserAdmin.fieldsets + (('GoWayki', {'fields': ('rol', 'subdominio', 'telefono')}),)
    add_fieldsets = UserAdmin.add_fieldsets + (('GoWayki', {'fields': ('rol', 'subdominio', 'email')}),)
    inlines = [PerfilEmpresaInline]

    @admin.display(description='Nombre')
    def nombre_completo(self, obj):
        return obj.get_full_name()

    @admin.display(description='Empresa', ordering='empresa__razon_social')
    def razon_social(self, obj):
        return getattr(getattr(obj, 'empresa', None), 'razon_social', '—')


@admin.register(PerfilEmpresa)
class PerfilEmpresaAdmin(admin.ModelAdmin):
    list_display = ['razon_social', 'ruc', 'rubro', 'usuario', 'creado']
    search_fields = ['razon_social', 'ruc', 'usuario__email']
    list_filter = ['rubro']
