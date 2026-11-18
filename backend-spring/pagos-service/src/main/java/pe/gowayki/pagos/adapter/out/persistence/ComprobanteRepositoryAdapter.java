package pe.gowayki.pagos.adapter.out.persistence;

import org.springframework.stereotype.Component;
import pe.gowayki.pagos.application.port.out.ComprobanteRepositoryPort;
import pe.gowayki.pagos.domain.model.Comprobante;

import java.util.List;

@Component
public class ComprobanteRepositoryAdapter implements ComprobanteRepositoryPort {
    private final SpringComprobanteJpa jpa;
    public ComprobanteRepositoryAdapter(SpringComprobanteJpa jpa) { this.jpa = jpa; }
    @Override public Comprobante save(Comprobante c) { return jpa.save(c); }
    @Override public int ultimoNumero(String serie) { return jpa.ultimoNumero(serie); }
    @Override public long count() { return jpa.count(); }
    @Override public void deleteAll() { jpa.deleteAll(); }
    @Override public List<Comprobante> findAll() { return jpa.findAll(); }
}
