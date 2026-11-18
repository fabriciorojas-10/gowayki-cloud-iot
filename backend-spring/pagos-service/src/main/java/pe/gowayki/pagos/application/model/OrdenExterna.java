package pe.gowayki.pagos.application.model;

import com.fasterxml.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.UUID;

/** Orden leída desde Django (puerto de salida OrdenGatewayPort). */
public record OrdenExterna(
        UUID codigo, BigDecimal monto, String moneda, String estado,
        String email, String ruc, String empresa, String plan, String anuncio) {

    public static OrdenExterna desde(JsonNode n) {
        return new OrdenExterna(
                UUID.fromString(n.path("codigo").asText()),
                new BigDecimal(n.path("monto").asText("0")),
                n.path("moneda").asText("PEN"),
                n.path("estado").asText(),
                n.path("email").asText(""),
                n.path("ruc").asText(""),
                n.path("empresa_nombre").asText(""),
                n.path("plan").asText(""),
                n.path("anuncio").asText(""));
    }

    public boolean pagada() { return "pagada".equalsIgnoreCase(estado); }
    public boolean anulada() { return "anulada".equalsIgnoreCase(estado); }
}
