package pe.gowayki.pagos.servicio;

/** Respuesta de la pasarela (Culqi o simulador). */
public record ResultadoCobro(boolean aprobado, String referencia, String mensaje, String ultimos4, String marca) {
}
