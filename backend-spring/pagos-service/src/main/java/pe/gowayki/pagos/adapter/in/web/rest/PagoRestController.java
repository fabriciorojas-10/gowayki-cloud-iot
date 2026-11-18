package pe.gowayki.pagos.adapter.in.web.rest;

import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.gowayki.pagos.application.model.CobrarCommand;
import pe.gowayki.pagos.application.port.in.CobrarPagoUseCase;
import pe.gowayki.pagos.application.port.in.ConsultarPagosUseCase;
import pe.gowayki.pagos.application.port.in.SincronizarPagoUseCase;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.exception.PagoException;
import pe.gowayki.pagos.domain.model.EstadoPago;
import pe.gowayki.pagos.domain.model.Pago;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Adapter de entrada REST (MVC: Controller).
 * Expone la misma API pública /api/pagos que consume React.
 */
@RestController
@RequestMapping("/api/pagos")
public class PagoRestController {

    private final CobrarPagoUseCase cobrar;
    private final ConsultarPagosUseCase consultas;
    private final SincronizarPagoUseCase sync;
    private final PagosProperties props;

    public PagoRestController(CobrarPagoUseCase cobrar, ConsultarPagosUseCase consultas,
                              SincronizarPagoUseCase sync, PagosProperties props) {
        this.cobrar = cobrar;
        this.consultas = consultas;
        this.sync = sync;
        this.props = props;
    }

    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("modo", cobrar.modo().name().toLowerCase(),
                "publicKey", props.modoCulqi() && props.culqiPublicKey() != null ? props.culqiPublicKey() : "");
    }

    @PostMapping("/cobrar")
    public ResponseEntity<PagoResponse> cobrar(@Valid @RequestBody CobroRequest req) {
        Pago pago = cobrar.cobrar(new CobrarCommand(req.ordenCodigo(), req.token().trim(), req.email().trim()));
        HttpStatus status = pago.getEstado() == EstadoPago.APROBADO ? HttpStatus.CREATED : HttpStatus.PAYMENT_REQUIRED;
        return ResponseEntity.status(status).body(PagoResponse.desde(pago));
    }

    @GetMapping(value = "/{id}/boleta.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> boleta(@PathVariable("id") Long id, @RequestParam(value = "orden", required = false) UUID orden,
                                         @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        Pago pago = consultas.buscar(id);
        if (!pago.getOrdenCodigo().equals(orden) && !tokenInternoValido(token)) {
            throw new PagoException(HttpStatus.NOT_FOUND, "El pago " + id + " no existe.");
        }
        return pdf(pago);
    }

    @GetMapping(value = "/ordenes/{codigo}/boleta.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> boletaDeOrden(@PathVariable("codigo") UUID codigo) {
        return pdf(consultas.boletaDeOrden(codigo));
    }

    private ResponseEntity<byte[]> pdf(Pago pago) {
        byte[] pdf = consultas.boletaPdf(pago);
        String nombre = pago.getComprobante() != null ? pago.getComprobante().getCodigo() : "boleta";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename("boleta-" + nombre + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF).body(pdf);
    }

    @GetMapping
    public List<PagoResponse> listar(@RequestParam(value = "orden", required = false) UUID ordenCodigo,
                                     @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        return consultas.listar(ordenCodigo).stream().map(PagoResponse::desde).toList();
    }

    /** Usado por el microservicio agente-service (Programación Orientada a Agentes). */
    @GetMapping("/pendientes-sync")
    public List<PagoResponse> pendientes(@RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        return consultas.pendientesDeSync().stream().map(PagoResponse::desde).toList();
    }

    @GetMapping("/reporte")
    public Map<String, Object> reporte(@RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        return consultas.reporte();
    }

    @PostMapping("/{id}/sincronizar")
    public PagoResponse sincronizar(@PathVariable("id") Long id,
                                    @RequestHeader(value = "X-Internal-Token", required = false) String token) {
        exigirTokenInterno(token);
        return PagoResponse.desde(sync.sincronizar(id));
    }

    private boolean tokenInternoValido(String token) {
        String esperado = props.internalToken();
        return token != null && esperado != null && !esperado.isBlank()
                && MessageDigest.isEqual(esperado.getBytes(StandardCharsets.UTF_8),
                token.getBytes(StandardCharsets.UTF_8));
    }

    private void exigirTokenInterno(String token) {
        if (!tokenInternoValido(token)) {
            throw new PagoException(HttpStatus.FORBIDDEN, "Acceso solo para los servicios internos de GoWayki.");
        }
    }
}
