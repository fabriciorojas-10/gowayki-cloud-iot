package pe.gowayki.pagos.adapter.in.web.rest;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record CobroRequest(
        @NotNull(message = "La orden es obligatoria") UUID ordenCodigo,
        @NotBlank(message = "El token de tarjeta es obligatorio") String token,
        @NotBlank(message = "El correo es obligatorio") @Email(message = "Correo inválido") String email) {}
