package pe.gowayki.pagos.adapter.out.django;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import pe.gowayki.pagos.application.model.OrdenExterna;
import pe.gowayki.pagos.application.port.out.OrdenGatewayPort;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.exception.PagoException;

import java.util.Map;
import java.util.UUID;

/** Adaptador de salida: HTTP hacia endpoints internos de Django. */
@Component
public class DjangoOrdenAdapter implements OrdenGatewayPort {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Logger log = LoggerFactory.getLogger(DjangoOrdenAdapter.class);
    private final RestClient http;

    public DjangoOrdenAdapter(RestClient.Builder builder, PagosProperties props) {
        this.http = builder
                .baseUrl(props.djangoUrl())
                .defaultHeader("X-Internal-Token", props.internalToken() == null ? "" : props.internalToken())
                .build();
    }

    @Override
    public OrdenExterna obtenerOrden(UUID codigo) {
        try {
            JsonNode json = http.get().uri("/api/interno/ordenes/{codigo}/", codigo)
                    .accept(MediaType.APPLICATION_JSON).retrieve().body(JsonNode.class);
            return OrdenExterna.desde(json);
        } catch (HttpClientErrorException.NotFound e) {
            throw new PagoException(HttpStatus.NOT_FOUND, "La orden " + codigo + " no existe.");
        } catch (HttpClientErrorException e) {
            log.error("Django rechazó la consulta de la orden {}: {}", codigo, e.getStatusCode());
            throw new PagoException(HttpStatus.BAD_GATEWAY,
                    "El backend Django rechazó la consulta (revisa PAGOS_INTERNAL_TOKEN).");
        } catch (RestClientException e) {
            log.error("Django no responde: {}", e.getMessage());
            throw new PagoException(HttpStatus.BAD_GATEWAY, "No se pudo contactar al backend Django.");
        }
    }

    @Override
    public boolean confirmar(UUID codigo, Map<String, String> resultado) {
        try {
            byte[] cuerpo = JSON.writeValueAsBytes(resultado);
            http.post().uri("/api/interno/ordenes/{codigo}/confirmar/", codigo)
                    .contentType(MediaType.APPLICATION_JSON).contentLength(cuerpo.length).body(cuerpo)
                    .retrieve().toBodilessEntity();
            return true;
        } catch (HttpClientErrorException.Conflict e) {
            return true;
        } catch (RestClientException | JsonProcessingException e) {
            log.error("No se pudo confirmar la orden {} en Django: {}", codigo, e.getMessage());
            return false;
        }
    }
}
