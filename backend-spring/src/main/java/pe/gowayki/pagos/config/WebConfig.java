package pe.gowayki.pagos.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** CORS: el frontend React del paradero (y los subdominios de cada integrante) llaman a este servicio. */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final PagosProperties props;

    public WebConfig(PagosProperties props) {
        this.props = props;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/pagos/**")
                .allowedOriginPatterns(props.corsOrigins().toArray(String[]::new))
                .allowedMethods("GET", "POST", "OPTIONS")
                .allowedHeaders("*")
                .exposedHeaders("Content-Disposition")
                .maxAge(3600);
    }
}
