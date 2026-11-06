package pe.gowayki.pagos.servicio;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Pasarela simulada (cuando no hay CULQI_SECRET_KEY). El frontend envía el token "sim_" + número de tarjeta.
 * Valida el número con el algoritmo de Luhn y rechaza la tarjeta de prueba 4000 0000 0000 0002.
 */
@Component
public class SimuladorPagos {

    public static final String TARJETA_SIN_FONDOS = "4000000000000002";

    public ResultadoCobro cobrar(String token) {
        if (token == null || !token.startsWith("sim_")) {
            throw new PagoException(HttpStatus.BAD_REQUEST, "Token inválido para el modo simulado (usa sim_<número de tarjeta>).");
        }
        String numero = token.substring(4).replaceAll("[\\s-]", "");
        if (!numero.matches("\\d{13,19}") || !luhnValido(numero)) {
            throw new PagoException(HttpStatus.BAD_REQUEST, "El número de tarjeta no es válido.");
        }
        String ultimos4 = numero.substring(numero.length() - 4);
        String marca = marca(numero);
        String referencia = "sim_" + UUID.randomUUID().toString().replace("-", "").substring(0, 14);
        if (TARJETA_SIN_FONDOS.equals(numero)) {
            return new ResultadoCobro(false, referencia, "Tarjeta rechazada: fondos insuficientes.", ultimos4, marca);
        }
        return new ResultadoCobro(true, referencia, "Pago aprobado (modo simulado).", ultimos4, marca);
    }

    /** Algoritmo de Luhn: detecta números de tarjeta mal escritos. */
    static boolean luhnValido(String numero) {
        int suma = 0;
        boolean doblar = false;
        for (int i = numero.length() - 1; i >= 0; i--) {
            int d = numero.charAt(i) - '0';
            if (doblar) {
                d *= 2;
                if (d > 9) d -= 9;
            }
            suma += d;
            doblar = !doblar;
        }
        return suma % 10 == 0;
    }

    static String marca(String numero) {
        if (numero.startsWith("4")) return "Visa";
        if (numero.matches("^(5[1-5]|2[2-7]).*")) return "Mastercard";
        if (numero.matches("^3[47].*")) return "American Express";
        if (numero.matches("^3(0[0-5]|[68]).*")) return "Diners Club";
        return "Tarjeta";
    }
}
