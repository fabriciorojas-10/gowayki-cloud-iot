package pe.gowayki.pagos.application.service;

import org.springframework.stereotype.Service;
import pe.gowayki.pagos.application.port.in.ConsultarPagosUseCase;
import pe.gowayki.pagos.application.port.in.SincronizarPagoUseCase;
import pe.gowayki.pagos.application.port.out.OrdenGatewayPort;
import pe.gowayki.pagos.application.port.out.PagoRepositoryPort;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.util.Map;

@Service
public class SincronizarPagoService implements SincronizarPagoUseCase {

    private final ConsultarPagosUseCase consultas;
    private final OrdenGatewayPort django;
    private final PagoRepositoryPort pagos;

    public SincronizarPagoService(ConsultarPagosUseCase consultas, OrdenGatewayPort django, PagoRepositoryPort pagos) {
        this.consultas = consultas;
        this.django = django;
        this.pagos = pagos;
    }

    @Override
    public Pago sincronizar(Long id) {
        Pago pago = consultas.buscar(id);
        if (pago.isConfirmadoEnDjango()) return pago;
        Map<String, String> datos = pago.getEstado() == EstadoPago.APROBADO
                ? Map.of("estado", "pagada",
                         "referencia_pago", String.valueOf(pago.getReferencia()),
                         "comprobante", pago.getComprobante() != null ? pago.getComprobante().getCodigo() : "")
                : Map.of("estado", "fallida", "detalle_error", String.valueOf(pago.getMensaje()));
        pago.setConfirmadoEnDjango(django.confirmar(pago.getOrdenCodigo(), datos));
        return pagos.save(pago);
    }
}
