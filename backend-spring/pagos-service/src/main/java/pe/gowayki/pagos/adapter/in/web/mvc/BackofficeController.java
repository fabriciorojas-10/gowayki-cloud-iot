package pe.gowayki.pagos.adapter.in.web.mvc;

import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import pe.gowayki.pagos.application.port.in.CobrarPagoUseCase;
import pe.gowayki.pagos.application.port.in.ConsultarPagosUseCase;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.model.Pago;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.UUID;

/**
 * Adapter de entrada MVC (Thymeleaf): Vista + Controller.
 * Demuestra el patrón MVC clásico de Spring Web MVC para la PC4 Beeck.
 */
@Controller
@RequestMapping("/backoffice")
public class BackofficeController {

    private final ConsultarPagosUseCase consultas;
    private final CobrarPagoUseCase cobrar;
    private final PagosProperties props;

    public BackofficeController(ConsultarPagosUseCase consultas, CobrarPagoUseCase cobrar, PagosProperties props) {
        this.consultas = consultas;
        this.cobrar = cobrar;
        this.props = props;
    }

    @GetMapping("/login")
    public String loginForm() { return "backoffice/login"; }

    @PostMapping("/login")
    public String login(@RequestParam("token") String token, HttpSession session, Model model) {
        String esperado = props.internalToken();
        boolean ok = esperado != null && !esperado.isBlank()
                && MessageDigest.isEqual(esperado.getBytes(StandardCharsets.UTF_8),
                token.getBytes(StandardCharsets.UTF_8));
        if (!ok) {
            model.addAttribute("error", "Token interno incorrecto.");
            return "backoffice/login";
        }
        session.setAttribute(BackofficeAuthInterceptor.ATTR, true);
        return "redirect:/backoffice/pagos";
    }

    @PostMapping("/logout")
    public String logout(HttpSession session) {
        session.invalidate();
        return "redirect:/backoffice/login";
    }

    @GetMapping({"", "/"})
    public String index() { return "redirect:/backoffice/pagos"; }

    @GetMapping("/pagos")
    public String listar(@RequestParam(value = "orden", required = false) UUID orden, Model model) {
        model.addAttribute("pagos", consultas.listar(orden));
        model.addAttribute("modo", cobrar.modo().name());
        model.addAttribute("orden", orden);
        return "backoffice/pagos";
    }

    @GetMapping("/pagos/{id}")
    public String detalle(@PathVariable("id") Long id, Model model) {
        Pago pago = consultas.buscar(id);
        model.addAttribute("pago", pago);
        return "backoffice/detalle";
    }

    @GetMapping("/reporte")
    public String reporte(Model model) {
        model.addAttribute("reporte", consultas.reporte());
        return "backoffice/reporte";
    }
}
