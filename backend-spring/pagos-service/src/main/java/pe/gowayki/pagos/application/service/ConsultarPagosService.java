package pe.gowayki.pagos.application.service;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pe.gowayki.pagos.application.port.in.ConsultarPagosUseCase;
import pe.gowayki.pagos.application.port.out.BoletaPdfPort;
import pe.gowayki.pagos.application.port.out.PagoRepositoryPort;
import pe.gowayki.pagos.domain.exception.PagoException;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;
import pe.gowayki.pagos.application.port.in.CobrarPagoUseCase;

import java.time.LocalDate;
import java.util.*;

@Service
public class ConsultarPagosService implements ConsultarPagosUseCase {

    private final PagoRepositoryPort pagos;
    private final BoletaPdfPort boletas;
    private final CobrarPagoUseCase cobrar;

    public ConsultarPagosService(PagoRepositoryPort pagos, BoletaPdfPort boletas, CobrarPagoUseCase cobrar) {
        this.pagos = pagos;
        this.boletas = boletas;
        this.cobrar = cobrar;
    }

    @Override
    @Transactional(readOnly = true)
    public Pago buscar(Long id) {
        Pago pago = pagos.findById(id).orElseThrow(() ->
                new PagoException(HttpStatus.NOT_FOUND, "El pago " + id + " no existe."));
        // Inicializa la boleta dentro de la transacción (fetch LAZY).
        if (pago.getComprobante() != null) {
            pago.getComprobante().getCodigo();
        }
        return pago;
    }

    @Override
    public List<Pago> listar(UUID ordenCodigo) {
        return ordenCodigo != null
                ? pagos.findByOrdenCodigoOrderByCreadoDesc(ordenCodigo)
                : pagos.findTop50ByOrderByCreadoDesc();
    }

    @Override
    public List<Pago> pendientesDeSync() {
        return pagos.findPendientesSync();
    }

    @Override
    public Map<String, Object> reporte() {
        Map<String, Long> porEstado = new LinkedHashMap<>();
        for (EstadoPago e : EstadoPago.values()) porEstado.put(e.name(), 0L);
        for (Object[] fila : pagos.cantidadPorEstado()) {
            porEstado.put(((EstadoPago) fila[0]).name(), (Long) fila[1]);
        }
        List<Map<String, Object>> porDia = new ArrayList<>();
        for (Object[] fila : pagos.totalPorDia()) {
            porDia.add(Map.of("fecha", ((LocalDate) fila[0]).toString(), "total", fila[1], "pagos", fila[2]));
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("totalAprobado", pagos.totalAprobado().setScale(2));
        r.put("porEstado", porEstado);
        r.put("porDia", porDia);
        r.put("modo", cobrar.modo().name().toLowerCase());
        return r;
    }

    @Override
    public byte[] boletaPdf(Pago pago) {
        return boletas.generar(pago);
    }

    @Override
    public Pago boletaDeOrden(UUID ordenCodigo) {
        return pagos.findByOrdenCodigoOrderByCreadoDesc(ordenCodigo).stream()
                .filter(p -> p.getEstado() == EstadoPago.APROBADO && p.getComprobante() != null)
                .findFirst()
                .orElseThrow(() -> new PagoException(HttpStatus.NOT_FOUND, "Esta orden no tiene una boleta emitida."));
    }
}
