package pe.gowayki.pagos.adapter.out.persistence;

import org.springframework.stereotype.Component;
import pe.gowayki.pagos.application.port.out.PagoRepositoryPort;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Adaptador de salida: Spring Data JPA → puerto PagoRepositoryPort. */
@Component
public class PagoRepositoryAdapter implements PagoRepositoryPort {
    private final SpringPagoJpa jpa;
    public PagoRepositoryAdapter(SpringPagoJpa jpa) { this.jpa = jpa; }
    @Override public Pago save(Pago pago) { return jpa.save(pago); }
    @Override public Optional<Pago> findById(Long id) { return jpa.findById(id); }
    @Override public List<Pago> findByOrdenCodigoOrderByCreadoDesc(UUID ordenCodigo) { return jpa.findByOrdenCodigoOrderByCreadoDesc(ordenCodigo); }
    @Override public List<Pago> findTop50ByOrderByCreadoDesc() { return jpa.findTop50ByOrderByCreadoDesc(); }
    @Override public List<Pago> findPendientesSync() { return jpa.findByConfirmadoEnDjangoFalseOrderByCreadoAsc(); }
    @Override public boolean existsByOrdenCodigoAndEstado(UUID ordenCodigo, EstadoPago estado) { return jpa.existsByOrdenCodigoAndEstado(ordenCodigo, estado); }
    @Override public BigDecimal totalAprobado() { return jpa.totalAprobado(); }
    @Override public List<Object[]> cantidadPorEstado() { return jpa.cantidadPorEstado(); }
    @Override public List<Object[]> totalPorDia() { return jpa.totalPorDia(); }
    @Override public void deleteAll() { jpa.deleteAll(); }
}
