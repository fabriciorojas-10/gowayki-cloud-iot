package pe.gowayki.pagos.adapter.in.web.rest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import pe.gowayki.pagos.application.model.OrdenExterna;
import pe.gowayki.pagos.application.port.out.ComprobanteRepositoryPort;
import pe.gowayki.pagos.application.port.out.OrdenGatewayPort;
import pe.gowayki.pagos.application.port.out.PagoRepositoryPort;

import java.math.BigDecimal;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PagoRestControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PagoRepositoryPort pagos;
    @Autowired ComprobanteRepositoryPort comprobantes;
    @MockBean OrdenGatewayPort django;

    UUID codigo;

    @BeforeEach
    void preparar() {
        comprobantes.deleteAll();
        pagos.deleteAll();
        codigo = UUID.randomUUID();
        when(django.obtenerOrden(codigo)).thenReturn(orden("pendiente"));
        when(django.confirmar(eq(codigo), any())).thenReturn(true);
    }

    OrdenExterna orden(String estado) {
        return new OrdenExterna(codigo, new BigDecimal("118.00"), "PEN", estado, "ventas@cafemisti.pe",
                "20123456789", "Cafe Misti SAC", "Basico", "Promo desayuno");
    }

    String cuerpo(String token) {
        return String.format(
                "{\"ordenCodigo\":\"%s\",\"token\":\"%s\",\"email\":\"ventas@cafemisti.pe\"}",
                codigo, token);
    }

    MvcResult cobrar(String token) throws Exception {
        return mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo(token)))
                .andReturn();
    }

    long pagoIdDe(String json) {
        int i = json.indexOf("\"pagoId\":") + 9;
        StringBuilder n = new StringBuilder();
        while (i < json.length() && Character.isDigit(json.charAt(i))) {
            n.append(json.charAt(i++));
        }
        return Long.parseLong(n.toString());
    }

    @Test
    void configIndicaModoSimulado() throws Exception {
        mvc.perform(get("/api/pagos/config")).andExpect(status().isOk())
                .andExpect(jsonPath("$.modo").value("simulado"));
    }

    @Test
    void cobroSimuladoAprobadoEmiteBoletaYConfirmaEnDjango() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4111111111111111")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.estado").value("APROBADO"))
                .andExpect(jsonPath("$.monto").value(118.00))
                .andExpect(jsonPath("$.comprobante").value("B001-00000001"))
                .andExpect(jsonPath("$.confirmadoEnDjango").value(true));
        verify(django).confirmar(eq(codigo), argThat((Map<String, String> m) ->
                "pagada".equals(m.get("estado")) && "B001-00000001".equals(m.get("comprobante"))));
        assertThat(comprobantes.findAll().get(0).getSubtotal()).isEqualByComparingTo("100.00");
    }

    @Test
    void tarjetaSinFondosSeRechazaYAvisaFallida() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4000000000000002")))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.estado").value("RECHAZADO"));
        verify(django).confirmar(eq(codigo), argThat((Map<String, String> m) -> "fallida".equals(m.get("estado"))));
        assertThat(comprobantes.count()).isZero();
    }

    @Test
    void numeroQueNoPasaLuhnDa400() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4111111111111112")))
                .andExpect(status().isBadRequest());
        verify(django, never()).confirmar(any(), any());
    }

    @Test
    void ordenYaPagadaEnDjangoDa409() throws Exception {
        when(django.obtenerOrden(codigo)).thenReturn(orden("pagada"));
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4111111111111111")))
                .andExpect(status().isConflict());
    }

    @Test
    void segundoCobroDeLaMismaOrdenDa409() throws Exception {
        assertThat(cobrar("sim_4111111111111111").getResponse().getStatus()).isEqualTo(201);
        assertThat(cobrar("sim_5555555555554444").getResponse().getStatus()).isEqualTo(409);
    }

    @Test
    void boletaPdfConCodigoDeOrden() throws Exception {
        String json = cobrar("sim_4111111111111111").getResponse().getContentAsString();
        long id = pagoIdDe(json);
        MvcResult r = mvc.perform(get("/api/pagos/{id}/boleta.pdf", id).param("orden", codigo.toString()))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn();
        assertThat(new String(r.getResponse().getContentAsByteArray(), 0, 5)).isEqualTo("%PDF-");
    }

    @Test
    void reporteYListadoSoloConTokenInterno() throws Exception {
        cobrar("sim_4111111111111111");
        mvc.perform(get("/api/pagos/reporte")).andExpect(status().isForbidden());
        mvc.perform(get("/api/pagos/reporte").header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAprobado").value(118.00));
    }

    @Test
    void sincronizarReintentaElAvisoADjango() throws Exception {
        when(django.confirmar(eq(codigo), any())).thenReturn(false, true);
        String json = cobrar("sim_4111111111111111").getResponse().getContentAsString();
        long id = pagoIdDe(json);
        mvc.perform(post("/api/pagos/{id}/sincronizar", id).header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.confirmadoEnDjango").value(true));
    }

    @Test
    void pendientesSyncEndpoint() throws Exception {
        when(django.confirmar(eq(codigo), any())).thenReturn(false);
        cobrar("sim_4111111111111111");
        mvc.perform(get("/api/pagos/pendientes-sync").header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }
}
