package pe.gowayki.pagos.web;

import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.dominio.EstadoPago;
import pe.gowayki.pagos.dominio.Pago;
import pe.gowayki.pagos.repositorio.PagoRepository;
import pe.gowayki.pagos.servicio.BoletaPdfService;
import pe.gowayki.pagos.servicio.PagoException;
import pe.gowayki.pagos.servicio.PagoService;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.*;

@RestController
@RequestMapping("/api/pagos")
public class PagoController {

    private final PagoService servicio;
    private final BoletaPdfService boletas;
    private final PagoRepository pagos;
    private final PagosProperties props;

    public PagoController(PagoService servicio, BoletaPdfService boletas, PagoRepository pagos, PagosProperties props) {
        this.servicio = servicio;
        this.boletas = boletas;
        this.pagos = pagos;
        this.props = props;
    }

    /** GET /api/pagos/config — el frontend sabe si debe abrir Culqi Checkout o el formulario simulado. */
    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("modo", servicio.modo().name().toLowerCase(),
                "publicKey", props.modoCulqi() && props.culqiPublicKey() != null ? props.culqiPublicKey() : "");
    }

    /** POST /api/pagos/cobrar — 201 si se aprobó, 402 si la tarjeta fue rechazada. */
    @PostMapping("/cobrar")
    public ResponseEntity<PagoResponse> cobrar(@Valid @RequestBody CobroRequest req) {
        Pago pago = servicio.cobrar(req.ordenCodigo(), req.token().trim(), req.email().trim());
        HttpStatus status = pago.getEstado() == EstadoPago.APROBADO ? HttpStatus.CREATED : HttpStatus.PAYMENT_REQUIRED;
        return ResponseEntity.status(status).body(PagoResponse.desde(pago));
    }

    /** GET /api/pagos/{id}/boleta.pdf?orden={codigo} — el código de la orden funciona como llave de acceso. */
    @GetMapping(value = "/{id}/boleta.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> boleta(@PathVariable Long id, @RequestParam(required = false) UUID orden,
                                         @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        Pago pago = servicio.buscar(id);
        if (!pago.getOrdenCodigo().equals(orden) && !tokenInternoValido(token)) {
            throw new PagoException(HttpStatus.NOT_FOUND, "El pago " + id + " no existe.");
        }
        return pdf(pago);
    }

    /** GET /api/pagos/ordenes/{codigo}/boleta.pdf — boleta del último pago aprobado de la orden ("Mis órdenes"). */
    @GetMapping(value = "/ordenes/{codigo}/boleta.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> boletaDeOrden(@PathVariable UUID codigo) {
        Pago pago = pagos.findByOrdenCodigoOrderByCreadoDesc(codigo).stream()
                .filter(p -> p.getEstado() == EstadoPago.APROBADO && p.getComprobante() != null)
                .findFirst()
                .orElseThrow(() -> new PagoException(HttpStatus.NOT_FOUND, "Esta orden no tiene una boleta emitida."));
        return pdf(pago);
    }

    private ResponseEntity<byte[]> pdf(Pago pago) {
        byte[] pdf = boletas.generar(pago);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename("boleta-" + pago.getComprobante().getCodigo() + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF).body(pdf);
    }

    /** GET /api/pagos?ordenCodigo= — historial (uso interno: panel de administración vía Django). */
    @GetMapping
    public List<PagoResponse> listar(@RequestParam(required = false) UUID ordenCodigo,
                                     @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        List<Pago> lista = ordenCodigo != null ? pagos.findByOrdenCodigoOrderByCreadoDesc(ordenCodigo)
                : pagos.findTop50ByOrderByCreadoDesc();
        return lista.stream().map(PagoResponse::desde).toList();
    }

    /** GET /api/pagos/reporte — ingresos aprobados, cantidad por estado y total por día. */
    @GetMapping("/reporte")
    public Map<String, Object> reporte(@RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        Map<String, Long> porEstado = new LinkedHashMap<>();
        for (EstadoPago e : EstadoPago.values()) porEstado.put(e.name(), 0L);
        for (Object[] fila : pagos.cantidadPorEstado()) porEstado.put(((EstadoPago) fila[0]).name(), (Long) fila[1]);
        List<Map<String, Object>> porDia = new ArrayList<>();
        for (Object[] fila : pagos.totalPorDia()) {
            porDia.add(Map.of("fecha", ((LocalDate) fila[0]).toString(), "total", fila[1], "pagos", fila[2]));
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("totalAprobado", pagos.totalAprobado().setScale(2));
        r.put("porEstado", porEstado);
        r.put("porDia", porDia);
        r.put("modo", servicio.modo().name().toLowerCase());
        return r;
    }

    /** POST /api/pagos/{id}/sincronizar — reintenta avisar a Django si en su momento no respondió. */
    @PostMapping("/{id}/sincronizar")
    public PagoResponse sincronizar(@PathVariable Long id,
                                    @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        return PagoResponse.desde(servicio.sincronizar(id));
    }

    /** Sin token configurado no entra nadie; la comparación no depende de cuántos caracteres coinciden. */
    private boolean tokenInternoValido(String token) {
        String esperado = props.internalToken();
        return token != null && esperado != null && !esperado.isBlank()
                && MessageDigest.isEqual(esperado.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8));
    }

    private void exigirTokenInterno(String token) {
        if (!tokenInternoValido(token)) {
            throw new PagoException(HttpStatus.FORBIDDEN, "Acceso solo para los servicios internos de GoWayki.");
        }
    }
}
