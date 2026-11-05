from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from rest_framework import serializers

from .models import PerfilEmpresa, Usuario


class PerfilEmpresaSerializer(serializers.ModelSerializer):
    class Meta:
        model = PerfilEmpresa
        fields = ['razon_social', 'ruc', 'rubro', 'direccion', 'sitio_web', 'logo_url', 'creado']
        read_only_fields = ['creado']


class UsuarioSerializer(serializers.ModelSerializer):
    empresa = PerfilEmpresaSerializer(read_only=True)
    nombre = serializers.CharField(source='get_full_name', read_only=True)
    paraderos = serializers.SerializerMethodField()

    class Meta:
        model = Usuario
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'nombre', 'rol', 'subdominio',
                  'telefono', 'empresa', 'paraderos', 'date_joined']
        read_only_fields = ['rol', 'subdominio', 'date_joined']

    def get_paraderos(self, obj):
        return list(obj.paraderos.values('id', 'nombre')) if obj.rol == 'integrante' else []


class UsuarioAdminSerializer(UsuarioSerializer):
    """El administrador sí puede cambiar el rol y el subdominio."""

    password = serializers.CharField(write_only=True, required=False, validators=[validate_password])

    class Meta(UsuarioSerializer.Meta):
        fields = UsuarioSerializer.Meta.fields + ['password', 'is_active']
        read_only_fields = ['date_joined']

    def create(self, data):
        password = data.pop('password', None)
        usuario = Usuario(**data)
        usuario.set_password(password) if password else usuario.set_unusable_password()
        usuario.save()
        return usuario

    def update(self, usuario, data):
        password = data.pop('password', None)
        for k, v in data.items():
            setattr(usuario, k, v)
        if password:
            usuario.set_password(password)
        usuario.save()
        return usuario


class RegistroEmpresaSerializer(serializers.Serializer):
    """Registro público de una empresa anunciante: crea el usuario y su perfil en una transacción."""

    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, validators=[validate_password])
    nombre_contacto = serializers.CharField(max_length=150)
    telefono = serializers.CharField(max_length=20, required=False, allow_blank=True)
    razon_social = serializers.CharField(max_length=150)
    ruc = serializers.CharField(max_length=11)
    rubro = serializers.CharField(max_length=80, required=False, allow_blank=True)
    sitio_web = serializers.URLField(required=False, allow_blank=True)

    def validate_username(self, v):
        if Usuario.objects.filter(username__iexact=v).exists():
            raise serializers.ValidationError('Ese nombre de usuario ya está en uso.')
        return v

    def validate_email(self, v):
        if Usuario.objects.filter(email__iexact=v).exists():
            raise serializers.ValidationError('Ya existe una cuenta con ese correo.')
        return v

    def validate_ruc(self, v):
        perfil = PerfilEmpresa(ruc=v, razon_social='x', usuario=Usuario())
        perfil.clean_fields(exclude=['usuario', 'razon_social'])
        if PerfilEmpresa.objects.filter(ruc=v).exists():
            raise serializers.ValidationError('Ese RUC ya está registrado.')
        return v

    @transaction.atomic
    def create(self, data):
        usuario = Usuario.objects.create_user(
            username=data['username'], email=data['email'], password=data['password'],
            first_name=data['nombre_contacto'], telefono=data.get('telefono', ''), rol=Usuario.Rol.EMPRESA,
        )
        PerfilEmpresa.objects.create(
            usuario=usuario, razon_social=data['razon_social'], ruc=data['ruc'],
            rubro=data.get('rubro', ''), sitio_web=data.get('sitio_web', ''),
        )
        return usuario
