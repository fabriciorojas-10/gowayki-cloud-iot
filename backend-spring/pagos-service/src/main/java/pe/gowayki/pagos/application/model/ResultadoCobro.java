package pe.gowayki.pagos.application.model;

/** Resultado de la pasarela (Culqi o simulador). */
public record ResultadoCobro(boolean aprobado, String referencia, String mensaje, String ultimos4, String marca) {}
