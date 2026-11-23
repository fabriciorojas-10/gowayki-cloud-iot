package pe.gowayki.pagos.adapter.out;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pe.gowayki.pagos.adapter.out.django.DjangoOrdenAdapter;
import pe.gowayki.pagos.adapter.out.pasarela.CulqiAdapter;
import pe.gowayki.pagos.adapter.out.pasarela.SimuladorPagosAdapter;
import pe.gowayki.pagos.application.model.OrdenExterna;
import pe.gowayki.pagos.application.model.ResultadoCobro;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.exception.PagoException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class ClientesExternosTest {

    final PagosProperties props = new PagosProperties(
            "http://django.test", "tok", "sk_test_x", "pk_test_x",
            "https://api.culqi.test/v2/charges", List.of(), "B001", "");

    @Test
    void luhn() {
        assertThat(SimuladorPagosAdapter.luhnValido("4111111111111111")).isTrue();
        assertThat(SimuladorPagosAdapter.luhnValido("4111111111111112")).isFalse();
        assertThat(SimuladorPagosAdapter.marca("5555555555554444")).isEqualTo("Mastercard");
    }

    @Test
    void djangoClientLeeLaOrdenYConfirma() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        UUID codigo = UUID.randomUUID();
        String body = String.format(
                "{\"codigo\":\"%s\",\"monto\":\"59.00\",\"moneda\":\"PEN\",\"estado\":\"pendiente\",\"email\":\"a@b.pe\","
                + "\"ruc\":\"20123456789\",\"empresa_nombre\":\"Cafe Misti\",\"plan\":\"Basico\",\"anuncio\":\"Promo\"}",
                codigo);
        server.expect(requestTo("http://django.test/api/interno/ordenes/" + codigo + "/"))
                .andExpect(header("X-Internal-Token", "tok"))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://django.test/api/interno/ordenes/" + codigo + "/confirmar/"))
                .andExpect(method(HttpMethod.POST))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        DjangoOrdenAdapter client = new DjangoOrdenAdapter(builder, props);
        OrdenExterna orden = client.obtenerOrden(codigo);
        assertThat(orden.monto()).isEqualByComparingTo("59.00");
        assertThat(client.confirmar(codigo, Map.of("estado", "pagada"))).isTrue();
        server.verify();
    }

    @Test
    void culqiEnviaCentimosYLeeElCargo() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        String okBody = "{\"id\":\"chr_test_abc\",\"outcome\":{\"user_message\":\"OK\"},"
                + "\"source\":{\"card_number\":\"411111******1111\",\"iin\":{\"card_brand\":\"Visa\"}}}";
        server.expect(requestTo("https://api.culqi.test/v2/charges"))
                .andExpect(header("Authorization", "Bearer sk_test_x"))
                .andExpect(jsonPath("$.amount").value(11800))
                .andRespond(withSuccess(okBody, MediaType.APPLICATION_JSON));
        CulqiAdapter culqi = new CulqiAdapter(builder, props);
        ResultadoCobro ok = culqi.cobrar(new BigDecimal("118.00"), "PEN", "a@b.pe", "tkn_test_123", "Plan");
        assertThat(ok.aprobado()).isTrue();
        assertThat(ok.referencia()).isEqualTo("chr_test_abc");
        server.verify();
    }

    @Test
    void djangoOrdenInexistente() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(org.hamcrest.Matchers.startsWith("http://django.test/api/interno/ordenes/")))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));
        DjangoOrdenAdapter client = new DjangoOrdenAdapter(builder, props);
        assertThatThrownBy(() -> client.obtenerOrden(UUID.randomUUID()))
                .isInstanceOf(PagoException.class);
    }
}
