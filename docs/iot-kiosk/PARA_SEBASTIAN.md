# Para Sebastián — qué hizo Sharon (IoT kiosco `/iot` + APK)

**No hace falta reinstalar el paradero ni la Raspberry si ya te funcionan.**  
Esto es **adicional**: panel FastAPI bajo `/iot`, API de pairing para la APK, y la APK Android.

Fecha: 2026-11-18 · Autora: Sharon (JenniferTS)

---

## 1. Dónde está el código

| Qué | Dónde |
|-----|--------|
| Rama con APK + esta guía | `feat/sharon-iot-kiosk-apk` en **este** repo (`fabriciorojas-10/gowayki-cloud-iot`) |
| Backend del kiosco (rutas, anuncios, GPIO web, pairing) | Repo público **`JenniferTS/gowayki-iot`** → en la VM: `~/gowayki-iot` |
| Paradero Digital (React/Django/Spring) — **ya lo tenías** | Rama `feat/paradero-digital` · VM `~/gowayki-paradero` |
| Panel IoT Node (ESP32/MQTT) — **no tocar `main`** | VM `~/iot-dashboard` |

PR / árbol de la rama:  
https://github.com/fabriciorojas-10/gowayki-cloud-iot/tree/feat/sharon-iot-kiosk-apk

Solo la APK (raw):  
https://github.com/fabriciorojas-10/gowayki-cloud-iot/raw/feat/sharon-iot-kiosk-apk/releases/android/GoWayki_Paradero_kiosk.apk

---

## 2. Qué quedó vivo en la VM (ya desplegado)

| URL / recurso | Uso |
|---------------|-----|
| https://paradero.172-214-154-175.sslip.io/iot/admin | Admin kiosco (token abajo) |
| https://paradero.172-214-154-175.sslip.io/iot/health | Health + GTFS |
| https://paradero.172-214-154-175.sslip.io/iot/paradero/&lt;id&gt; | Pantalla anuncios + rutas |
| https://paradero.172-214-154-175.sslip.io/iot/gpio/&lt;id&gt; | GPIO (dispositivos tipo **Pi**) |
| https://paradero.172-214-154-175.sslip.io/iot/remote/&lt;id&gt; | Consola remota Pi |
| `POST /api/kiosk/pair` (también en la raíz del host) | Pairing de la APK → FastAPI `:8002` |
| http://172.214.154.175/GoWayki_Paradero_kiosk.apk | Descarga directa de la APK |

Servicio: `gowayki-iot` (uvicorn `127.0.0.1:8002`)  
Env: `/etc/gowayki/iot.env` → **`ADMIN_TOKEN`**, `ROOT_PATH=/iot`, `BASE_URL=…/iot`, GTFS en `/opt/gowayki/iot-gtfs`  
SQLite kioscos: `/opt/gowayki/iot-data/iot.db`

Nginx del paradero ya tiene `location /iot/`.  
Además hay site `gowayki-kiosk-apk` en `:80` para `/api/kiosk/` y la APK por IP.

SSH VM: usuario **`bastian`**, llave del equipo (`Wayki_key.pem`).

---

## 2b. Publicidad Django → tablet (vinculado 2026-11-18)

Flujo: empresa paga → admin aprueba → Django llama `POST http://127.0.0.1:8002/api/internal/playlist-refresh` → SSE a la tablet.

1. En `/iot/admin` (o API) cada kiosco debe tener **`django_paradero_id`** = id del Paradero en Django (ej. Goyeneche = `2313`).
2. FastAPI lee `GET /api/paraderos/<id>/playlist/` con `X-Panel-Token` (= `PANEL_IOT_TOKEN`).
3. Env en `/etc/gowayki/iot.env`: `DJANGO_URL=http://127.0.0.1:8000` y `DJANGO_PANEL_TOKEN=<mismo PANEL_IOT_TOKEN>`.
4. Env Django: `IOT_PANEL_URL=http://127.0.0.1:8002`.

Sin `django_paradero_id`, la tablet sigue usando solo la playlist local del admin `/iot`.

## 3. Qué es cada cosa (para no mezclar)

```
APK Android  --pair código-->  FastAPI gowayki-iot :8002
                                    │
                                    ├─ /iot/paradero/<id>  → anuncios + rutas GTFS
                                    ├─ /iot/admin            → códigos, playlist, stops
                                    └─ /iot/gpio|remote      → solo si device_type = pi

Paradero React/Django  →  YA FUNCIONABA (empresas, pagos, /paradero/<id> React)
Raspberry + pi-agent   →  YA FUNCIONABA (latidos Django / panel Node)
Panel ESP32 Node       →  NO TOCAR main
```

- **Rutas en la tablet:** salen del FastAPI + `stop_id` GTFS en el dispositivo. Sin parada = anuncios sí, rutas no.
- **GPIO:** pantalla web del FastAPI para **Pi**, no va dentro de la APK.

---

## 4. Si solo quieres la APK

1. Baja  
   http://172.214.154.175/GoWayki_Paradero_kiosk.apk  
   o el raw de GitHub (arriba).
2. Desinstala versiones viejas de “GoWayki Paradero” (firma distinta).
3. En `/iot/admin` crea kiosco, **asigna parada GTFS**, copia código de 6 dígitos.
4. Abre la app → pega el código.

La APK está parcheada para: `http://172.214.154.175/` + `/api/kiosk/pair`.  
Tras el pair abre `display_url` HTTPS bajo `/iot/paradero/…`.

---

## 5. Si quieres el código en tu clone (opcional)

Ya está en la VM; solo si quieres tener la rama local:

```bash
cd ~/gowayki-paradero
git fetch origin
git checkout feat/sharon-iot-kiosk-apk
git pull
```

Archivos nuevos relevantes en el monorepo:

- `releases/android/GoWayki_Paradero_kiosk.apk`
- `docs/iot-kiosk/` (esta guía)
- `deploy/paradero/gowayki-iot.service`
- cambios en `nginx-paradero.conf` e `instalar-paradero.sh` (clonan/levantan `JenniferTS/gowayki-iot`)

Backend FastAPI (actualizar):

```bash
cd ~/gowayki-iot && git pull origin main
sudo systemctl restart gowayki-iot
```

---

## 6. Qué NO hace falta que toques

- Reinstalar Django/React/Spring del paradero si ya corre.
- Reconfigurar la Raspberry si ya está en línea.
- Cambiar `main` / `~/iot-dashboard` del panel ESP32.
- Mezclar esto en `main` hasta que ustedes lo decidan.

---

## 7. Checklist rápido “¿sigue vivo?”

```bash
systemctl is-active gowayki-iot gowayki-django
curl -fsS https://paradero.172-214-154-175.sslip.io/iot/health
curl -fsS -o /dev/null -w "%{http_code}\n" http://172.214.154.175/api/kiosk/pair -X POST \
  -H 'Content-Type: application/json' -d '{"code":"000000"}'   # 410 = FastAPI OK
```

Admin token: `grep ADMIN_TOKEN /etc/gowayki/iot.env`

---

## 8. Contacto / repos

- Sharon GitHub: `JenniferTS` · FastAPI: https://github.com/JenniferTS/gowayki-iot  
- Grupo: https://github.com/fabriciorojas-10/gowayki-cloud-iot/tree/feat/sharon-iot-kiosk-apk  
