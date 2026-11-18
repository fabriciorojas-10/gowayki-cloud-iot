package pe.gowayki.agente;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Microservicio agente (Programación Orientada a Agentes).
 * Percibe pagos no confirmados y actúa reintentando la sincronización con Django.
 */
@SpringBootApplication
@EnableScheduling
public class GowaykiAgenteApplication {
    public static void main(String[] args) {
        SpringApplication.run(GowaykiAgenteApplication.class, args);
    }
}
