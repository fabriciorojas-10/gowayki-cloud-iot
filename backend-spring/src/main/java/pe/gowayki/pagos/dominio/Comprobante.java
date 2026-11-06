package pe.gowayki.pagos.dominio;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;

/** Boleta de venta emitida por un pago aprobado. El IGV (18 %) está incluido en el total. */
@Entity
@Table(name = "comprobante", uniqueConstraints = @UniqueConstraint(name = "uk_serie_numero", columnNames = {"serie", "numero"}))
public class Comprobante {

    public static final BigDecimal IGV = new BigDecimal("0.18");

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(optional = false)
    @JoinColumn(name = "pago_id", unique = true)
    private Pago pago;

    @Column(nullable = false, length = 4)
    private String serie;

    @Column(nullable = false)
    private Integer numero;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal subtotal;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal igv;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal total;

    @Column(length = 11)
    private String ruc;

    @Column(length = 150)
    private String razonSocial;

    @Column(length = 255)
    private String descripcion;

    @Column(nullable = false)
    private LocalDateTime emitido = LocalDateTime.now();

    protected Comprobante() {
    }

    public Comprobante(Pago pago, String serie, int numero, String ruc, String razonSocial, String descripcion) {
        this.pago = pago;
        this.serie = serie;
        this.numero = numero;
        this.ruc = ruc;
        this.razonSocial = razonSocial;
        this.descripcion = descripcion;
        this.total = pago.getMonto().setScale(2, RoundingMode.HALF_UP);
        this.subtotal = total.divide(BigDecimal.ONE.add(IGV), 2, RoundingMode.HALF_UP);
        this.igv = total.subtract(subtotal);
    }

    /** Ej. B001-00000007 */
    public String getCodigo() {
        return String.format("%s-%08d", serie, numero);
    }

    public Long getId() { return id; }
    public Pago getPago() { return pago; }
    public String getSerie() { return serie; }
    public Integer getNumero() { return numero; }
    public BigDecimal getSubtotal() { return subtotal; }
    public BigDecimal getIgv() { return igv; }
    public BigDecimal getTotal() { return total; }
    public String getRuc() { return ruc; }
    public String getRazonSocial() { return razonSocial; }
    public String getDescripcion() { return descripcion; }
    public LocalDateTime getEmitido() { return emitido; }
}
