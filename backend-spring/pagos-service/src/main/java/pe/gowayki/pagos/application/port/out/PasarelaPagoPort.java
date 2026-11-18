package pe.gowayki.pagos.application.port.out;

import pe.gowayki.pagos.application.model.ResultadoCobro;
import pe.gowayki.pagos.domain.model.ModoPago;

import java.math.BigDecimal;

/** Puerto de salida hacia la pasarela (Culqi o simulador). */
public interface PasarelaPagoPort {
    ModoPago modo();
    ResultadoCobro cobrar(BigDecimal monto, String moneda, String email, String token, String descripcion);
}
