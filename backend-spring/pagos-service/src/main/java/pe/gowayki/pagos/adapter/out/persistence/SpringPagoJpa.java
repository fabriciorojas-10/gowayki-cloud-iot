package pe.gowayki.pagos.adapter.out.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

interface SpringPagoJpa extends JpaRepository<Pago, Long> {
    List<Pago> findByOrdenCodigoOrderByCreadoDesc(UUID ordenCodigo);
    List<Pago> findTop50ByOrderByCreadoDesc();
    boolean existsByOrdenCodigoAndEstado(UUID ordenCodigo, EstadoPago estado);
    List<Pago> findByConfirmadoEnDjangoFalseOrderByCreadoAsc();

    @Query("select coalesce(sum(p.monto), 0) from Pago p where p.estado = pe.gowayki.pagos.domain.model.EstadoPago.APROBADO")
    BigDecimal totalAprobado();

    @Query("select p.estado, count(p) from Pago p group by p.estado")
    List<Object[]> cantidadPorEstado();

    @Query("select cast(p.creado as LocalDate), sum(p.monto), count(p) from Pago p "
            + "where p.estado = pe.gowayki.pagos.domain.model.EstadoPago.APROBADO "
            + "group by cast(p.creado as LocalDate) order by cast(p.creado as LocalDate)")
    List<Object[]> totalPorDia();
}
