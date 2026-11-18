package pe.gowayki.boletas.service;

import com.lowagie.text.*;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.stereotype.Service;
import pe.gowayki.boletas.web.BoletaRequest;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;

/** Genera la boleta PDF a partir del DTO (sin base de datos propia). */
@Service
public class BoletaPdfGenerator {

    private static final Color NARANJA = new Color(0xFF, 0x6B, 0x00);
    private static final Color NEGRO = new Color(0x11, 0x18, 0x27);

    public byte[] generar(BoletaRequest r) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A5, 36, 36, 36, 36);
        PdfWriter.getInstance(doc, out);
        doc.open();
        Font titulo = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16, NARANJA);
        Font normal = FontFactory.getFont(FontFactory.HELVETICA, 9, NEGRO);
        doc.add(new Paragraph("GoWayki · Boleta de venta", titulo));
        doc.add(new Paragraph(r.codigo(), FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, NEGRO)));
        doc.add(new Paragraph(" "));
        PdfPTable t = new PdfPTable(2);
        t.setWidthPercentage(100);
        add(t, "Cliente", blank(r.razonSocial(), r.email()), normal);
        add(t, "RUC", blank(r.ruc(), "—"), normal);
        add(t, "Orden", blank(r.ordenCodigo(), "—"), normal);
        add(t, "Descripción", blank(r.descripcion(), "Publicidad"), normal);
        add(t, "Subtotal", soles(r.subtotal()), normal);
        add(t, "IGV", soles(r.igv()), normal);
        add(t, "TOTAL", soles(r.total()) + " " + blank(r.moneda(), "PEN"), normal);
        doc.add(t);
        doc.add(new Paragraph(" "));
        doc.add(new Paragraph("Ref. " + blank(r.referencia(), "—") + " · Microservicio boletas-service", normal));
        doc.close();
        return out.toByteArray();
    }

    private static void add(PdfPTable t, String k, String v, Font f) {
        t.addCell(new Phrase(k, f));
        t.addCell(new Phrase(v, f));
    }

    private static String blank(String v, String d) { return v == null || v.isBlank() ? d : v; }
    private static String soles(BigDecimal v) { return v == null ? "0.00" : String.format("%,.2f", v); }
}
