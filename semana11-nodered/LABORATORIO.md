# Laboratorio sobre el Node-RED existente

Base: main, d180a0b4e9d469b10f449e13a09a62917c5f0816.

**Estado vigente de la parte 1:** ver [parte1/README.md](parte1/README.md). Se publicó el servicio original con HTTPS, autenticación y las páginas existentes dentro del módulo solicitado. Los 241 nodos anteriores permanecen íntegros; se añadieron únicamente 15 nodos de presentación. El resto de este informe describe la revisión previa a esa publicación.

El servicio original está en 1880. Contiene las cinco pestañas Semana 11 de los integrantes. Sebastian usa tab_sebastian, broker_sebastian y las rutas /sebastian/api/luces, /sebastian/api/luces/cambiar y /sebastian/luces. Sus flujos ya incluyen MQTT in/out, debug, HTTP in/response/request y control de cuatro LEDs.

La implementación debe extender estos flujos y conservar su identidad, conexiones, tópicos y funcionalidades. No importar otro conjunto completo sobre el servicio ni sustituir el dashboard Express.

## Estado actual del servidor

Se retiró la instancia gowayki-lab-dashboard y su carpeta, el módulo añadido al servicio original, los siete nodos personalizados y las rutas NGINX creadas para aquel panel. Se restauraron los 241 nodos originales y NGINX anterior. Se conserva el respaldo privado en /home/bastian/lab-backups/20261109T004022Z. Node-RED original responde, su API GET responde 200, Express responde 302 como antes y el puerto 1887 ya no escucha. No se modificó el firmware físico ni Mosquitto.

## Cambios pendientes en esta rama

Se mantienen correcciones de lógica para los seis archivos de flujos existentes: no presentar órdenes como confirmación del ESP32, validar ADC y parámetros LED, y manejar errores HTTP. También queda una variante de firmware FreeRTOS preparada para revisión; no está cargada y no reemplaza al firmware actual con MQ-2, UART y OTA.

Validación local: node --test semana11-nodered/test/flows.test.cjs (18 pruebas). No acredita pruebas eléctricas ni despliegue del código pendiente.

## Requisitos pendientes

Parte 1: instalar el módulo pedido en el servicio existente y acordar cómo integrar sus nodos en las pestañas actuales, preservando el diseño y funciones de GoWayki. Publicar ese mismo servicio mediante NGINX y HTTPS, proteger la ruta y obtener capturas reales. No crear otra instancia o interfaz independiente.

Parte 2: MQTT y debug ya existen. Verificar hardware real y adaptar el firmware existente para FreeRTOS conservando sus otras funciones, antes de proponer una carga autorizada.

Parte 3: API, página y HTTP Request ya existen. Validar y corregirlos en las rutas de cada integrante, sin duplicar endpoints. La orden HTTP no equivale a confirmación física.

## Credenciales y evidencias

Los archivos secrets.h rastreados no se incluyeron en entregables ni se rotaron. Requieren revisión coordinada. No guardar claves en capturas o Git. El acceso Basic Auth creado para el panel retirado ya no es válido.

No se afirma que el laboratorio esté terminado. Faltan las evidencias HTTPS, autenticación, flujos y circuito real solicitadas por el docente.
