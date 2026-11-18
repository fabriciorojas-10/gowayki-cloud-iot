package pe.gowayki.pagos.adapter.out.boletas;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import pe.gowayki.pagos.application.port.out.BoletaPdfPort;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.exception.PagoException;
import pe.gowayki.pagos.domain.model.Comprobante;
import pe.gowayki.pagos.domain.model.Pago;

import java.util.LinkedHashMap;
import java.util.Map;

/** Adaptador HTTP hacia el microservicio boletas-service. */
@Component
@ConditionalOnExpression("!'${gowayki.boletas-url:}'.isBlank()")
public class BoletasHttpAdapter implements BoletaPdfPort {

    private final RestClient http;

    public BoletasHttpAdapter(RestClient.Builder builder, PagosProperties props) {
        this.http = builder.baseUrl(props.boletasUrl()).build();
    }

    @Override
    public byte[] generar(Pago pago) {
        Comprobante c = pago.getComprobante();
        if (c == null) {
            throw new PagoException(HttpStatus.NOT_FOUND, "Este pago no tiene boleta (no fue aprobado).");
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("codigo", c.getCodigo());
        body.put("serie", c.getSerie());
        body.put("numero", c.getNumero());
        body.put("subtotal", c.getSubtotal());
        body.put("igv", c.getIgv());
        body.put("total", c.getTotal());
        body.put("moneda", pago.getMoneda());
        body.put("email", pago.getEmail());
        body.put("ruc", c.getRuc());
        body.put("razonSocial", c.getRazonSocial());
        body.put("descripcion", c.getDescripcion());
        body.put("ordenCodigo", pago.getOrdenCodigo().toString());
        body.put("referencia", pago.getReferencia());
        body.put("marcaTarjeta", pago.getMarcaTarjeta());
        body.put("ultimos4", pago.getUltimos4());
        body.put("emitido", c.getEmitido().toString());
        try {
            byte[] pdf = http.post().uri("/api/boletas/generar")
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_PDF)
                    .body(body)
                    .retrieve()
                    .body(byte[].class);
            if (pdf == null || pdf.length < 5) {
                throw new PagoException(HttpStatus.BAD_GATEWAY, "El servicio de boletas devolvió un PDF vacío.");
            }
            return pdf;
        } catch (RestClientException e) {
            throw new PagoException(HttpStatus.BAD_GATEWAY, "No se pudo contactar al servicio de boletas.");
        }
    }
}
