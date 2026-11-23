package pe.gowayki.boletas;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Microservicio de boletas PDF (desacoplado del cobro). */
@SpringBootApplication
public class GowaykiBoletasApplication {
    public static void main(String[] args) {
        SpringApplication.run(GowaykiBoletasApplication.class, args);
    }
}
