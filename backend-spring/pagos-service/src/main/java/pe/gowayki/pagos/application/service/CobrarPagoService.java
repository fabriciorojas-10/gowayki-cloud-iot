package pe.gowayki.pagos.application.service;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import pe.gowayki.pagos.application.model.CobrarCommand;
import pe.gowayki.pagos.application.model.OrdenExterna;
import pe.gowayki.pagos.application.model.ResultadoCobro;
import pe.gowayki.pagos.application.port.in.CobrarPagoUseCase;
import pe.gowayki.pagos.application.port.out.ComprobanteRepositoryPort;
import pe.gowayki.pagos.application.port.out.OrdenGatewayPort;
import pe.gowayki.pagos.application.port.out.PagoRepositoryPort;
import pe.gowayki.pagos.application.port.out.PasarelaPagoPort;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.exception.PagoException;
import pe.gowayki.pagos.domain.model.Comprobante;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.ModoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.util.Map;

/**
 * Caso de uso (capa de aplicación / N-capas: servicio).
 * 1) Orden en Django 2) Cobro 3) Boleta 4) Confirmación.
 */
@Service
public class CobrarPagoService implements CobrarPagoUseCase {

    private final OrdenGatewayPort django;
    private final PasarelaPagoPort pasarela;
    private final PagoRepositoryPort pagos;
    private final ComprobanteRepositoryPort comprobantes;
    private final PagosProperties props;

    public CobrarPagoService(OrdenGatewayPort django, PasarelaPagoPort pasarela, PagoRepositoryPort pagos,
                             ComprobanteRepositoryPort comprobantes, PagosProperties props) {
        this.django = django;
        this.pasarela = pasarela;
        this.pagos = pagos;
        this.comprobantes = comprobantes;
        this.props = props;
    }

    @Override
    public ModoPago modo() { return pasarela.modo(); }

    @Override
    public Pago cobrar(CobrarCommand comando) {
        OrdenExterna orden = django.obtenerOrden(comando.ordenCodigo());
        if (orden.pagada() || pagos.existsByOrdenCodigoAndEstado(comando.ordenCodigo(), EstadoPago.APROBADO)) {
            throw new PagoException(HttpStatus.CONFLICT, "Esta orden ya está pagada.");
        }
        if (orden.anulada()) {
            throw new PagoException(HttpStatus.CONFLICT, "Esta orden fue anulada.");
        }
        String descripcion = descripcion(orden);
        ResultadoCobro r = pasarela.cobrar(orden.monto(), orden.moneda(), comando.email(), comando.token(), descripcion);

        Pago pago = new Pago(comando.ordenCodigo(), orden.monto(), orden.moneda(), comando.email(), modo());
        if (r.aprobado()) {
            pago.aprobar(r.referencia(), r.mensaje(), r.ultimos4(), r.marca());
            pago = pagos.save(pago);
            Comprobante boleta = emitirBoleta(pago, orden, descripcion);
            pago.setComprobante(boleta);
            pago.setConfirmadoEnDjango(django.confirmar(comando.ordenCodigo(), Map.of(
                    "estado", "pagada",
                    "referencia_pago", r.referencia(),
                    "comprobante", boleta.getCodigo())));
        } else {
            pago.rechazar(r.referencia(), r.mensaje(), r.ultimos4(), r.marca());
            pago = pagos.save(pago);
            pago.setConfirmadoEnDjango(django.confirmar(comando.ordenCodigo(), Map.of(
                    "estado", "fallida", "detalle_error", r.mensaje())));
        }
        return pagos.save(pago);
    }

    synchronized Comprobante emitirBoleta(Pago pago, OrdenExterna orden, String descripcion) {
        int numero = comprobantes.ultimoNumero(props.serieBoleta()) + 1;
        return comprobantes.save(new Comprobante(pago, props.serieBoleta(), numero,
                orden.ruc(), orden.empresa(), descripcion));
    }

    static String descripcion(OrdenExterna orden) {
        String plan = orden.plan().isBlank() ? "" : " – Plan " + orden.plan();
        return "Publicidad en paraderos digitales" + plan;
    }
}
