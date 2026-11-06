package pe.gowayki.pagos.servicio;

import com.fasterxml.jackson.databind.JsonNode;

import java.math.BigDecimal;
import java.util.UUID;

/** Datos de la orden tal como los devuelve Django en /api/interno/ordenes/{codigo}/. */
public record OrdenDjango(UUID codigo, BigDecimal monto, String moneda, String estado, String email,
                          String ruc, String empresa, String plan, String anuncio) {

    static OrdenDjango desde(JsonNode n) {
        return new OrdenDjango(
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

    public boolean pagada() {
        return "pagada".equals(estado);
    }

    public boolean anulada() {
        return "anulada".equals(estado);
    }
}
