package pe.gowayki.pagos.web;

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
import pe.gowayki.pagos.repositorio.ComprobanteRepository;
import pe.gowayki.pagos.repositorio.PagoRepository;
import pe.gowayki.pagos.servicio.DjangoClient;
import pe.gowayki.pagos.servicio.OrdenDjango;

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
class PagoControllerTest {

    @Autowired MockMvc mvc;
    @Autowired PagoRepository pagos;
    @Autowired ComprobanteRepository comprobantes;
    @MockBean DjangoClient django;

    UUID codigo;

    @BeforeEach
    void preparar() {
        comprobantes.deleteAll();
        pagos.deleteAll();
        codigo = UUID.randomUUID();
        when(django.obtenerOrden(codigo)).thenReturn(orden("pendiente"));
        when(django.confirmar(eq(codigo), any())).thenReturn(true);
    }

    OrdenDjango orden(String estado) {
        return new OrdenDjango(codigo, new BigDecimal("118.00"), "PEN", estado, "ventas@cafemisti.pe",
                "20123456789", "Café Misti SAC", "Básico", "Promo desayuno");
    }

    String cuerpo(String token) {
        return """
                {"ordenCodigo":"%s","token":"%s","email":"ventas@cafemisti.pe"}""".formatted(codigo, token);
    }

    MvcResult cobrar(String token) throws Exception {
        return mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo(token)))
                .andReturn();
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
                .andExpect(jsonPath("$.tarjeta").value("Visa •••• 1111"))
                .andExpect(jsonPath("$.confirmadoEnDjango").value(true))
                .andExpect(jsonPath("$.boletaUrl").value(org.hamcrest.Matchers.endsWith("?orden=" + codigo)));
        verify(django).confirmar(eq(codigo), argThat((Map<String, String> m) ->
                "pagada".equals(m.get("estado")) && "B001-00000001".equals(m.get("comprobante"))
                        && m.get("referencia_pago").startsWith("sim_")));
        var boleta = comprobantes.findAll().get(0);
        assertThat(boleta.getSubtotal()).isEqualByComparingTo("100.00");
        assertThat(boleta.getIgv()).isEqualByComparingTo("18.00");
    }

    @Test
    void tarjetaSinFondosSeRechazaYAvisaFallida() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4000000000000002")))
                .andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.estado").value("RECHAZADO"))
                .andExpect(jsonPath("$.comprobante").doesNotExist());
        verify(django).confirmar(eq(codigo), argThat((Map<String, String> m) -> "fallida".equals(m.get("estado"))));
        assertThat(comprobantes.count()).isZero();
    }

    @Test
    void numeroQueNoPasaLuhnDa400() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON).content(cuerpo("sim_4111111111111112")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("El número de tarjeta no es válido."));
        verify(django, never()).confirmar(any(), any());
    }

    @Test
    void tokenSinPrefijoDa400() throws Exception {
        assertThat(cobrar("4111111111111111").getResponse().getStatus()).isEqualTo(400);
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
    void cuerpoInvalidoDa400ConCampos() throws Exception {
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ordenCodigo\":null,\"token\":\"\",\"email\":\"no-es-correo\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.campos.ordenCodigo").exists())
                .andExpect(jsonPath("$.campos.token").exists())
                .andExpect(jsonPath("$.campos.email").exists());
        mvc.perform(post("/api/pagos/cobrar").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ordenCodigo\":\"no-uuid\",\"token\":\"sim_4111111111111111\",\"email\":\"a@b.pe\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void boletaPdfConCodigoDeOrden() throws Exception {
        String json = cobrar("sim_4111111111111111").getResponse().getContentAsString();
        long id = Long.parseLong(json.replaceAll(".*\"pagoId\":(\\d+).*", "$1"));
        MvcResult r = mvc.perform(get("/api/pagos/{id}/boleta.pdf", id).param("orden", codigo.toString()))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("B001-00000001")))
                .andReturn();
        assertThat(new String(r.getResponse().getContentAsByteArray(), 0, 5)).isEqualTo("%PDF-");
        mvc.perform(get("/api/pagos/{id}/boleta.pdf", id)).andExpect(status().isNotFound());
        mvc.perform(get("/api/pagos/{id}/boleta.pdf", id).param("orden", UUID.randomUUID().toString()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/pagos/{id}/boleta.pdf", id).header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk());
    }

    @Test
    void reporteYListadoSoloConTokenInterno() throws Exception {
        cobrar("sim_4111111111111111");
        cobrar("sim_4000000000000002");
        mvc.perform(get("/api/pagos/reporte")).andExpect(status().isForbidden());
        mvc.perform(get("/api/pagos")).andExpect(status().isForbidden());
        mvc.perform(get("/api/pagos/reporte").header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAprobado").value(118.00))
                .andExpect(jsonPath("$.porEstado.APROBADO").value(1))
                .andExpect(jsonPath("$.porDia[0].pagos").value(1));
        mvc.perform(get("/api/pagos").param("ordenCodigo", codigo.toString()).header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void sincronizarReintentaElAvisoADjango() throws Exception {
        when(django.confirmar(eq(codigo), any())).thenReturn(false, true);
        String json = cobrar("sim_4111111111111111").getResponse().getContentAsString();
        assertThat(json).contains("\"confirmadoEnDjango\":false");
        long id = Long.parseLong(json.replaceAll(".*\"pagoId\":(\\d+).*", "$1"));
        mvc.perform(post("/api/pagos/{id}/sincronizar", id).header("X-Internal-Token", "tok-test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.confirmadoEnDjango").value(true));
    }

    @Test
    void boletaPorCodigoDeOrden() throws Exception {
        mvc.perform(get("/api/pagos/ordenes/{codigo}/boleta.pdf", codigo)).andExpect(status().isNotFound());
        cobrar("sim_4000000000000002");
        mvc.perform(get("/api/pagos/ordenes/{codigo}/boleta.pdf", codigo)).andExpect(status().isNotFound());
        cobrar("sim_4111111111111111");
        mvc.perform(get("/api/pagos/ordenes/{codigo}/boleta.pdf", codigo))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));
        mvc.perform(get("/api/pagos/ordenes/{codigo}/boleta.pdf", "no-uuid")).andExpect(status().isBadRequest());
    }
}
