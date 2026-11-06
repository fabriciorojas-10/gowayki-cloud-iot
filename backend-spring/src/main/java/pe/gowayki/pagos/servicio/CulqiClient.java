package pe.gowayki.pagos.servicio;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import pe.gowayki.pagos.config.PagosProperties;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Cargo con la API de Culqi (https://docs.culqi.com). La tarjeta la tokeniza Culqi Checkout en el navegador:
 * aquí solo llega el token (tkn_...), nunca el número de tarjeta.
 */
@Component
public class CulqiClient {

    private static final Logger log = LoggerFactory.getLogger(CulqiClient.class);
    private final RestClient http;
    private final PagosProperties props;
    private final ObjectMapper mapper = new ObjectMapper();

    public CulqiClient(RestClient.Builder builder, PagosProperties props) {
        this.props = props;
        this.http = builder.build();
    }

    public ResultadoCobro cobrar(BigDecimal monto, String moneda, String email, String token, String descripcion) {
        if (!token.startsWith("tkn_")) {
            throw new PagoException(HttpStatus.BAD_REQUEST, "Token de tarjeta de Culqi inválido.");
        }
        Map<String, Object> cuerpo = new LinkedHashMap<>();
        cuerpo.put("amount", monto.movePointRight(2).intValueExact());  // Culqi cobra en céntimos
        cuerpo.put("currency_code", moneda);
        cuerpo.put("email", email);
        cuerpo.put("source_id", token);
        cuerpo.put("description", descripcion.length() > 80 ? descripcion.substring(0, 80) : descripcion);
        try {
            JsonNode r = http.post().uri(props.culqiUrl())
                    .header("Authorization", "Bearer " + props.culqiSecretKey())
                    .contentType(MediaType.APPLICATION_JSON).body(cuerpo)
                    .retrieve().body(JsonNode.class);
            String numero = r.path("source").path("card_number").asText("");
            return new ResultadoCobro(true, r.path("id").asText(),
                    r.path("outcome").path("user_message").asText("Pago aprobado."),
                    numero.length() >= 4 ? numero.substring(numero.length() - 4) : null,
                    r.path("source").path("iin").path("card_brand").asText(null));
        } catch (HttpStatusCodeException e) {
            if (e.getStatusCode().is4xxClientError()) {
                return new ResultadoCobro(false, null, mensajeCulqi(e.getResponseBodyAsString()), null, null);
            }
            log.error("Culqi respondió {}", e.getStatusCode());
            throw new PagoException(HttpStatus.BAD_GATEWAY, "La pasarela Culqi no está disponible. Intenta de nuevo.");
        } catch (RestClientException e) {
            log.error("Culqi no responde: {}", e.getMessage());
            throw new PagoException(HttpStatus.BAD_GATEWAY, "No se pudo contactar a la pasarela Culqi.");
        }
    }

    private String mensajeCulqi(String cuerpo) {
        try {
            JsonNode n = mapper.readTree(cuerpo);
            return n.path("user_message").asText(n.path("merchant_message").asText("La tarjeta fue rechazada."));
        } catch (Exception e) {
            return "La tarjeta fue rechazada.";
        }
    }
}
