package pe.gowayki.pagos.servicio;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.dominio.Comprobante;
import pe.gowayki.pagos.dominio.EstadoPago;
import pe.gowayki.pagos.dominio.ModoPago;
import pe.gowayki.pagos.dominio.Pago;
import pe.gowayki.pagos.repositorio.ComprobanteRepository;
import pe.gowayki.pagos.repositorio.PagoRepository;

import java.util.Map;
import java.util.UUID;

/**
 * Flujo del cobro: 1) pide la orden a Django (el monto nunca lo decide el navegador), 2) cobra con Culqi
 * o el simulador, 3) guarda el pago y emite la boleta, 4) avisa a Django para activar la campaña.
 */
@Service
public class PagoService {

    private final DjangoClient django;
    private final CulqiClient culqi;
    private final SimuladorPagos simulador;
    private final PagoRepository pagos;
    private final ComprobanteRepository comprobantes;
    private final PagosProperties props;

    public PagoService(DjangoClient django, CulqiClient culqi, SimuladorPagos simulador, PagoRepository pagos,
                       ComprobanteRepository comprobantes, PagosProperties props) {
        this.django = django;
        this.culqi = culqi;
        this.simulador = simulador;
        this.pagos = pagos;
        this.comprobantes = comprobantes;
        this.props = props;
    }

    public ModoPago modo() {
        return props.modoCulqi() ? ModoPago.CULQI : ModoPago.SIMULADO;
    }

    public Pago cobrar(UUID ordenCodigo, String token, String email) {
        OrdenDjango orden = django.obtenerOrden(ordenCodigo);
        if (orden.pagada() || pagos.existsByOrdenCodigoAndEstado(ordenCodigo, EstadoPago.APROBADO)) {
            throw new PagoException(HttpStatus.CONFLICT, "Esta orden ya está pagada.");
        }
        if (orden.anulada()) {
            throw new PagoException(HttpStatus.CONFLICT, "Esta orden fue anulada.");
        }
        String descripcion = descripcion(orden);
        ResultadoCobro r = modo() == ModoPago.CULQI
                ? culqi.cobrar(orden.monto(), orden.moneda(), email, token, descripcion)
                : simulador.cobrar(token);

        Pago pago = new Pago(ordenCodigo, orden.monto(), orden.moneda(), email, modo());
        if (r.aprobado()) {
            pago.aprobar(r.referencia(), r.mensaje(), r.ultimos4(), r.marca());
            pago = pagos.save(pago);
            Comprobante boleta = emitirBoleta(pago, orden, descripcion);
            pago.setComprobante(boleta);
            pago.setConfirmadoEnDjango(django.confirmar(ordenCodigo, Map.of(
                    "estado", "pagada", "referencia_pago", r.referencia(), "comprobante", boleta.getCodigo())));
        } else {
            pago.rechazar(r.referencia(), r.mensaje(), r.ultimos4(), r.marca());
            pago = pagos.save(pago);
            pago.setConfirmadoEnDjango(django.confirmar(ordenCodigo, Map.of(
                    "estado", "fallida", "detalle_error", r.mensaje())));
        }
        return pagos.save(pago);
    }

    /** Correlativo de la serie B001 (synchronized para no repetir números con dos pagos simultáneos). */
    synchronized Comprobante emitirBoleta(Pago pago, OrdenDjango orden, String descripcion) {
        int numero = comprobantes.ultimoNumero(props.serieBoleta()) + 1;
        return comprobantes.save(new Comprobante(pago, props.serieBoleta(), numero,
                orden.ruc(), orden.empresa(), descripcion));
    }

    /** Reintenta avisar a Django un pago que quedó sin confirmar. */
    public Pago sincronizar(Long id) {
        Pago pago = buscar(id);
        if (pago.isConfirmadoEnDjango()) {
            return pago;
        }
        Map<String, String> datos = pago.getEstado() == EstadoPago.APROBADO
                ? Map.of("estado", "pagada", "referencia_pago", pago.getReferencia(), "comprobante",
                         pago.getComprobante() != null ? pago.getComprobante().getCodigo() : "")
                : Map.of("estado", "fallida", "detalle_error", String.valueOf(pago.getMensaje()));
        pago.setConfirmadoEnDjango(django.confirmar(pago.getOrdenCodigo(), datos));
        return pagos.save(pago);
    }

    public Pago buscar(Long id) {
        return pagos.findById(id).orElseThrow(() -> new PagoException(HttpStatus.NOT_FOUND, "El pago " + id + " no existe."));
    }

    static String descripcion(OrdenDjango orden) {
        String plan = orden.plan().isBlank() ? "" : " – Plan " + orden.plan();
        return "Publicidad en paraderos digitales" + plan;
    }
}
