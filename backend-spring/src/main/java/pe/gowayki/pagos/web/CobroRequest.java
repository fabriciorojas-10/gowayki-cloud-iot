package pe.gowayki.pagos.web;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/** Lo que envía el navegador: el código de la orden de Django, el token de la tarjeta y el correo. El monto NO. */
public record CobroRequest(
        @NotNull(message = "Falta el código de la orden.") UUID ordenCodigo,
        @NotBlank(message = "Falta el token de la tarjeta.") @Size(max = 64, message = "Token demasiado largo.") String token,
        @NotBlank(message = "Falta el correo.") @Email(message = "El correo no es válido.") String email) {
}
