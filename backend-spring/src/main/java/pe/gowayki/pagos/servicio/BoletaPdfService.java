package pe.gowayki.pagos.servicio;

import com.lowagie.text.*;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import pe.gowayki.pagos.dominio.Comprobante;
import pe.gowayki.pagos.dominio.Pago;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.format.DateTimeFormatter;

/** Boleta de venta en PDF (OpenPDF) con la paleta GoWayki. Documento de demostración, sin validez tributaria. */
@Service
public class BoletaPdfService {

    private static final Color NARANJA = new Color(0xFF, 0x6B, 0x00);
    private static final Color NARANJA_OSCURO = new Color(0xC2, 0x41, 0x0C);
    private static final Color SUAVE = new Color(0xFF, 0xF7, 0xED);
    private static final Color NEGRO = new Color(0x11, 0x18, 0x27);
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    public byte[] generar(Pago pago) {
        Comprobante c = pago.getComprobante();
        if (c == null) {
            throw new PagoException(HttpStatus.NOT_FOUND, "Este pago no tiene boleta (no fue aprobado).");
        }
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A5, 36, 36, 36, 36);
        PdfWriter.getInstance(doc, salida);
        doc.open();

        Font marca = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 22, NARANJA);
        Font sub = FontFactory.getFont(FontFactory.HELVETICA, 9, NEGRO);
        Font negrita = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9, NEGRO);
        Font normal = FontFactory.getFont(FontFactory.HELVETICA, 9, NEGRO);
        Font blanca = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10, Color.WHITE);

        // Encabezado: marca y recuadro del comprobante
        PdfPTable cab = new PdfPTable(new float[]{3, 2});
        cab.setWidthPercentage(100);
        PdfPCell izq = new PdfPCell();
        izq.setBorder(Rectangle.NO_BORDER);
        izq.addElement(logo(marca));
        izq.addElement(new Paragraph("Paradero Digital · Arequipa", sub));
        izq.addElement(new Paragraph("Publicidad en paraderos con pantalla", sub));
        cab.addCell(izq);
        PdfPCell der = new PdfPCell();
        der.setBorderColor(NARANJA);
        der.setBorderWidth(1.5f);
        der.setPadding(8);
        Paragraph tipo = new Paragraph("BOLETA DE VENTA\nELECTRÓNICA", negrita);
        tipo.setAlignment(Element.ALIGN_CENTER);
        der.addElement(tipo);
        Paragraph num = new Paragraph(c.getCodigo(), FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, NARANJA_OSCURO));
        num.setAlignment(Element.ALIGN_CENTER);
        der.addElement(num);
        cab.addCell(der);
        doc.add(cab);

        doc.add(new Paragraph(" "));
        PdfPTable datos = new PdfPTable(new float[]{1.3f, 3});
        datos.setWidthPercentage(100);
        fila(datos, "Cliente", c.getRazonSocial() == null || c.getRazonSocial().isBlank() ? pago.getEmail() : c.getRazonSocial(), negrita, normal);
        if (c.getRuc() != null && !c.getRuc().isBlank()) fila(datos, "RUC", c.getRuc(), negrita, normal);
        fila(datos, "Correo", pago.getEmail(), negrita, normal);
        fila(datos, "Fecha de emisión", c.getEmitido().format(FECHA), negrita, normal);
        fila(datos, "Orden", pago.getOrdenCodigo().toString(), negrita, normal);
        doc.add(datos);

        doc.add(new Paragraph(" "));
        PdfPTable detalle = new PdfPTable(new float[]{4, 1.4f});
        detalle.setWidthPercentage(100);
        celda(detalle, "Descripción", blanca, NARANJA, Element.ALIGN_LEFT);
        celda(detalle, "Importe (" + pago.getMoneda() + ")", blanca, NARANJA, Element.ALIGN_RIGHT);
        celda(detalle, c.getDescripcion(), normal, SUAVE, Element.ALIGN_LEFT);
        celda(detalle, soles(c.getTotal()), normal, SUAVE, Element.ALIGN_RIGHT);
        doc.add(detalle);

        PdfPTable totales = new PdfPTable(new float[]{4, 1.4f});
        totales.setWidthPercentage(100);
        celda(totales, "Op. gravada", negrita, null, Element.ALIGN_RIGHT);
        celda(totales, soles(c.getSubtotal()), normal, null, Element.ALIGN_RIGHT);
        celda(totales, "IGV (18 %)", negrita, null, Element.ALIGN_RIGHT);
        celda(totales, soles(c.getIgv()), normal, null, Element.ALIGN_RIGHT);
        celda(totales, "TOTAL", blanca, NEGRO, Element.ALIGN_RIGHT);
        celda(totales, "S/ " + soles(c.getTotal()), blanca, NEGRO, Element.ALIGN_RIGHT);
        doc.add(totales);

        doc.add(new Paragraph(" "));
        String tarjeta = pago.getMarcaTarjeta() != null ? pago.getMarcaTarjeta() + " •••• " + pago.getUltimos4() : "tarjeta";
        doc.add(new Paragraph("Pagado con " + tarjeta + " · Referencia " + pago.getReferencia()
                + " (" + (pago.getModo().name().equals("CULQI") ? "Culqi" : "modo simulado") + ")", sub));
        Paragraph pie = new Paragraph("Documento de demostración del proyecto académico GoWayki (Tecsup 2026). Sin validez tributaria.",
                FontFactory.getFont(FontFactory.HELVETICA_OBLIQUE, 7, Color.GRAY));
        pie.setSpacingBefore(12);
        doc.add(pie);
        doc.close();
        return salida.toByteArray();
    }

    private static void fila(PdfPTable t, String clave, String valor, Font fClave, Font fValor) {
        celda(t, clave, fClave, null, Element.ALIGN_LEFT);
        celda(t, valor, fValor, null, Element.ALIGN_LEFT);
    }

    /** Logo de GoWayki (src/main/resources/marca/gowayki-logo.png); si faltara, se escribe el nombre. */
    private static Element logo(Font respaldo) {
        try (var in = BoletaPdfService.class.getResourceAsStream("/marca/gowayki-logo.png")) {
            if (in != null) {
                Image img = Image.getInstance(in.readAllBytes());
                img.scaleToFit(150, 52);
                return img;
            }
        } catch (Exception ignorado) {
            // sin logo: se usa el texto
        }
        return new Paragraph("GoWayki", respaldo);
    }

    private static void celda(PdfPTable t, String texto, Font f, Color fondo, int alineacion) {
        PdfPCell celda = new PdfPCell(new Phrase(texto, f));
        celda.setBorder(Rectangle.BOTTOM);
        celda.setBorderColor(new Color(0xE5, 0xE7, 0xEB));
        celda.setPadding(5);
        celda.setHorizontalAlignment(alineacion);
        if (fondo != null) celda.setBackgroundColor(fondo);
        t.addCell(celda);
    }

    private static String soles(BigDecimal v) {
        return String.format("%,.2f", v);
    }
}
