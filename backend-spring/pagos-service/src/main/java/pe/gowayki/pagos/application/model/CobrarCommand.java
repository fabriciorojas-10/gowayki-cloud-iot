package pe.gowayki.pagos.application.model;

import java.util.UUID;

/** Comando de entrada del caso de uso CobrarPago. */
public record CobrarCommand(UUID ordenCodigo, String token, String email) {}
