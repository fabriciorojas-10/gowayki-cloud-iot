package pe.gowayki.pagos.servicio;

import org.springframework.http.HttpStatus;

/** Error de negocio con su código HTTP y un mensaje en español para el usuario. */
public class PagoException extends RuntimeException {

    private final HttpStatus status;

    public PagoException(HttpStatus status, String mensaje) {
        super(mensaje);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
