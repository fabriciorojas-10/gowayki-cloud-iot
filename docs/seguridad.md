# Seguridad del panel (Cloud Hub) y accesos de prueba para el profesor

## Qué es el Cloud Hub

Es nuestro **panel web en Node.js** (Express + Socket.IO, `server.js`, puerto 3000, con PM2 detrás de NGINX).
Tiene la consola MQTT, los LED del ESP32, el Arduino IDE web, la pestaña **Raspberry Pi** (pines, PIR, modo
automático) y las **tablets** del paradero. Se entra con un **usuario y clave MQTT**: el login se valida contra el
propio bróker Mosquitto.

## Qué protege hoy

| Protección | Detalle | Cómo se prueba |
| --- | --- | --- |
| HTTPS | NGINX + Let's Encrypt; HTTP redirige a HTTPS | `curl -I http://…/login` → 301 |
| Login contra el bróker | sin cuenta MQTT válida no se entra | clave mala → «Acceso denegado» |
| Fuerza bruta | 5 intentos fallidos por usuario e IP → 1 minuto bloqueado | 6 claves malas seguidas |
| Sesión | cookie `httpOnly`, `sameSite=lax`, `secure`; se regenera al entrar; 8 h y 30 min de inactividad | DevTools → Cookies |
| Todas las APIs con sesión | sin login, toda `/api/…` responde 401 | `curl https://…/api/pd/estado` → 401 |
| Cabeceras | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, HSTS; sin `X-Powered-By` | `curl -I https://…/login` |
| Roles | **integrante** (todo) · **invitado** (mirar + luces) · **bloqueado** (cuentas de dispositivos) | ver abajo |
| Datos validados | ids con lista blanca, tópicos sin comodines, mensajes de máx. 2000 caracteres | pruebas automáticas |
| Secretos | tokens y claves solo en `.env` del servidor, nunca en el repo ni en el navegador | — |

## Cuenta de invitado para el profesor (`profe-demo`)

En el panel entra como **invitado**, con un aviso naranja arriba. El servidor (no solo la pantalla) decide qué
puede hacer:

| Puede | No puede (responde 403) |
| --- | --- |
| Ver todo: Raspberry, PIR en vivo, tablets, estado, consola MQTT | Reiniciar o desvincular la Raspberry |
| Prender/apagar LED de la Raspberry | Generar códigos de vinculación |
| Cambiar el modo automático, brillos y espera | Agregar o borrar pines |
| Prender/apagar y dar brillo a los LED del ESP32 | Recargar o cambiar el paradero de las tablets |
| Suscribirse a tópicos para mirar | Publicar en cualquier tópico, compilar o cargar firmware (OTA), escenas, gas |

Por MQTT (desde su celular), la ACL del bróker le deja solo: ordenar las luces del paradero, leer su estado,
leer `casa/#` y controlar los LED del ESP32. Ver `docs/demo-mqtt.md`.

Probado contra el panel real: las 6 acciones peligrosas devolvieron 403 al invitado, las permitidas pasaron, y
la cuenta de la Raspberry (`paradero-pi`) no pudo entrar al panel.

## Demostraciones de seguridad para la expo (2–3 min)

1. **Sin sesión no hay datos:** en una ventana de incógnito abre `https://172-214-154-175.sslip.io/api/pd/estado`
   → `{"error":"Sesión expirada"}` (401).
2. **Clave incorrecta:** login con clave mala → «Acceso denegado por el bróker». A la sexta, bloqueo de 1 minuto.
3. **El profe como invitado:** entra con `profe-demo`, prende un LED (funciona) y pulsa «Reiniciar Pi»
   (aparece «Cuenta de invitado… no está permitida»).
4. **MQTT:** desde su celular, conexión sin usuario rechazada; con `profe-demo` controla las luces, pero si
   publica en `casa/ota` el bróker lo descarta.
5. **Cifrado:** el candado del navegador muestra el certificado de Let's Encrypt.

## Antes de la expo (pendiente)

- [ ] **Cambiar la clave MQTT de `sharon` y la del Wi-Fi del laboratorio**: estuvieron en el historial de git.
- [ ] Crear `profe-demo` y `paradero-pi` con clave por teclado y activar la ACL (`docs/demo-mqtt.md`, paso 1).
- [ ] Desplegar `server.js`, `acceso-panel.js` y `views/index.ejs` en el servidor y reiniciar el panel.
- [ ] Probar tú mismo los 5 puntos de arriba.
- [ ] No dar al profe: el token de `/iot/admin`, el usuario administrador de Django ni las claves de los integrantes.

## Después de la expo

```bash
sudo mosquitto_passwd -D /etc/mosquitto/passwd profe-demo
sudo systemctl reload mosquitto
```

## Lo que aún se podría mejorar (para decirlo con honestidad si preguntan)

- Los integrantes tienen todos los permisos; en producción habría roles más finos (operador, solo lectura).
- No hay CSP (política de contenido): el panel usa scripts en línea y habría que reorganizarlos.
- El dominio es de `sslip.io` (gratuito); en producción se usaría uno propio.
