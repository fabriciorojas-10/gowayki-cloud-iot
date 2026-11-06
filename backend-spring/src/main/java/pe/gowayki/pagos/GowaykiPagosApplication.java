package pe.gowayki.pagos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

import java.util.TimeZone;

/** Servicio de pagos del Paradero Digital GoWayki: cobra con Culqi, emite la boleta y avisa a Django. */
@SpringBootApplication
@ConfigurationPropertiesScan
public class GowaykiPagosApplication {

    public static void main(String[] args) {
        // Fechas de pagos y boletas en hora de Perú, sin importar la zona del servidor
        TimeZone.setDefault(TimeZone.getTimeZone(System.getenv().getOrDefault("APP_TIMEZONE", "America/Lima")));
        SpringApplication.run(GowaykiPagosApplication.class, args);
    }
}
