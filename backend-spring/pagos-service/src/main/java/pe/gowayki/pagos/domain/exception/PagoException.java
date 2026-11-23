package pe.gowayki.pagos.domain.exception;

import org.springframework.http.HttpStatus;

/** Error de negocio del dominio de pagos (se traduce a HTTP en el adapter REST). */
public class PagoException extends RuntimeException {
    private final HttpStatus status;

    public PagoException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() { return status; }
}
