package pe.gowayki.pagos.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/** Propiedades "gowayki.*" de application.yml (se llenan con variables de entorno). */
@ConfigurationProperties(prefix = "gowayki")
public record PagosProperties(
        String djangoUrl,
        String internalToken,
        String culqiSecretKey,
        String culqiPublicKey,
        String culqiUrl,
        List<String> corsOrigins,
        String serieBoleta) {

    /** Sin llave secreta de Culqi el servicio trabaja en modo simulado. */
    public boolean modoCulqi() {
        return culqiSecretKey != null && !culqiSecretKey.isBlank();
    }
}
