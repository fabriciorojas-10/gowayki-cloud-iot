package pe.gowayki.pagos.application.port.in;

import pe.gowayki.pagos.domain.model.Pago;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Puerto de entrada: consultas y reportes. */
public interface ConsultarPagosUseCase {
    Pago buscar(Long id);
    List<Pago> listar(UUID ordenCodigo);
    List<Pago> pendientesDeSync();
    Map<String, Object> reporte();
    byte[] boletaPdf(Pago pago);
    Pago boletaDeOrden(UUID ordenCodigo);
}
