package pe.gowayki.pagos.servicio;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import pe.gowayki.pagos.config.PagosProperties;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class ClientesExternosTest {

    final PagosProperties props = new PagosProperties("http://django.test", "tok", "sk_test_x", "pk_test_x",
            "https://api.culqi.test/v2/charges", List.of(), "B001");

    @Test
    void luhn() {
        assertThat(SimuladorPagos.luhnValido("4111111111111111")).isTrue();
        assertThat(SimuladorPagos.luhnValido("4000000000000002")).isTrue();
        assertThat(SimuladorPagos.luhnValido("4111111111111112")).isFalse();
        assertThat(SimuladorPagos.marca("5555555555554444")).isEqualTo("Mastercard");
    }

    @Test
    void djangoClientLeeLaOrdenYConfirma() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        UUID codigo = UUID.randomUUID();
        server.expect(requestTo("http://django.test/api/interno/ordenes/" + codigo + "/"))
                .andExpect(header("X-Internal-Token", "tok"))
                .andRespond(withSuccess("""
                        {"codigo":"%s","monto":"59.00","moneda":"PEN","estado":"pendiente","email":"a@b.pe",
                         "ruc":"20123456789","empresa_nombre":"Café Misti","plan":"Básico","anuncio":"Promo"}
                        """.formatted(codigo), MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://django.test/api/interno/ordenes/" + codigo + "/confirmar/"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(jsonPath("$.estado").value("pagada"))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        DjangoClient client = new DjangoClient(builder, props);
        OrdenDjango orden = client.obtenerOrden(codigo);
        assertThat(orden.monto()).isEqualByComparingTo("59.00");
        assertThat(orden.empresa()).isEqualTo("Café Misti");
        assertThat(client.confirmar(codigo, Map.of("estado", "pagada"))).isTrue();
        server.verify();
    }

    @Test
    void djangoClientOrdenInexistenteDa404() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo(org.hamcrest.Matchers.startsWith("http://django.test/api/interno/ordenes/")))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));
        DjangoClient client = new DjangoClient(builder, props);
        assertThatThrownBy(() -> client.obtenerOrden(UUID.randomUUID()))
                .isInstanceOf(PagoException.class)
                .extracting("status").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void culqiEnviaCentimosYLeeElCargo() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("https://api.culqi.test/v2/charges"))
                .andExpect(header("Authorization", "Bearer sk_test_x"))
                .andExpect(jsonPath("$.amount").value(11800))
                .andExpect(jsonPath("$.source_id").value("tkn_test_123"))
                .andRespond(withSuccess("""
                        {"id":"chr_test_abc","outcome":{"user_message":"Su compra ha sido exitosa."},
                         "source":{"card_number":"411111******1111","iin":{"card_brand":"Visa"}}}
                        """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.culqi.test/v2/charges"))
                .andRespond(withBadRequest().contentType(MediaType.APPLICATION_JSON)
                        .body("{\"object\":\"error\",\"user_message\":\"Su tarjeta no tiene fondos suficientes.\"}"));
        CulqiClient culqi = new CulqiClient(builder, props);
        ResultadoCobro ok = culqi.cobrar(new BigDecimal("118.00"), "PEN", "a@b.pe", "tkn_test_123", "Plan");
        assertThat(ok.aprobado()).isTrue();
        assertThat(ok.referencia()).isEqualTo("chr_test_abc");
        assertThat(ok.ultimos4()).isEqualTo("1111");
        ResultadoCobro no = culqi.cobrar(new BigDecimal("118.00"), "PEN", "a@b.pe", "tkn_test_456", "Plan");
        assertThat(no.aprobado()).isFalse();
        assertThat(no.mensaje()).contains("fondos");
        server.verify();
    }
}
