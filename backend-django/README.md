# GoWayki · Paradero Digital — Backend Django + DRF

API REST del paradero digital de Arequipa: rutas y paraderos (GTFS de Trufi), pantallas de paradero
(tablet o Raspberry Pi con sus pines GPIO), anuncios, campañas, empresas anunciantes y órdenes de compra.
El cobro con tarjeta lo hace el servicio **Spring Boot** (`../backend-spring`) con Culqi.

## Apps y modelos

| App | Modelos | Relaciones |
|---|---|---|
| `cuentas` | `Usuario` (rol admin / integrante / empresa, subdominio), `PerfilEmpresa` | 1-1 Usuario ↔ PerfilEmpresa |
| `transporte` | `Operador`, `Ruta`, `Paradero`, `RutaParadero` | FK Ruta → Operador; M2M Ruta ↔ Paradero con orden (through) |
| `dispositivos` | `Dispositivo` (kiosco o Raspberry), `PinGPIO` | FK Dispositivo → Paradero; FK Pin → Dispositivo |
| `publicidad` | `Plan`, `Anuncio`, `Campania`, `EventoAnuncio` | M2M Campaña ↔ Paradero; M2M Anuncio ↔ Paradero |
| `ventas` | `Orden` | 1-1 Orden ↔ Campaña; FK Orden → Usuario (empresa) |

## Endpoints

| Método | URL | Descripción | Acceso |
|---|---|---|---|
| POST | `/api/auth/token/` · `/api/auth/token/refresh/` | Login JWT | público |
| POST | `/api/auth/registro/` | Registro de empresa (usuario + perfil con RUC) | público |
| GET/PUT | `/api/auth/yo/` | Datos de la sesión | autenticado |
| GET | `/api/espacios/{subdominio}/` | Espacio público de un integrante | público |
| CRUD | `/api/usuarios/` | Usuarios | admin |
| CRUD | `/api/operadores/` · `/api/rutas/` · `/api/paraderos/` | Transporte (lectura pública) | admin escribe |
| GET | `/api/paraderos/cercanos/?lat=&lon=&radio=` | Paraderos cercanos | público |
| GET | `/api/paraderos/{id}/rutas/` · `/api/paraderos/{id}/playlist/` | Rutas que pasan (con empresa, color y micro) · anuncios a mostrar | público |
| GET | `/api/paraderos/{id}/tablero/?hora=HH:MM` | Pantalla del paradero: rutas con micro, trazado, calles por las que siguen y próxima pasada estimada | público |
| CRUD | `/api/dispositivos/` · `/api/pines/` | Pantallas y pines GPIO | admin |
| POST | `/api/dispositivos/{id}/codigo/` · `/comando/` | Código de 6 dígitos · reload/unpair/reboot | admin |
| POST | `/api/pines/{id}/cambiar/` | Encender/apagar un pin de salida | admin |
| POST | `/api/kiosco/vincular/` · `/api/kiosco/latido/` | API que usa la Raspberry/tablet | dispositivo |
| CRUD | `/api/planes/` | Planes de publicidad | admin escribe |
| CRUD | `/api/anuncios/` (+ `aprobar`, `rechazar`, `metricas`) | Anuncios | dueño / admin |
| GET/POST/DELETE | `/api/campanias/` | Contratar un plan (crea la orden) | empresa |
| GET | `/api/ordenes/` | Órdenes de compra | dueño / admin |
| GET | `/api/ventas/resumen/` | Ingresos y estadísticas | admin |
| POST | `/api/eventos/` · GET `/r/{anuncio}/?p=` | Impresión · escaneo de QR (redirige) | impresión: `clave` de una pantalla vinculada · QR: público |
| GET/POST | `/api/interno/ordenes/{codigo}/` (`/confirmar/`) | Confirmación del pago desde Spring Boot | `X-Internal-Token` |

Códigos HTTP: 200, 201, 204, 400 (validación), 401, 403 (permisos), 404, 409 (orden ya pagada).

## Ejecutar en desarrollo

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DJANGO_DEBUG=1                # solo en local: sirve /static y usa claves de prueba
python manage.py migrate
python manage.py importar_gtfs      # 227 rutas y 10 239 paraderos de Arequipa
python manage.py sembrar_demo       # admin, 5 integrantes, planes, anuncios, Raspberry, empresa demo
python manage.py runserver
python manage.py test tests         # 23 pruebas de la API
```

Sin `DATABASE_URL` usa SQLite; en el servidor, PostgreSQL (ver `.env.example`).
Cuentas demo: `admin`, `sebastian`, `nicolas`, `leonardo`, `avril`, `sharon`, `cafemisti` (clave `DEMO_PASSWORD`;
si no está definida, `sembrar_demo` genera una y la muestra al terminar).

Sin `DJANGO_DEBUG=1` el backend exige `DJANGO_SECRET_KEY` y no usa claves por defecto.

**Impresiones.** Solo cuentan las que envía una pantalla vinculada: el backend le entrega a la Raspberry la URL
`/paradero/<id>?k=<clave>` y la pantalla manda esa clave en cada impresión. Abrir `/paradero/<id>` desde un navegador
cualquiera muestra la pantalla pero no suma. Para una demo sin Raspberry: `EVENTOS_SOLO_PANTALLAS=0` en el `.env`.

## Tablero del paradero

`transporte/catalogo.py` guarda la identidad de cada empresa (C-2 Cono Norte … C-11 Cotum, Albotran,
Chiguata): el color de su flota (`route_color` del GTFS), un color de acento legible sobre blanco y la
ilustración de sus micros (`frontend-react/public/micros/*.webp`, 32 micros dibujados a partir de fotos).
Cada ruta toma el micro de su código (`7A: Huarangal`, `F2`, `T: Quequeña`…) o, si no tiene uno propio,
el de su empresa; C-5 y C-11 se muestran con una silueta en su color.

La próxima pasada se **estima** con la frecuencia y el horario de `frequencies.txt` (no hay GPS en los
micros). `?hora=07:40` simula otra hora para mostrar la pantalla de día en una demo nocturna.

## Datos

Rutas y paraderos: [GTFS de Arequipa — Trufi Association](https://github.com/trufi-association/trufi-arequipa),
licencia ODbL, © colaboradores de OpenStreetMap.
