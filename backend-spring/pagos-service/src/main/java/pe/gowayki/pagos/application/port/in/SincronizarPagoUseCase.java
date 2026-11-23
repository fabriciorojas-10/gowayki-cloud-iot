package pe.gowayki.pagos.application.port.in;

import pe.gowayki.pagos.domain.model.Pago;

/** Puerto de entrada: reintentar aviso a Django. */
public interface SincronizarPagoUseCase {
    Pago sincronizar(Long id);
}
