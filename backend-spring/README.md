# GoWayki — Microservicios Spring Boot (PC4 / trabajo final Beeck)

Tres microservicios Spring Boot 3.3 / Java 17 para el **Paradero Digital**:

| Servicio | Puerto | Rol en la rúbrica |
|---|---|---|
| `pagos-service` | 8081 | Hexagonal + N-capas + MVC Thymeleaf + API REST |
| `boletas-service` | 8082 | Microservicio de PDF |
| `agente-service` | 8083 | Programación Orientada a Agentes (`@Scheduled`) |

La API pública que consume React **no cambia**: `/api/pagos/**` en el puerto 8081.

## Arquitecturas demostradas

1. **MVC** — `BackofficeController` + plantillas Thymeleaf en `/backoffice`.
2. **N-capas** — `adapter.in` → `application.service` → `adapter.out` / `domain`.
3. **Hexagonal** — puertos `application/port/in|out` e implementaciones en `adapter/**`.
4. **Microservicios** — 3 JARs independientes + `docker-compose.yml`.
5. **Agentes** — `SyncPagosAgent` percibe pendientes y actúa con sincronización.

## Compilar y probar

```sh
docker run --rm -v "$PWD":/app -v gw-m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 \
  mvn -B test package
```

JARs:
- `pagos-service/target/gowayki-pagos.jar`
- `boletas-service/target/gowayki-boletas.jar`
- `agente-service/target/gowayki-agente.jar`

## Correr en local (perfil dev, H2)

```sh
# terminal 1
java -jar boletas-service/target/gowayki-boletas.jar
# terminal 2
PAGOS_INTERNAL_TOKEN=dev-token-pagos BOLETAS_URL=http://127.0.0.1:8082 \
  java -jar pagos-service/target/gowayki-pagos.jar --spring.profiles.active=dev
# terminal 3
PAGOS_INTERNAL_TOKEN=dev-token-pagos PAGOS_URL=http://127.0.0.1:8081 \
  java -jar agente-service/target/gowayki-agente.jar
```

- API: http://localhost:8081/api/pagos/config
- Backoffice MVC: http://localhost:8081/backoffice/login (token `dev-token-pagos`)
- Boletas health: http://localhost:8082/api/boletas/health
- Agente: http://localhost:8083/api/agente/estado

## Probar con Postman

En `postman/` está la colección **`GoWayki-Spring.postman_collection.json`**. Trae 12 requests con pruebas
automáticas, en 4 carpetas: pagos públicos, pagos internos (`X-Internal-Token`), boletas y agente. Trae también
el entorno **`GoWayki-local.postman_environment.json`**, para tu PC.

1. En Postman, **Import**: arrastra los dos archivos.
2. **Contra el servidor publicado:** no elijas ningún entorno. La colección ya apunta a
   `https://paradero.172-214-154-175.sslip.io/api/pagos`. Desde fuera solo se publica `/api/pagos`;
   boletas (8082) y agente (8083) son internos.
3. **En tu PC:** levanta los 3 servicios (sección de arriba) y elige el entorno **GoWayki · local**.
4. Para cobrar de verdad, pon en la variable `orden_codigo` el código de una orden creada en el portal
   (admin de Django → Publicidad → Órdenes). Tokens del modo simulado: `sim_4111111111111111` (aprobada) y
   `sim_4000000000000002` (rechazada).
5. Para correr todas las pruebas de una vez: clic derecho en la colección → **Run collection**.

`token_interno` es el `PAGOS_INTERNAL_TOKEN`. En local es `dev-token-pagos`; el de producción no se guarda en el repo.

## Paquetes clave (`pagos-service`)

```
pe.gowayki.pagos
  domain/model|exception
  application/port/in|out + service + model
  adapter/in/web/rest|mvc
  adapter/out/persistence|pasarela|django|boletas
  config
```
