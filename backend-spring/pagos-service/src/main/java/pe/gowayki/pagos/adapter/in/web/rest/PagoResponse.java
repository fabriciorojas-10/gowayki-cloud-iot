package pe.gowayki.pagos.adapter.in.web.rest;

import pe.gowayki.pagos.domain.model.Pago;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

public record PagoResponse(
        Long pagoId, UUID ordenCodigo, String estado, String mensaje, BigDecimal monto, String moneda,
        String modo, String referencia, String tarjeta, String comprobante, String boletaUrl,
        boolean confirmadoEnDjango, LocalDateTime creado) {

    public static PagoResponse desde(Pago p) {
        String tarjeta = p.getMarcaTarjeta() != null
                ? p.getMarcaTarjeta() + " •••• " + p.getUltimos4() : null;
        String codigo = p.getComprobante() != null ? p.getComprobante().getCodigo() : null;
        String boleta = codigo != null
                ? "/api/pagos/" + p.getId() + "/boleta.pdf?orden=" + p.getOrdenCodigo() : null;
        return new PagoResponse(p.getId(), p.getOrdenCodigo(), p.getEstado().name(), p.getMensaje(),
                p.getMonto(), p.getMoneda(), p.getModo().name().toLowerCase(), p.getReferencia(),
                tarjeta, codigo, boleta, p.isConfirmadoEnDjango(), p.getCreado());
    }
}
