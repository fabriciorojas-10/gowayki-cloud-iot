# GoWayki IoT kiosco (panel `/iot` + APK)

Rama: `feat/sharon-iot-kiosk-apk` (Sharon).  
Sirve para el quiosco de tablet/celular: pairing con código de 6 dígitos, anuncios y rutas GTFS.

**Sebastián:** lee primero [`PARA_SEBASTIAN.md`](./PARA_SEBASTIAN.md) — resumen de qué hay, qué ya está vivo y qué no tocar.

## Qué hay en esta rama (además de `feat/paradero-digital`)

| Ruta | Qué es |
|------|--------|
| `releases/android/GoWayki_Paradero_kiosk.apk` | APK Android (`com.gowayki.iot`) apuntando al servidor del grupo |
| `deploy/paradero/gowayki-iot.service` | systemd del FastAPI en `:8002` |
| `deploy/paradero/nginx-paradero.conf` | location `/iot/` (+ en VM también `/api/kiosk/` para la APK) |
| `deploy/paradero/instalar-paradero.sh` | clona `JenniferTS/gowayki-iot` y levanta el servicio |

Repo del backend FastAPI (público): https://github.com/JenniferTS/gowayki-iot

## URLs en la VM

- Admin IoT: https://paradero.172-214-154-175.sslip.io/iot/admin  
  Token: `/etc/gowayki/iot.env` → `ADMIN_TOKEN`
- Descarga APK (HTTP): http://172.214.154.175/GoWayki_Paradero_kiosk.apk
- Health: https://paradero.172-214-154-175.sslip.io/iot/health

## Uso de la APK

1. Desinstalar versiones viejas de `GoWayki Paradero` si fallan por firma.
2. Instalar `releases/android/GoWayki_Paradero_kiosk.apk`.
3. En `/iot/admin` crear kiosco, **asignar `stop_id` GTFS** (sin parada no hay rutas; los anuncios sí).
4. Ingresar el código de 6 dígitos en la app.
5. Anuncios tras ~15 s de inactividad; tocar → mapa + rutas.

La APK llama `http://172.214.154.175/api/kiosk/pair` (nginx → FastAPI `:8002`).  
Tras el pair abre `display_url` HTTPS bajo `/iot/paradero/<id>`.

## Actualizar solo esto en la VM

```bash
cd ~/gowayki-paradero
git fetch origin
git checkout feat/sharon-iot-kiosk-apk
git pull
sudo bash deploy/paradero/instalar-paradero.sh   # o solo reiniciar gowayki-iot + nginx
```

No toca `main` del panel IoT Node (`~/iot-dashboard`).
