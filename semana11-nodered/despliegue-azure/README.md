# Dashboard publicado — 8 de noviembre de 2026 (Lima)

URL: https://172-214-154-175.sslip.io/ui/

Instancia independiente `gowayki-lab-dashboard`, userDir `/home/bastian/gowayki-lab-dashboard`, Node-RED 4.1.17 y node-red-dashboard 3.6.6. Escucha únicamente en 127.0.0.1:1887. Editor deshabilitado en esta instancia. Los editores originales y Express se conservan.

El dashboard muestra cuatro interruptores para GPIO 23, 22, 21 y 19, potenciómetro GPIO34 y último estado MQTT. Consume los tópicos casa/# existentes. Las confirmaciones actualizan interruptores sin republicar mensajes; no se accionaron salidas durante la verificación. Los mensajes retenidos son últimos estados conocidos, no prueba de actividad física actual.

Se reutilizó con autorización la conexión MQTT cifrada existente, sin publicar sus credenciales. Los archivos de credenciales y acceso no pertenecen a Git. La instancia usa un archivo de configuración local para mantener el cifrado existente; estos flujos requieren configurar credenciales MQTT si se importan en otra instalación.

NGINX protege /ui/ y su canal Socket.IO con Basic Auth, conservando / para Express. Se respaldó el sitio iot antes de cambiarlo; la ruta exacta del respaldo está en nginx-backup-path.txt dentro del userDir del servidor. nginx -t pasó y se recargó NGINX. PM2 guardó la lista de procesos con la nueva instancia.

Comprobaciones reales: /ui/ y /ui/socket.io/?EIO=4&transport=polling responden 401 sin credenciales y 200 autenticados. Handshake Engine.IO válido. TLS 1.3 con certificado verificado para el dominio, vigente hasta 27 de enero de 2027. Logs de Node-RED confirman conexión mqtts al broker. Express responde 302 en su raíz, como antes.

Pendiente: inspección visual autenticada y capturas, comprobar movimiento real del potenciómetro y LEDs con el ESP32. No afirmar que hay evidencia física sin obtenerla. El dominio sslip.io es el existente; confirmar si el docente lo acepta como dominio propio.

Archivos: flows.json (flujo efectivo sin secretos), nginx.conf (sitio efectivo sin claves privadas), verificacion.json (resultados HTTP/TLS).

Reversión: detener solo gowayki-lab-dashboard, restaurar el respaldo del sitio iot, ejecutar nginx -t y recargar NGINX. Hacerlo con aprobación; no reiniciar Mosquitto ni Express. Conservar el userDir para recuperación.
