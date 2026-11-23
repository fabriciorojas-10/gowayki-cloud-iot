package pe.gowayki.agente.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration
@EnableConfigurationProperties(AgenteProperties.class)
public class AgenteConfig {
    @Bean
    RestClient.Builder restClientBuilder() { return RestClient.builder(); }
}
