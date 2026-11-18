package pe.gowayki.pagos.application.port.out;

import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PagoRepositoryPort {
    Pago save(Pago pago);
    Optional<Pago> findById(Long id);
    List<Pago> findByOrdenCodigoOrderByCreadoDesc(UUID ordenCodigo);
    List<Pago> findTop50ByOrderByCreadoDesc();
    List<Pago> findPendientesSync();
    boolean existsByOrdenCodigoAndEstado(UUID ordenCodigo, EstadoPago estado);
    BigDecimal totalAprobado();
    List<Object[]> cantidadPorEstado();
    List<Object[]> totalPorDia();
    void deleteAll();
}
