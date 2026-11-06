package pe.gowayki.pagos.web;

import pe.gowayki.pagos.dominio.Pago;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/** Resultado de un pago. boletaUrl ya incluye el código de la orden, así el navegador puede descargarla. */
public record PagoResponse(Long pagoId, UUID ordenCodigo, String estado, String mensaje, BigDecimal monto,
                           String moneda, String modo, String referencia, String tarjeta, String comprobante,
                           String boletaUrl, boolean confirmadoEnDjango, LocalDateTime creado) {

    public static PagoResponse desde(Pago p) {
        String comprobante = p.getComprobante() != null ? p.getComprobante().getCodigo() : null;
        String boleta = comprobante != null
                ? "/api/pagos/" + p.getId() + "/boleta.pdf?orden=" + p.getOrdenCodigo() : null;
        String tarjeta = p.getUltimos4() != null ? p.getMarcaTarjeta() + " •••• " + p.getUltimos4() : null;
        return new PagoResponse(p.getId(), p.getOrdenCodigo(), p.getEstado().name(), p.getMensaje(), p.getMonto(),
                p.getMoneda(), p.getModo().name().toLowerCase(), p.getReferencia(), tarjeta, comprobante, boleta,
                p.isConfirmadoEnDjango(), p.getCreado());
    }
}
