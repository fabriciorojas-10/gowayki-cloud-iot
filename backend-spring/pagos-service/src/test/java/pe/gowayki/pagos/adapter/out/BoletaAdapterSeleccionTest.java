package pe.gowayki.pagos.adapter.out;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.web.client.RestClient;

import pe.gowayki.pagos.adapter.out.boletas.BoletasHttpAdapter;
import pe.gowayki.pagos.adapter.out.boletas.LocalBoletaPdfAdapter;
import pe.gowayki.pagos.application.port.out.BoletaPdfPort;
import pe.gowayki.pagos.config.PagosProperties;

/**
 * Un solo adaptador de boletas a la vez: el microservicio boletas-service si hay BOLETAS_URL,
 * o el PDF local si no. Antes, con BOLETAS_URL definida se cargaban los dos y pagos-service
 * no arrancaba ("expected single matching bean but found 2").
 */
class BoletaAdapterSeleccionTest {

    private ApplicationContextRunner contexto(String boletasUrl) {
        return new ApplicationContextRunner()
                .withBean(RestClient.Builder.class, RestClient::builder)
                .withBean(PagosProperties.class, () -> new PagosProperties(
                        "http://django", "token", "", "", "http://culqi", List.of(), "B001", boletasUrl))
                .withPropertyValues("gowayki.boletas-url=" + (boletasUrl == null ? "" : boletasUrl))
                .withUserConfiguration(LocalBoletaPdfAdapter.class, BoletasHttpAdapter.class);
    }

    @Test
    void conBoletasUrlUsaSoloElMicroservicio() {
        contexto("http://127.0.0.1:8082").run(ctx -> {
            assertThat(ctx).hasNotFailed();
            assertThat(ctx).hasSingleBean(BoletaPdfPort.class);
            assertThat(ctx.getBean(BoletaPdfPort.class)).isInstanceOf(BoletasHttpAdapter.class);
        });
    }

    @Test
    void sinBoletasUrlUsaSoloElPdfLocal() {
        contexto("").run(ctx -> {
            assertThat(ctx).hasSingleBean(BoletaPdfPort.class);
            assertThat(ctx.getBean(BoletaPdfPort.class)).isInstanceOf(LocalBoletaPdfAdapter.class);
        });
    }

    @Test
    void sinLaPropiedadUsaElPdfLocal() {
        new ApplicationContextRunner()
                .withBean(RestClient.Builder.class, RestClient::builder)
                .withUserConfiguration(LocalBoletaPdfAdapter.class, BoletasHttpAdapter.class)
                .run(ctx -> {
                    assertThat(ctx).hasSingleBean(BoletaPdfPort.class);
                    assertThat(ctx.getBean(BoletaPdfPort.class)).isInstanceOf(LocalBoletaPdfAdapter.class);
                });
    }
}
