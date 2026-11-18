package pe.gowayki.agente.web;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pe.gowayki.agente.agent.SyncPagosAgent;

import java.util.Map;

@RestController
@RequestMapping("/api/agente")
public class AgenteStatusController {

    private final SyncPagosAgent agent;

    public AgenteStatusController(SyncPagosAgent agent) {
        this.agent = agent;
    }

    @GetMapping("/estado")
    public Map<String, Object> estado() {
        return Map.of(
                "ok", true,
                "servicio", "agente-sync",
                "ciclos", agent.getCiclos(),
                "sincronizados", agent.getSincronizados());
    }
}
