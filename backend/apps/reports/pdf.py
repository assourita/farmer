"""Minimal PDF builders for commercial documents (XOF / FR)."""

from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def build_invoice_pdf(*, invoice) -> bytes:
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

    from apps.farms.regional import currency_label, format_farm_date

    farm = invoice.farm
    partner = invoice.partner
    cur = currency_label(farm)
    type_label = (
        "Facture client"
        if invoice.invoice_type == invoice.InvoiceType.CUSTOMER
        else "Facture fournisseur"
    )

    story.append(Paragraph(f"<b>{farm.name}</b>", styles["Title"]))
    story.append(Paragraph(type_label, styles["Heading2"]))
    story.append(Spacer(1, 6))
    story.append(Paragraph(f"N° <b>{invoice.number}</b>", styles["Normal"]))
    story.append(
        Paragraph(
            f"Date d'émission : {format_farm_date(farm, invoice.issued_at)}",
            styles["Normal"],
        )
    )
    if invoice.due_at:
        story.append(
            Paragraph(
                f"Échéance : {format_farm_date(farm, invoice.due_at)}",
                styles["Normal"],
            )
        )
    story.append(Paragraph(f"Statut : {invoice.get_status_display()}", styles["Normal"]))
    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            f"Partenaire : <b>{partner.name}</b>"
            + (f" — {partner.phone}" if getattr(partner, "phone", "") else ""),
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 12))

    rows = [["Description", "Qté", "Unité", f"P.U. ({cur})", f"Total ({cur})"]]
    for item in invoice.items.all().order_by("created_at"):
        rows.append(
            [
                item.description,
                f"{item.quantity}",
                item.unit,
                f"{int(item.unit_price_xof):,}".replace(",", " "),
                f"{int(item.line_total_xof):,}".replace(",", " "),
            ]
        )

    table = Table(rows, colWidths=[70 * mm, 20 * mm, 20 * mm, 30 * mm, 30 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f3d2b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f7f5")]),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 14))

    totals = [
        ["Sous-total", f"{int(invoice.subtotal_xof):,} {cur}".replace(",", " ")],
        ["Taxes", f"{int(invoice.tax_xof):,} {cur}".replace(",", " ")],
        ["Total", f"{int(invoice.total_xof):,} {cur}".replace(",", " ")],
        ["Payé", f"{int(invoice.amount_paid_xof):,} {cur}".replace(",", " ")],
        ["Reste dû", f"{int(invoice.balance_due_xof):,} {cur}".replace(",", " ")],
    ]
    totals_table = Table(totals, colWidths=[40 * mm, 45 * mm], hAlign="RIGHT")
    totals_table.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 2), (-1, 2), "Helvetica-Bold"),
                ("FONTNAME", (0, 4), (-1, 4), "Helvetica-Bold"),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    story.append(totals_table)

    if invoice.notes:
        story.append(Spacer(1, 16))
        story.append(Paragraph(f"Notes : {invoice.notes}", styles["Normal"]))

    story.append(Spacer(1, 20))
    story.append(
        Paragraph(
            f"Document généré par Farm Manager — montants en {cur}.",
            styles["Normal"],
        )
    )

    doc.build(story)
    return buffer.getvalue()


def build_owner_report_pdf(*, report) -> bytes:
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
    farm = report.farm
    snap = report.snapshot or {}
    live = snap.get("livestock") or {}
    avi = snap.get("aviculture") or {}
    lait = snap.get("lait") or {}
    sante = snap.get("sante") or {}
    stocks = snap.get("stocks") or {}
    commercial = snap.get("commercial") or {}
    finance = snap.get("finance") or {}

    def money(v):
        try:
            return f"{int(float(v)):,} FCFA".replace(",", " ")
        except (TypeError, ValueError):
            return f"{v} FCFA"

    story.append(Paragraph(f"<b>{farm.name}</b>", styles["Title"]))
    story.append(Paragraph("Rapport au propriétaire", styles["Heading2"]))
    story.append(Paragraph(f"<b>{report.title}</b>", styles["Heading3"]))
    story.append(
        Paragraph(
            f"Période : {report.period_start} → {report.period_end}",
            styles["Normal"],
        )
    )
    story.append(
        Paragraph(f"Statut : {report.get_status_display()}", styles["Normal"])
    )
    story.append(Spacer(1, 12))

    rows = [
        ["Indicateur", "Valeur"],
        ["Effectif actuel", str(live.get("effectif_actuel", "—"))],
        ["Naissances", str(live.get("naissances", "—"))],
        ["Décès (période)", str(live.get("deces_periode", "—"))],
        ["Décès lots volailles", str(live.get("deces_lots_volailles", "—"))],
        ["Œufs collectés (brut)", str(avi.get("oeufs_collectes", "—"))],
        ["Œufs nets", str(avi.get("oeufs_nets", "—"))],
        ["Œufs cassés", str(avi.get("oeufs_casses", "—"))],
        ["Lait trait (litres)", str(lait.get("litres_traits", "—"))],
        ["Lait pour la vente (litres)", str(lait.get("litres_vente", "—"))],
        ["Décès lots (aviculture)", str(avi.get("deces_lots", "—"))],
        ["Actes sanitaires", str(sante.get("actes_periode", "—"))],
        ["Sorties de stock (qté)", str(stocks.get("sorties_quantite", "—"))],
        ["Articles sous seuil", str(stocks.get("articles_sous_seuil", "—"))],
        ["Valeur stock estimée", money(stocks.get("valeur_estimee_xof", 0))],
        ["Achats (commandes)", str(commercial.get("achats_commandes", "—"))],
        ["Achats (montant)", money(commercial.get("achats_total_xof", 0))],
        ["Ventes (commandes)", str(commercial.get("ventes_commandes", "—"))],
        ["Ventes (montant)", money(commercial.get("ventes_total_xof", 0))],
        ["Recettes", money(finance.get("recettes_xof", 0))],
        ["Dépenses", money(finance.get("depenses_xof", 0))],
        ["Trésorerie", money(finance.get("tresorerie_xof", 0))],
        ["Créances clients", money(finance.get("creances_xof", 0))],
        ["Dettes fournisseurs", money(finance.get("dettes_xof", 0))],
    ]
    table = Table(rows, colWidths=[90 * mm, 70 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f3d2b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#f4f7f5")],
                ),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 14))

    if report.difficulties:
        story.append(Paragraph("<b>Difficultés rencontrées</b>", styles["Heading3"]))
        story.append(Paragraph(report.difficulties.replace("\n", "<br/>"), styles["Normal"]))
        story.append(Spacer(1, 8))
    if report.recommendations:
        story.append(Paragraph("<b>Recommandations du gérant</b>", styles["Heading3"]))
        story.append(
            Paragraph(report.recommendations.replace("\n", "<br/>"), styles["Normal"])
        )
        story.append(Spacer(1, 8))

    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "Document généré par Farm Manager — montants en FCFA (XOF).",
            styles["Normal"],
        )
    )
    doc.build(story)
    return buffer.getvalue()

