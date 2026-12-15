"""PDF certificat de traçabilité."""

from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def build_trace_certificate_pdf(*, certificate) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )
    styles = getSampleStyleSheet()
    story = []
    farm = certificate.farm
    snap = certificate.snapshot or {}

    story.append(Paragraph(f"<b>{farm.name}</b>", styles["Title"]))
    story.append(Paragraph("Certificat de traçabilité", styles["Heading2"]))
    story.append(Spacer(1, 6))
    story.append(Paragraph(f"N° <b>{certificate.number}</b>", styles["Normal"]))
    story.append(Paragraph(f"Émis le : {certificate.issued_at}", styles["Normal"]))
    story.append(
        Paragraph(
            f"Sujet : <b>{snap.get('label') or '—'}</b> "
            f"({snap.get('subject_type') or '—'})",
            styles["Normal"],
        )
    )
    if snap.get("species"):
        story.append(Paragraph(f"Espèce : {snap['species']}", styles["Normal"]))
    if snap.get("origin"):
        story.append(Paragraph(f"Origine : {snap['origin']}", styles["Normal"]))
    if certificate.customer_id:
        story.append(
            Paragraph(
                f"Client : <b>{certificate.customer.name}</b>", styles["Normal"]
            )
        )
    if certificate.sales_order_id:
        story.append(
            Paragraph(
                f"Commande : {certificate.sales_order.number}", styles["Normal"]
            )
        )
    if certificate.notes:
        story.append(Paragraph(f"Notes : {certificate.notes}", styles["Normal"]))
    story.append(Spacer(1, 12))
    story.append(Paragraph("<b>Chronologie</b>", styles["Heading3"]))

    rows = [["Date", "Type", "Événement", "Détail"]]
    for ev in (snap.get("events") or [])[:40]:
        rows.append(
            [
                str(ev.get("date") or ""),
                str(ev.get("kind") or ""),
                Paragraph(str(ev.get("title") or ""), styles["Normal"]),
                Paragraph(str(ev.get("detail") or "")[:180], styles["Normal"]),
            ]
        )
    if len(rows) == 1:
        rows.append(["—", "—", "Aucun événement", ""])

    table = Table(rows, colWidths=[28 * mm, 28 * mm, 50 * mm, 64 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#166534")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 16))
    story.append(
        Paragraph(
            "Document généré par FARM MANAGER — attestation d’origine et de parcours "
            "sur la ferme (élevage, santé, commercialisation).",
            styles["Normal"],
        )
    )

    doc.build(story)
    return buffer.getvalue()
