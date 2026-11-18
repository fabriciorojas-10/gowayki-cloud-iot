# Informe Beeck — GoWayki Pagos (microservicios)

Ver el Word completo: `INFORME_BEECK_PAGOS_MICROSERVICIOS.docx`

## Resumen ultra corto

- **Idea:** cobros de publicidad del Paradero Digital.
- **3 microservicios:** pagos:8081, boletas:8082, agente:8083.
- **MVC:** `/backoffice` Thymeleaf.
- **N-capas + Hexagonal:** `application/port/*` + `adapter/*`.
- **Agente:** `SyncPagosAgent` con `@Scheduled`.
- **API React sin cambios:** `/api/pagos/**`.

## Levantar

```bash
cd backend-spring
docker run --rm -v "$PWD":/app -v gw-m2:/root/.m2 -w /app maven:3.9-eclipse-temurin-17 mvn -B test package
java -jar boletas-service/target/gowayki-boletas.jar &
PAGOS_INTERNAL_TOKEN=dev-token-pagos BOLETAS_URL=http://127.0.0.1:8082 \
  java -jar pagos-service/target/gowayki-pagos.jar --spring.profiles.active=dev &
PAGOS_INTERNAL_TOKEN=dev-token-pagos PAGOS_URL=http://127.0.0.1:8081 \
  java -jar agente-service/target/gowayki-agente.jar &
```

Backoffice: http://localhost:8081/backoffice/login (token `dev-token-pagos`)
