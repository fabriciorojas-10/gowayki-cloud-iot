package pe.gowayki.boletas.web;

import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import pe.gowayki.boletas.service.BoletaPdfGenerator;

@RestController
@RequestMapping("/api/boletas")
public class BoletaController {

    private final BoletaPdfGenerator generator;

    public BoletaController(BoletaPdfGenerator generator) {
        this.generator = generator;
    }

    @GetMapping("/health")
    public java.util.Map<String, Object> health() {
        return java.util.Map.of("ok", true, "servicio", "boletas");
    }

    @PostMapping(value = "/generar", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> generar(@Valid @RequestBody BoletaRequest req) {
        byte[] pdf = generator.generar(req);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=boleta-" + req.codigo() + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }
}
