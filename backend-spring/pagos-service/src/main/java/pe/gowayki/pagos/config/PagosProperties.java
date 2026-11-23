package pe.gowayki.pagos.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "gowayki")
public record PagosProperties(
        String djangoUrl,
        String internalToken,
        String culqiSecretKey,
        String culqiPublicKey,
        String culqiUrl,
        List<String> corsOrigins,
        String serieBoleta,
        String boletasUrl) {

    public boolean modoCulqi() {
        return culqiSecretKey != null && !culqiSecretKey.isBlank();
    }

    /** Si hay URL del microservicio de boletas se usa HTTP; si no, adaptador local (tests/dev). */
    public boolean boletasRemotas() {
        return boletasUrl != null && !boletasUrl.isBlank();
    }
}
