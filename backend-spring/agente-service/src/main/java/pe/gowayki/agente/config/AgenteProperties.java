package pe.gowayki.agente.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "gowayki.agente")
public record AgenteProperties(String pagosUrl, String internalToken, long intervaloMs) {}
