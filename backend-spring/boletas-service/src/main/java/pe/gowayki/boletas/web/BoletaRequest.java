package pe.gowayki.boletas.web;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record BoletaRequest(
        @NotBlank String codigo,
        String serie,
        Integer numero,
        @NotNull BigDecimal subtotal,
        @NotNull BigDecimal igv,
        @NotNull BigDecimal total,
        String moneda,
        String email,
        String ruc,
        String razonSocial,
        String descripcion,
        String ordenCodigo,
        String referencia,
        String marcaTarjeta,
        String ultimos4,
        String emitido) {}
