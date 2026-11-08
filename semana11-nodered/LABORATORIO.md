# Laboratorio IoT — implementación y verificación

Base revisada: main, commit `d180a0b4e9d469b10f449e13a09a62917c5f0816`.
Este informe acredita revisión de código y pruebas locales. No acredita despliegue ni funcionamiento físico.

| Requisito | Situación y cambio preparado | Evidencia pendiente |
|---|---|---|
| node-red-dashboard y /ui | Se agregaron dos interruptores y medidor a flows-semana11.json | Instalar módulo e importar; captura HTTPS |
| NGINX, HTTPS y contraseña | Plantilla dedicada con TLS, redirección y Basic Auth sobre todas las rutas | Dominio aprobado, certificado, nginx -t y prueba 401 |
| MQTT in/out y debug | Ya existían; conservados | Conexión autenticada a Mosquitto |
| LED y ADC | Firmware existente; variante lab_freertos con tareas explícitas | Compilar, cargar y fotografiar circuito |
| FreeRTOS envío/recepción | Tarea ADC entrega muestras por cola; tarea MQTT posee exclusivamente PubSubClient y atiende recepción/envío | Monitor serie y prueba física |
| HTTP in/response/request | Ya existían, conservados; validación corregida | Demostrar HTTP Request con inject |
| Web y dos LEDs | Página conservada, manejo de errores agregado | Control real y estado confirmado |

## Correcciones

La API ignora tópicos de órdenes al construir el estado confirmado. Antes una orden ON podía aparecer como confirmada sin ESP32. Los estados iniciales son desconocidos (`null`). Se validan lecturas ADC y estados; se rechazan nombres heredados como `__proto__` en parámetros LED. Las seis variantes de flujos reciben las correcciones. Solo el flujo general incluye el dashboard, para evitar duplicación al importar variantes.

`ok:true` en /api/luces/cambiar significa que se generó una orden; no confirma entrega ni actuación física. La confirmación proviene de casa/led/estado y casa/led2/estado. Los estados retenidos son los últimos conocidos; no constituyen una medición nueva ni una verificación eléctrica.

## Despliegue propuesto (requiere aprobación antes de ejecutar en producción)

1. Inventariar versiones, proceso Node-RED, settings.js, flujos, puertos, sitios NGINX y certificados actuales. Respaldar la configuración y flujos. No publicar 1880 en Azure: Node-RED escucha en loopback y NGINX expone 443.
2. Elegir un dominio propio o subdominio permitido. `lab.example.com` es un marcador, no una URL funcional. sslip.io puede servir para demostración si el profesor acepta ese dominio.
3. En un userDir dedicado, instalar Node-RED y `node-red-dashboard@3.6.6`. El módulo clásico está obsoleto, pero es el solicitado por el enunciado. No mezclar estos nodos ui_* con Dashboard 2.0.
4. Generar hash con `node-red admin hash-pw`. Configurar NODE_RED_ADMIN_USER, NODE_RED_ADMIN_HASH y NODE_RED_CREDENTIAL_SECRET en un archivo de entorno privado del servicio. Usar una clave aleatoria estable para credentialSecret. No guardar esos valores en Git.
5. Adaptar deploy/settings.lab.js; importar flows-semana11.json y configurar credenciales MQTT en el editor. Activar verificación del certificado TLS del broker con la CA pública correspondiente. No importar simultáneamente varias copias de las mismas rutas HTTP.
6. Arrancar con `node-red --userDir <directorio-lab> --settings <ruta-settings.lab.js>`. Si 1880 ya está ocupado, acordar otro puerto y modificar también proxy_pass y las URLs de los inject HTTP Request.
7. Emitir certificado: configurar primero un sitio HTTP temporal que sirva /.well-known/acme-challenge/ desde /var/www/letsencrypt. Con DNS correcto y puerto 80 accesible, usar `certbot certonly --webroot -w /var/www/letsencrypt -d <dominio>`. Después instalar la plantilla HTTPS con el dominio real. No activar la plantilla TLS antes de que existan los certificados.
8. Crear Basic Auth interactivamente con `htpasswd -c /etc/nginx/.htpasswd-nodered <usuario>` solo si el archivo no existe. Para agregar usuarios omitir -c. Dar lectura al grupo de NGINX, sin acceso público. Basic Auth protege la entrada; adminAuth añade el login propio del editor.
9. Ejecutar `nginx -t`, revisar resultado y recargar solo con aprobación. Comprobar `certbot renew --dry-run` y el mecanismo de recarga tras renovaciones. Mantener 1880 cerrado al exterior.

