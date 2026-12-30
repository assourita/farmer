"""Rapport mensuel du propriétaire : PDF de synthèse + envoi automatique."""

from __future__ import annotations

import calendar
import logging
from datetime import date
from io import BytesIO

from django.conf import settings
from django.core.mail import EmailMessage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .kpis import REFERENCES, breeding_kpis, forecasts
from .services import owner_period_snapshot

logger = logging.getLogger("apps.reports")
MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
          "septembre", "octobre", "novembre", "décembre"]
GREEN = colors.HexColor("#1f5135")
SAND = colors.HexColor("#f4efe4")


def month_bounds(month: str | None) -> tuple[date, date]:
    """'2026-11' → (1er, dernier jour). Par défaut : le mois précédent."""
    if month:
        year, mon = (int(x) for x in month.split("-")[:2])
    else:
        today = date.today()
        year, mon = (today.year, today.month - 1) if today.month > 1 else (today.year - 1, 12)
    return date(year, mon, 1), date(year, mon, calendar.monthrange(year, mon)[1])


def _xof(value) -> str:
    try:
        return f"{int(float(value or 0)):,}".replace(",", " ") + " FCFA"
    except (TypeError, ValueError):
        return "—"


def _num(value, unit="") -> str:
    if value is None:
        return "—"
    return f"{value}".replace(".", ",") + (f" {unit}" if unit else "")


def _table(rows, widths, header=True):
    t = Table(rows, colWidths=widths)
    style = [
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#d9d4c7")),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
    ]
    if header:
        style += [
            ("BACKGROUND", (0, 0), (-1, 0), GREEN),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ]
    t.setStyle(TableStyle(style))
    return t


def monthly_data(farm, start: date, end: date) -> dict:
    return {
        "snapshot": owner_period_snapshot(farm=farm, period_start=start, period_end=end),
        "kpis": breeding_kpis(farm=farm, start=start, end=end),
        "forecast": forecasts(farm=farm),
    }


def build_monthly_pdf(*, farm, start: date, end: date) -> bytes:
    data = monthly_data(farm, start, end)
    snap, kpi, fc = data["snapshot"], data["kpis"], data["forecast"]
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"Rapport mensuel {farm.name}")
    styles = getSampleStyleSheet()
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], textColor=GREEN, spaceBefore=10, spaceAfter=4)
    small = ParagraphStyle("small", parent=styles["Normal"], fontSize=8, textColor=colors.grey)
    story = []
    title = f"{MONTHS[start.month - 1].capitalize()} {start.year}"
    story.append(Paragraph(f"<b>{farm.name}</b>", styles["Title"]))
    story.append(Paragraph(f"Rapport mensuel — {title}", styles["Heading3"]))
    story.append(Spacer(1, 6))

    fin = snap["finance"]
    s = kpi["summary"]
    cards = [
        ["Recettes", "Dépenses", "Trésorerie", "Taux de ponte"],
        [_xof(fin["recettes_xof"]), _xof(fin["depenses_xof"]), _xof(fin["tresorerie_xof"]),
         _num(s.get("laying_rate_pct"), "%")],
    ]
    t = Table(cards, colWidths=[44 * mm] * 4)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SAND),
        ("FONTSIZE", (0, 0), (-1, 0), 8), ("TEXTCOLOR", (0, 0), (-1, 0), colors.grey),
        ("FONTSIZE", (0, 1), (-1, 1), 12), ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("BOX", (0, 0), (-1, -1), 0.5, SAND), ("INNERGRID", (0, 0), (-1, -1), 2, colors.white),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(t)

    alerts = kpi["alerts"] + fc["alerts"]
    if alerts:
        story.append(Paragraph("Points d'attention", h2))
        for a in alerts[:10]:
            mark = "●" if a["level"] == "critical" else "○"
            story.append(Paragraph(f"{mark} {a['message']}", styles["Normal"]))

    story.append(Paragraph("Indicateurs d'élevage", h2))
    rows = [["Indicateur", "Valeur", "Référence"]]
    for code, value in [
        ("laying_rate_pct", s.get("laying_rate_pct")),
        ("mortality_pct_month", s.get("mortality_pct_month")),
        ("feed_conversion_egg", s.get("feed_conversion_egg")),
        ("broken_pct", s.get("broken_pct")),
    ]:
        ref = REFERENCES[code]
        bound = f"≥ {ref['min']}" if "min" in ref else f"≤ {ref['max']}"
        rows.append([ref["label"], _num(value, ref["unit"]), f"{bound} {ref['unit']}".strip()])
    rows.append(["Coût de revient par œuf", _xof(s.get("cost_per_egg_xof")) if s.get("cost_per_egg_xof") else "—", ""])
    rows.append(["Œufs collectés (nets)", f"{s.get('eggs', 0)} ({s.get('eggs_net', 0)})", ""])
    if s.get("average_daily_gain_g"):
        rows.append(["Gain moyen quotidien", _num(s["average_daily_gain_g"], "g/j"), ""])
    story.append(_table(rows, [80 * mm, 50 * mm, 46 * mm]))

    if kpi["batches"]:
        story.append(Paragraph("Par lot", h2))
        rows = [["Lot", "Effectif", "Ponte", "Mortalité", "Aliment", "Coût/œuf"]]
        for b in kpi["batches"]:
            rows.append([b["code"], str(b["headcount"]), _num(b["laying_rate_pct"], "%"),
                         _num(b["mortality_pct_month"], "%"), _num(b["feed_kg"], "kg"),
                         _xof(b.get("cost_per_egg_xof")) if b.get("cost_per_egg_xof") else "—"])
        story.append(_table(rows, [36 * mm, 24 * mm, 26 * mm, 28 * mm, 30 * mm, 32 * mm]))

    story.append(Paragraph("Finances", h2))
    story.append(_table([
        ["Poste", "Montant"],
        ["Recettes du mois", _xof(fin["recettes_xof"])],
        ["Dépenses du mois", _xof(fin["depenses_xof"])],
        ["Créances clients", _xof(fin["creances_xof"])],
        ["Dettes fournisseurs", _xof(fin["dettes_xof"])],
        ["Trésorerie projetée à 30 jours", _xof(fc["cash"]["projected_xof"])],
    ], [110 * mm, 66 * mm]))

    if fc["feed"]:
        story.append(Paragraph("Stock d'aliment", h2))
        rows = [["Aliment", "En stock", "Conso/jour", "Jours restants"]]
        for f in fc["feed"]:
            rows.append([f["name"], _num(f["on_hand"], f["unit"]), _num(f["daily_use"], f["unit"]),
                         _num(f["days_left"])])
        story.append(_table(rows, [70 * mm, 36 * mm, 36 * mm, 34 * mm]))

    live, av = snap["livestock"], snap["aviculture"]
    story.append(Paragraph("Activité", h2))
    story.append(_table([
        ["Élément", "Nombre"],
        ["Animaux suivis", str(live["animaux_vivants"])],
        ["Naissances", str(live["naissances"])],
        ["Décès (animaux + lots)", str(live["deces_periode"] + live["deces_lots_volailles"])],
        ["Actes sanitaires", str(snap["sante"]["actes_periode"])],
        ["Ventes (commandes)", str(snap["commercial"]["ventes_commandes"])],
        ["Œufs cassés", str(av["oeufs_casses"])],
        ["Lait trait (litres)", str(snap["lait"]["litres_traits"])],
    ], [110 * mm, 66 * mm]))
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        f"Période du {start:%d/%m/%Y} au {end:%d/%m/%Y}. Les références sont indicatives "
        "(poules pondeuses en production) et les prévisions reposent sur les 3 dernières semaines.",
        small,
    ))
    doc.build(story)
    return buffer.getvalue()


