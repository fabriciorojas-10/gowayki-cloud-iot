package pe.gowayki.pagos.application.port.out;

import pe.gowayki.pagos.domain.model.Comprobante;

public interface ComprobanteRepositoryPort {
    Comprobante save(Comprobante c);
    int ultimoNumero(String serie);
    long count();
    void deleteAll();
    java.util.List<Comprobante> findAll();
}
