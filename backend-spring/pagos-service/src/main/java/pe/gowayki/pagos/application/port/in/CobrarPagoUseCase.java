package pe.gowayki.pagos.application.port.in;

import pe.gowayki.pagos.application.model.CobrarCommand;
import pe.gowayki.pagos.domain.model.ModoPago;
import pe.gowayki.pagos.domain.model.Pago;

/** Puerto de entrada: cobrar una orden. */
public interface CobrarPagoUseCase {
    Pago cobrar(CobrarCommand comando);
    ModoPago modo();
}
