package pe.gowayki.agente.agent;

import com.fasterxml.jackson.databind.JsonNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import pe.gowayki.agente.config.AgenteProperties;

/**
 * Agente software: ciclo percibir → decidir → actuar.
 * Percibe: GET /api/pagos/pendientes-sync
 * Actúa: POST /api/pagos/{id}/sincronizar
 */
@Component
public class SyncPagosAgent {

    private static final Logger log = LoggerFactory.getLogger(SyncPagosAgent.class);
    private final RestClient http;
    private final AgenteProperties props;
    private volatile int ciclos;
    private volatile int sincronizados;

    public SyncPagosAgent(RestClient.Builder builder, AgenteProperties props) {
        this.props = props;
        this.http = builder.baseUrl(props.pagosUrl())
                .defaultHeader("X-Internal-Token", props.internalToken() == null ? "" : props.internalToken())
                .build();
    }

    @Scheduled(fixedDelayString = "${gowayki.agente.intervalo-ms:15000}")
    public void ciclo() {
        ciclos++;
        try {
            JsonNode lista = http.get().uri("/api/pagos/pendientes-sync")
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(JsonNode.class);
            if (lista == null || !lista.isArray() || lista.isEmpty()) {
                log.debug("Agente: sin pendientes (ciclo {})", ciclos);
                return;
            }
            for (JsonNode p : lista) {
                long id = p.path("pagoId").asLong();
                http.post().uri("/api/pagos/{id}/sincronizar", id)
                        .retrieve().toBodilessEntity();
                sincronizados++;
                log.info("Agente: sincronizó pago #{}", id);
            }
        } catch (Exception e) {
            log.warn("Agente: no pudo completar el ciclo {}: {}", ciclos, e.getMessage());
        }
    }

    public int getCiclos() { return ciclos; }
    public int getSincronizados() { return sincronizados; }
}
