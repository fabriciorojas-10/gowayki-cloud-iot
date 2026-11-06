package pe.gowayki.pagos.repositorio;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import pe.gowayki.pagos.dominio.EstadoPago;
import pe.gowayki.pagos.dominio.Pago;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public interface PagoRepository extends JpaRepository<Pago, Long> {

    List<Pago> findByOrdenCodigoOrderByCreadoDesc(UUID ordenCodigo);

    List<Pago> findTop50ByOrderByCreadoDesc();

    boolean existsByOrdenCodigoAndEstado(UUID ordenCodigo, EstadoPago estado);

    @Query("select coalesce(sum(p.monto), 0) from Pago p where p.estado = pe.gowayki.pagos.dominio.EstadoPago.APROBADO")
    BigDecimal totalAprobado();

    /** [estado, cantidad] */
    @Query("select p.estado, count(p) from Pago p group by p.estado")
    List<Object[]> cantidadPorEstado();

    /** [fecha, total, cantidad] de los pagos aprobados, por día */
    @Query("select cast(p.creado as LocalDate), sum(p.monto), count(p) from Pago p "
            + "where p.estado = pe.gowayki.pagos.dominio.EstadoPago.APROBADO "
            + "group by cast(p.creado as LocalDate) order by cast(p.creado as LocalDate)")
    List<Object[]> totalPorDia();
}
