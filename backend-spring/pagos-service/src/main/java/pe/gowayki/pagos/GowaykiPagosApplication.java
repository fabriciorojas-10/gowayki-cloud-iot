package pe.gowayki.pagos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

import java.util.TimeZone;

/**
 * Microservicio de pagos del Paradero Digital.
 * Arquitectura hexagonal: adapters (web REST/MVC, JPA, Culqi, Django, boletas)
 * alrededor de casos de uso en application/.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class GowaykiPagosApplication {

    public static void main(String[] args) {
        TimeZone.setDefault(TimeZone.getTimeZone(
                System.getenv().getOrDefault("APP_TIMEZONE", "America/Lima")));
        SpringApplication.run(GowaykiPagosApplication.class, args);
    }
}
