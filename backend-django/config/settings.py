"""
Configuración de GoWayki Paradero Digital (Django + DRF).
Todo lo sensible se lee de variables de entorno (archivo .env en el servidor).
"""
import os
import sys
from datetime import timedelta
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

# .env opcional junto a manage.py (no se sube al repositorio)
_env = BASE_DIR / '.env'
if _env.exists():
    for linea in _env.read_text(encoding='utf-8').splitlines():
        linea = linea.strip()
        if linea and not linea.startswith('#') and '=' in linea:
            k, v = linea.split('=', 1)
            os.environ.setdefault(k.strip(), v.strip())


def env_list(nombre, defecto=''):
    return [x.strip() for x in os.environ.get(nombre, defecto).split(',') if x.strip()]


# Seguro por defecto: el modo depuración y las claves de desarrollo solo valen si se piden
# con DJANGO_DEBUG=1 (o al correr las pruebas). En el servidor el .env debe traer las claves.
DEBUG = os.environ.get('DJANGO_DEBUG', '0') == '1'
EN_PRUEBAS = len(sys.argv) > 1 and sys.argv[1] == 'test'
DESARROLLO = DEBUG or EN_PRUEBAS
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY') or ('solo-para-desarrollo-cambiar-en-produccion' if DESARROLLO else '')
if not SECRET_KEY:
    raise ImproperlyConfigured('Falta DJANGO_SECRET_KEY en el .env (o usa DJANGO_DEBUG=1 para desarrollo local).')
ALLOWED_HOSTS = env_list('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1,.sslip.io')
CSRF_TRUSTED_ORIGINS = env_list('DJANGO_CSRF_TRUSTED_ORIGINS', 'https://*.sslip.io')

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework_simplejwt',
    'corsheaders',
    'django_filters',
    'cuentas',
    'transporte',
    'dispositivos',
    'publicidad',
    'ventas',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

# PostgreSQL en el servidor (DATABASE_URL); SQLite para desarrollo y pruebas
DATABASES = {
    'default': dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=60,
    )
}

AUTH_USER_MODEL = 'cuentas.Usuario'

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
]

LANGUAGE_CODE = 'es-pe'
TIME_ZONE = 'America/Lima'
USE_I18N = True
USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_DIRS = [BASE_DIR / 'static']
MEDIA_URL = '/media/'
MEDIA_ROOT = Path(os.environ.get('DJANGO_MEDIA_ROOT', BASE_DIR / 'media'))
DATA_UPLOAD_MAX_MEMORY_SIZE = 12 * 1024 * 1024

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# --- Django REST Framework ---------------------------------------------------
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'cuentas.autenticacion.PanelTokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': ['rest_framework.permissions.IsAuthenticatedOrReadOnly'],
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
        'rest_framework.filters.SearchFilter',
        'rest_framework.filters.OrderingFilter',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 25,
    'DEFAULT_THROTTLE_RATES': {'anon': '120/min', 'user': '600/min', 'vinculacion': '10/min',
                               'login': '10/min', 'registro': '20/hour'},
    # Detrás de NGINX: la IP del cliente es la última de X-Forwarded-For (no la que diga el navegador)
    'NUM_PROXIES': 1,
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(hours=8),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
}

# --- CORS: el frontend React se sirve desde el mismo dominio o sus subdominios --
CORS_ALLOWED_ORIGINS = env_list('CORS_ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173')
CORS_ALLOWED_ORIGIN_REGEXES = env_list('CORS_ALLOWED_ORIGIN_REGEXES', r'^https://([a-z0-9-]+\.)*172-214-154-175\.sslip\.io$')

# --- Integraciones -----------------------------------------------------------
# Token compartido con el servicio Spring Boot de pagos (confirmación de órdenes)
PAGOS_INTERNAL_TOKEN = os.environ.get('PAGOS_INTERNAL_TOKEN') or ('dev-token-pagos' if DESARROLLO else '')
PAGOS_SERVICE_URL = os.environ.get('PAGOS_SERVICE_URL', 'http://127.0.0.1:8081')
# Token del panel IoT (Express) para consultar dispositivos y pines desde el servidor
# El mismo token lo usa gowayki-iot (FastAPI) como DJANGO_PANEL_TOKEN para leer playlists
PANEL_IOT_TOKEN = os.environ.get('PANEL_IOT_TOKEN', '')
# FastAPI del kiosco tablet (interno). Vacío = no avisa a las tablets al aprobar.
IOT_PANEL_URL = os.environ.get('IOT_PANEL_URL', 'http://127.0.0.1:8002').rstrip('/')
# URL pública (para armar enlaces de QR y del kiosco)
PUBLIC_URL = os.environ.get('PUBLIC_URL', 'https://paradero.172-214-154-175.sslip.io').rstrip('/')
# Fuente de los datos GTFS de Arequipa (Trufi Association, ODbL)
# Las impresiones solo cuentan si las envía una pantalla vinculada (con su clave en la URL).
# Con EVENTOS_SOLO_PANTALLAS=0 cuenta cualquier navegador que abra /paradero/<id> (útil en demos sin Raspberry).
EVENTOS_SOLO_PANTALLAS = os.environ.get('EVENTOS_SOLO_PANTALLAS', '1') == '1'
GTFS_ZIP_URL = os.environ.get(
    'GTFS_ZIP_URL',
    'https://raw.githubusercontent.com/trufi-association/trufi-arequipa/main/GTFS-Peru-Arequipa/out/city.gtfs.zip',
)

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
