package pe.gowayki.pagos.application.port.out;

import pe.gowayki.pagos.application.model.OrdenExterna;

import java.util.Map;
import java.util.UUID;

/** Puerto de salida hacia Django (órdenes internas). */
public interface OrdenGatewayPort {
    OrdenExterna obtenerOrden(UUID codigo);
    boolean confirmar(UUID codigo, Map<String, String> resultado);
}
