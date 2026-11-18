package pe.gowayki.pagos.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import pe.gowayki.pagos.adapter.in.web.mvc.BackofficeAuthInterceptor;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    private final PagosProperties props;
    private final BackofficeAuthInterceptor backofficeAuth;

    public WebConfig(PagosProperties props, BackofficeAuthInterceptor backofficeAuth) {
        this.props = props;
        this.backofficeAuth = backofficeAuth;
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

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(backofficeAuth).addPathPatterns("/backoffice/**")
                .excludePathPatterns("/backoffice/login", "/backoffice/login/**");
    }
}
