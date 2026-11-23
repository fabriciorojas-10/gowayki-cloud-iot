package pe.gowayki.pagos.adapter.out.pasarela;

import org.springframework.stereotype.Component;
import pe.gowayki.pagos.application.model.ResultadoCobro;
import pe.gowayki.pagos.application.port.out.PasarelaPagoPort;
import pe.gowayki.pagos.config.PagosProperties;
import pe.gowayki.pagos.domain.model.ModoPago;

import java.math.BigDecimal;

/** Elige Culqi o simulador según configuración (hexagonal: un solo puerto, dos adapters). */
@Component
public class PasarelaPagoAdapter implements PasarelaPagoPort {

    private final PagosProperties props;
    private final CulqiAdapter culqi;
    private final SimuladorPagosAdapter simulador;

    public PasarelaPagoAdapter(PagosProperties props, CulqiAdapter culqi, SimuladorPagosAdapter simulador) {
        this.props = props;
        this.culqi = culqi;
        this.simulador = simulador;
    }

    @Override
    public ModoPago modo() {
        return props.modoCulqi() ? ModoPago.CULQI : ModoPago.SIMULADO;
    }

    @Override
    public ResultadoCobro cobrar(BigDecimal monto, String moneda, String email, String token, String descripcion) {
        return modo() == ModoPago.CULQI
                ? culqi.cobrar(monto, moneda, email, token, descripcion)
                : simulador.cobrar(token);
    }
}