Las peticiones HTTP Request de los inject usan loopback y no atraviesan NGINX; por eso no necesitan la contraseña Basic. No añadir secretos a sus URLs. La API GET de control se conserva por el enunciado: usarla solo en la demostración autenticada, sin incrustarla como enlaces externos. Para uso permanente, migrar control a POST con protección CSRF.

## ESP32

Usar firmware/lab_freertos para esta entrega. Copiar secrets.example.h a secrets.h y completar localmente. Añadir el archivo local al mecanismo de exclusión antes de editarlo; no subirlo. Esta variante controla dos LEDs y ADC; el firmware principal con MQ-2, UART y OTA queda intacto.

LED1 GPIO23 → resistencia 220–330 Ω → LED → GND. LED2 GPIO22 con su propia resistencia. Potenciómetro: extremos a 3.3 V/GND y cursor a GPIO34. Tierra común. Nunca aplicar 5 V al ADC.

Arduino IDE: ESP32 Dev Module, core de Espressif y PubSubClient. La tarea ADC publica una muestra cada 500 ms mediante cola de longitud uno; la tarea MQTT atiende comandos, publica telemetría y reconecta cada 3 s. TLS verifica CA y espera hora NTP válida. Si no conecta, revisar Wi-Fi, NTP, CA y credenciales sin desactivar TLS.

## Pruebas locales

Ejecutar desde la raíz: `node --test semana11-nodered/test/flows.test.cjs`.
Las pruebas ejecutan las funciones reales de los seis flujos: comandos frente a confirmaciones, ADC inválido, rutas válidas, parámetros inválidos, arranque sin datos y referencias entre nodos. No abren conexiones al broker ni accionan hardware.

## Evidencias para la entrega (pendientes)

- Captura de https://<dominio>/ui/ con medidor variando e interruptores.
- Ventana de autenticación y prueba sin credenciales: `curl -I https://<dominio>/ui/` debe responder 401. Repetir para /ui/socket.io/, /luces, /api/luces y /admin/. No incluir contraseñas en capturas.
- Captura de información del certificado y HTTPS; archivo NGINX real y salida satisfactoria de nginx -t.
- Editor /admin/: mqtt in/out conectados, debug del potenciómetro y confirmaciones de ambos LEDs.
- Página /luces: ordenar ON/OFF, verificar GET /api/luces y comparar con LEDs físicos. Desconectar ESP32: no presentar órdenes nuevas como confirmaciones.
- Inject → HTTP Request → debug: demostrar consulta y comandos LED1/LED2.
- Foto nítida de protoboard con dos LEDs, resistencias y potenciómetro; captura del firmware FreeRTOS cargado.

No se han fabricado capturas ni marcado el laboratorio como completado sin estas evidencias.

## Seguridad y entrega GitHub

Se detectaron dos secrets.h rastreados por Git sin leer ni reproducir su contenido. La rotación, retirada del historial y actualización de dispositivos requieren aprobación y coordinación. El paquete de entrega contiene solo diferencias de código y documentación; no incluye esos archivos ni claves privadas.

Rama local: codex/laboratorio-nodered. Revisar el diff antes de publicar. No mezclar a main ni desplegar automáticamente. Para revertir el despliegue, restaurar respaldos del sitio NGINX, settings y flujos, verificar nginx -t y reiniciar únicamente el servicio afectado con aprobación.

Referencias: https://nodered.org/docs/user-guide/runtime/securing-node-red ; https://flows.nodered.org/node/node-red-dashboard ; https://github.com/espressif/arduino-esp32/tree/master/libraries/ESP32/examples/FreeRTOS/Queue
