# Cómo levantar Paradero Digital (DAE Miranda) en tu PC

Paquete: `backend-django/` + `frontend-react/`.  
Informe breve: `docs/dae/INFORME_BREVE_DAE_MIRANDA.docx`.

## Requisitos

- Python 3.11+ (o 3.12)
- Node.js 18+ y npm
- (Opcional) Java 17 si también quieren ver pagos Spring en :8081

## 1. Backend Django

```powershell
cd backend-django
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt

# Windows CMD/PowerShell
$env:DJANGO_DEBUG="1"
# (opcional) clave fija de demos:
$env:DEMO_PASSWORD="tecsup2026"
$env:EVENTOS_SOLO_PANTALLAS="0"

python manage.py migrate
python manage.py importar_gtfs
python manage.py sembrar_demo
python manage.py runserver
```

En bash/macOS/Linux:

```bash
cd backend-django
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DJANGO_DEBUG=1
export DEMO_PASSWORD=tecsup2026
export EVENTOS_SOLO_PANTALLAS=0
python manage.py migrate
python manage.py importar_gtfs
python manage.py sembrar_demo
python manage.py runserver
```

API: http://127.0.0.1:8000/api/  
Admin Django: http://127.0.0.1:8000/admin/

Cuentas: `admin`, `cafemisti`, `sharon`, `sebastian`, `nicolas`, `leonardo`, `avril` — clave = `DEMO_PASSWORD` (o la que imprima `sembrar_demo`).

`importar_gtfs` necesita internet la primera vez (datos Trufi). Tarda unos minutos.

## 2. Frontend React

Otra terminal:

```powershell
cd frontend-react
npm install
npm run dev
```

Abrir: http://127.0.0.1:5173  

Vite reenvía `/api` a Django (:8000). Si Spring no está, el pago con tarjeta fallará; el resto del flujo DAE funciona.

Espacio de integrante en local: http://127.0.0.1:5173/?espacio=sharon

## 3. Recorrido de prueba (demo)

1. `/planes` → ver planes  
2. Login `cafemisti` → `/empresa` → nuevo anuncio  
3. Logout → login `admin` → `/admin-panel` → aprobar  
4. Como empresa → nueva campaña  
5. Abrir un `/paradero/<id>` desde el panel (kiosco)
6. En producción, el panel IoT kiosco (pairing/GPIO) vive en `/iot/admin` (repo `JenniferTS/gowayki-iot`)

## 4. Producción (referencia)

https://paradero.172-214-154-175.sslip.io  
Panel IoT kiosco: https://paradero.172-214-154-175.sslip.io/iot/admin

## Problemas frecuentes

| Problema | Solución |
|---|---|
| `DJANGO_SECRET_KEY` requerida | Poné `DJANGO_DEBUG=1` en local |
| CORS / API vacía desde React | Usá `npm run dev` (proxy), no abras el build sin NGINX |
| `importar_gtfs` falla | Revisá internet; reintentá |
| npm lento | Node 18+; borrá `node_modules` y `npm install` de nuevo |
| Pago tarjeta error | Normal sin Spring; para DAE no es el núcleo |

## Repo

- GitHub (privado del grupo): `fabriciorojas-10/gowayki-cloud-iot`
- Rama: `feat/paradero-digital`
