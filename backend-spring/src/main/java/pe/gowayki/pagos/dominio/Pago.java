package pe.gowayki.pagos.dominio;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

/** Intento de cobro de una orden de Django (uno por cada vez que la empresa paga). */
@Entity
@Table(name = "pago", indexes = @Index(name = "idx_pago_orden", columnList = "ordenCodigo"))
public class Pago {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private UUID ordenCodigo;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal monto;

    @Column(nullable = false, length = 3)
    private String moneda = "PEN";

    @Column(nullable = false, length = 150)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private EstadoPago estado = EstadoPago.PENDIENTE;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ModoPago modo;

    /** Id del cargo en Culqi (chr_...) o del simulador (sim_...). */
    @Column(length = 80)
    private String referencia;

    @Column(length = 255)
    private String mensaje;

    @Column(length = 4)
    private String ultimos4;

    @Column(length = 30)
    private String marcaTarjeta;

    @Column(nullable = false)
    private LocalDateTime creado = LocalDateTime.now();

    /** false si el cobro se hizo pero Django no respondió: se reintenta con /sincronizar. */
    @Column(nullable = false)
    private boolean confirmadoEnDjango = false;

    @OneToOne(mappedBy = "pago", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private Comprobante comprobante;

    protected Pago() {
    }

    public Pago(UUID ordenCodigo, BigDecimal monto, String moneda, String email, ModoPago modo) {
        this.ordenCodigo = ordenCodigo;
        this.monto = monto;
        this.moneda = moneda;
        this.email = email;
        this.modo = modo;
    }

    public void aprobar(String referencia, String mensaje, String ultimos4, String marca) {
        this.estado = EstadoPago.APROBADO;
        this.referencia = referencia;
        this.mensaje = mensaje;
        this.ultimos4 = ultimos4;
        this.marcaTarjeta = marca;
    }

    public void rechazar(String referencia, String mensaje, String ultimos4, String marca) {
        this.estado = EstadoPago.RECHAZADO;
        this.referencia = referencia;
        this.mensaje = mensaje;
        this.ultimos4 = ultimos4;
        this.marcaTarjeta = marca;
    }

    public Long getId() { return id; }
    public UUID getOrdenCodigo() { return ordenCodigo; }
    public BigDecimal getMonto() { return monto; }
    public String getMoneda() { return moneda; }
    public String getEmail() { return email; }
    public EstadoPago getEstado() { return estado; }
    public ModoPago getModo() { return modo; }
    public String getReferencia() { return referencia; }
    public String getMensaje() { return mensaje; }
    public String getUltimos4() { return ultimos4; }
    public String getMarcaTarjeta() { return marcaTarjeta; }
    public LocalDateTime getCreado() { return creado; }
    public Comprobante getComprobante() { return comprobante; }
    public boolean isConfirmadoEnDjango() { return confirmadoEnDjango; }
    public void setConfirmadoEnDjango(boolean confirmado) { this.confirmadoEnDjango = confirmado; }
    public void setComprobante(Comprobante comprobante) { this.comprobante = comprobante; }
}
