package pe.gowayki.pagos.application.port.out;

import pe.gowayki.pagos.domain.model.Pago;

/** Puerto de salida: generar PDF (microservicio boletas o adaptador local). */
public interface BoletaPdfPort {
    byte[] generar(Pago pago);
}