def owner_recipients(farm) -> list:
    from django.db.models import Q

    from apps.farms.models import FarmMembership

    return [
        m.user for m in FarmMembership.objects.filter(
            Q(role__code="OWNER") | Q(roles__code="OWNER"), farm=farm, is_active=True
        ).select_related("user").distinct()
    ]


def send_monthly_report(farm, *, month: str | None = None) -> dict:
    """Envoie le PDF par courriel et prévient par WhatsApp / SMS."""
    from apps.notifications.services import send_message

    start, end = month_bounds(month)
    pdf = build_monthly_pdf(farm=farm, start=start, end=end)
    label = f"{MONTHS[start.month - 1]} {start.year}"
    sent_mail, sent_msg = 0, 0
    for user in owner_recipients(farm):
        if user.email:
            mail = EmailMessage(
                subject=f"{farm.name} — rapport de {label}",
                body=(f"Bonjour {user.first_name or user.username},\n\n"
                      f"Vous trouverez ci-joint le rapport mensuel de {farm.name} pour {label}.\n\n"
                      f"Il est aussi disponible dans l'application : {settings.FRONTEND_URL}/rapports\n"),
                to=[user.email],
            )
            mail.attach(f"rapport-{start:%Y-%m}.pdf", pdf, "application/pdf")
            try:
                mail.send()
                sent_mail += 1
            except OSError:
                logger.exception("Courriel du rapport mensuel non envoyé")
        phone = user.phone or getattr(farm, "owner_phone", "")
        if phone:
            msg = send_message(
                to=phone, kind="monthly_report", farm=farm, reference=f"{start:%Y-%m}",
                message=(f"[{farm.name}] Le rapport de {label} est prêt"
                         + (" (envoyé par courriel)" if user.email else "")
                         + f" : {settings.FRONTEND_URL}/rapports"),
            )
            sent_msg += msg.status == msg.Status.SENT
    return {"month": f"{start:%Y-%m}", "emails": sent_mail, "messages": sent_msg, "bytes": len(pdf)}
