# Parte 1 — Publicación del Node-RED existente

Implementado el 8 de noviembre de 2026 (Lima) sobre el servicio `nodered` de puerto 1880. No se creó otra instancia ni se reescribió el diseño de las páginas.

## URLs

- Dashboard: https://172-214-154-175.sslip.io/ui/
- Editor y cinco pestañas originales: https://172-214-154-175.sslip.io/admin/#flow/tab_sebastian
- Página existente de Sebastian: https://172-214-154-175.sslip.io/sebastian/luces
- API existente: https://172-214-154-175.sslip.io/sebastian/api/luces

El acceso HTTPS requiere usuario y contraseña Basic Auth. Después, el editor pide sus credenciales Node-RED originales; se preservó adminAuth. El archivo privado de acceso no se publica en Git.

## Cambios mínimos aplicados

1. Instalado `node-red-dashboard@3.6.6` en `/home/bastian/.node-red`. Se usa la versión clásica solicitada en el laboratorio.
2. Conservados íntegramente los 241 nodos previos: comparación estructural antes/después aprobada. No cambian funciones, páginas, APIs, tópicos ni conexiones MQTT.
3. Añadidos 15 nodos: una pestaña UI, un grupo UI y un `ui_template` por integrante. El template muestra mediante iframe la página `/usuario/luces` que ya existía. No implementa otro control MQTT ni otra API.
4. En settings.js: `httpAdminRoot: '/admin'` y `uiHost: '127.0.0.1'`. El servicio ya no se visita directamente por IP:1880; se entra por el proxy HTTPS.
5. NGINX conserva `/` hacia Express:3000. Publica `/ui/`, `/admin/` y las rutas de los integrantes hacia el mismo Node-RED:1880 con Basic Auth. `/UI` redirige a `/ui/`. No hay rewrite de /admin porque Node-RED reconoce ese prefijo nativamente.
6. Se reutiliza el certificado Let's Encrypt vigente que ya gestiona Certbot. No era necesario emitir otro. Validado mediante `certbot certificates` y una conexión TLS con validación de nombre y CA.

El archivo `nodos-ui-existentes.json` contiene solo las adiciones de presentación del servidor. No importarlo si ya están presentes sus IDs. Los archivos de `flows-integrantes` incluyen las mismas adiciones con el ID de pestaña correspondiente al repositorio; no importar pestañas completas sobre las que ya existen sin revisar duplicación de rutas.

## Verificación real

- `nginx -t`: correcto.
- node-red-dashboard instalado: 3.6.6.
- `/ui/`, `/admin/`, `/sebastian/luces`, `/sebastian/api/luces` y `/ui/socket.io/`: 401 sin credenciales, 200 autenticados.
- TLS 1.3; certificado del dominio válido hasta 27 de enero de 2027.
- Navegador: página original de Sebastian cargada dentro del dashboard, lectura de potenciómetro, ESP32 ONLINE y consulta API HTTP 200. No se enviaron órdenes a los LEDs.
- No se modificó el firmware, Mosquitto ni Express.

`nginx.conf` es la configuración efectiva sin claves privadas. `verificacion.json` conserva los resultados HTTP/TLS. La captura de pantalla se entrega por separado; falta que el alumno capture la ventana de autenticación y la barra del navegador con HTTPS para completar exactamente las evidencias visuales del enunciado. El dominio usado es el dominio existente de sslip.io: comprobar con el docente si acepta ese dominio para el requisito de dominio propio.

## Respaldo

Respaldo de flujos, settings, paquetes y NGINX antes de esta integración: `/home/bastian/lab-backups/parte1-20261109T004954Z`. Las credenciales originales de los flujos no se tocaron. Para revertir, restaurar esos archivos y paquetes, validar NGINX y reiniciar únicamente `nodered` con autorización. No restaurar encima de cambios posteriores sin compararlos.
