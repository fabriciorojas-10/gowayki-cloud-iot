package pe.gowayki.pagos.adapter.out.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import pe.gowayki.pagos.domain.model.Comprobante;

interface SpringComprobanteJpa extends JpaRepository<Comprobante, Long> {
    @Query("select coalesce(max(c.numero), 0) from Comprobante c where c.serie = :serie")
    int ultimoNumero(@Param("serie") String serie);
}
