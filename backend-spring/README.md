# GoWayki Paradero Digital — servicio de pagos (Spring Boot)

Cobra las órdenes de publicidad creadas en Django, emite la **boleta de venta electrónica** (serie `B001`, IGV 18 % incluido) y avisa a Django para que active la campaña.

```
React ──POST /api/pagos/cobrar──▶ Spring Boot ──GET  /api/interno/ordenes/{codigo}/──────────▶ Django
         (ordenCodigo, token)        │          (monto real; el navegador nunca envía el monto)
                                     ├──▶ Culqi /v2/charges   (o simulador si no hay sk_test)
                                     ├──▶ guarda Pago + Comprobante (PostgreSQL)
                                     └──POST /api/interno/ordenes/{codigo}/confirmar/ ──▶ Django
                                        X-Internal-Token        pagada → campaña activa · fallida
```

Stack: Spring Boot 3.3.5, Java 17, Spring Data JPA, Bean Validation, RestClient y OpenPDF. Usa PostgreSQL en el servidor y H2 en desarrollo y pruebas. Paquete: `pe.gowayki.pagos`.

## Endpoints

| Método | Ruta | Acceso | Respuesta |
|---|---|---|---|
| GET | `/api/pagos/config` | público | `{"modo":"simulado"\|"culqi","publicKey":"pk_test_…"}` |
| POST | `/api/pagos/cobrar` | público | `{ordenCodigo, token, email}` → **201** aprobado · **402** rechazado · 400 datos/tarjeta inválidos · 404 orden inexistente · 409 ya pagada o anulada · 502 Django/Culqi caído |
| GET | `/api/pagos/{id}/boleta.pdf?orden={ordenCodigo}` | código de la orden como llave | `application/pdf` (404 si la llave no coincide) |
| GET | `/api/pagos/ordenes/{ordenCodigo}/boleta.pdf` | código de la orden como llave | PDF del último pago aprobado de la orden; 404 si no tiene boleta |
| GET | `/api/pagos?ordenCodigo=` | `X-Internal-Token` | historial (últimos 50 si no se filtra) |
| GET | `/api/pagos/reporte` | `X-Internal-Token` | `{totalAprobado, porEstado, porDia[], modo}` |
| POST | `/api/pagos/{id}/sincronizar` | `X-Internal-Token` | reintenta avisar a Django si no respondió en su momento |

Respuesta de `cobrar`:

```json
{"pagoId":2,"ordenCodigo":"e1c4…","estado":"APROBADO","mensaje":"Pago aprobado (modo simulado).",
 "monto":129.90,"moneda":"PEN","modo":"simulado","referencia":"sim_114660b7168545",
 "tarjeta":"Mastercard •••• 4444","comprobante":"B001-00000002",
 "boletaUrl":"/api/pagos/2/boleta.pdf?orden=e1c4…","confirmadoEnDjango":true,"creado":"2026-11-06T16:08:12"}
```

Los errores siempre llegan como `{"error":"mensaje en español"}`; los de validación incluyen además `"campos":{...}`.

## Token de la tarjeta

- **Modo Culqi** (cuando hay `CULQI_SECRET_KEY`): el navegador abre Culqi Checkout con la `publicKey` de `/api/pagos/config` y envía el `tkn_…` que devuelve Culqi. El número de tarjeta nunca pasa por nuestro servidor.
- **Modo simulado** (sin claves): el token es `sim_` seguido del número de tarjeta, solo con dígitos y sin espacios. Por ejemplo, `sim_4111111111111111`.

| Tarjeta | Resultado simulado |
|---|---|
| 4111 1111 1111 1111 (Visa), 5555 5555 5555 4444 (Mastercard) | aprobado |
| 4000 0000 0000 0002 | rechazado, "fondos insuficientes" (402) |
| un número que no pasa Luhn (p. ej. 4111 1111 1111 1112) | 400 "El número de tarjeta no es válido." |

Con Culqi en modo prueba se usan las tarjetas de prueba de su documentación; por ejemplo, 4111 1111 1111 1111 con CVV 123 y cualquier fecha futura.

## Compilar, probar y ejecutar

No hace falta tener Maven instalado:

```sh
docker run --rm -v "$PWD":/app -v gw-m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B package
# → target/gowayki-pagos.jar  (incluye los 16 tests JUnit 5: MockMvc + MockRestServiceServer)
```

Ejecución local con H2 (`./data/`), contra Django en el puerto 8000:

```sh
PAGOS_INTERNAL_TOKEN=dev-token-pagos java -Xmx256m -jar target/gowayki-pagos.jar --spring.profiles.active=dev
curl localhost:8081/api/pagos/config
```

En el servidor corre como servicio de systemd: ver `../deploy/paradero/gowayki-pagos.service` (lo instala `../deploy/paradero/instalar-paradero.sh`) y `deploy/pagos.env.ejemplo`.

## Variables de entorno

| Variable | Por defecto | Nota |
|---|---|---|
| `PORT` | 8081 | |
| `SPRING_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | `jdbc:postgresql://127.0.0.1:5432/gowayki` | Formato JDBC; **no** se lee el `DATABASE_URL` (`postgres://…`) de Django. Puede ser la misma base: las tablas `pago` y `comprobante` no chocan con las de Django. |
| `DJANGO_URL` | `http://127.0.0.1:8000` | |
| `PAGOS_INTERNAL_TOKEN` | vacío (`dev-token-pagos` en el perfil `dev`) | Debe ser igual al de Django. Sin valor, los endpoints internos quedan cerrados. |
| `CULQI_PUBLIC_KEY`, `CULQI_SECRET_KEY` | vacías | Solo las claves `pk_test`/`sk_test`. Sin `sk` → modo simulado. |
| `CULQI_URL` | `https://api.culqi.com/v2/charges` | |
| `CORS_ORIGINS` | dominio del paradero, sus subdominios y `http://localhost:5173` | admite comodín `https://*.…` |
| `APP_TIMEZONE` | `America/Lima` | hora de los pagos y de las boletas |

## Decisiones

- **El monto lo pone Django**: Spring consulta la orden antes de cobrar, así que el navegador no puede alterar el precio.
- **Boleta**: el total incluye IGV, así que subtotal = total / 1.18 e IGV = total − subtotal. El correlativo `B001-00000001…` es único por serie. Es un documento de demostración y no se envía a SUNAT.
- **Si Django no responde** después de un cobro aprobado, el pago queda `APROBADO` con `confirmadoEnDjango=false` y se reintenta con `/sincronizar`. Una orden `fallida` se puede volver a pagar.
- **Protección del PDF**: el UUID de la orden actúa como llave (no se puede adivinar), así el enlace se puede abrir directamente en el navegador. El listado y el reporte exigen el token interno, de modo que se consultan a través de Django o del panel.
- **Cuerpo con Content-Length** en la confirmación a Django: el `runserver` de desarrollo no acepta cuerpos *chunked*.
