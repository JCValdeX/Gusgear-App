"""Reportes: el dueño cuenta un problema, idea o duda y el admin lo atiende."""

import uuid
from datetime import UTC, datetime
from html import escape
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.config import settings
from app.db import Db
from app.deps import OwnerAccess, require_platform_admin, within_daily_limit
from app.mailer import send_email
from app.models import Report, ReportStatus, User
from app.schemas import AdminReportOut, AdminReportUpdate, ReportIn, ReportOut
from app.security import report_limiter

owner_router = APIRouter(prefix="/api/businesses/{business_id}", tags=["reportes"])
admin_router = APIRouter(
    prefix="/api/admin/reports",
    tags=["administración"],
    dependencies=[Depends(require_platform_admin, scope="function")],
)

KIND_NAMES = {"problem": "Problema", "idea": "Idea", "question": "Duda"}
AREA_NAMES = {
    "caja": "Caja",
    "menu": "Menú",
    "resumen": "Resumen",
    "equipo": "Equipo y acceso",
    "otro": "Otro",
}


@owner_router.get("/reports")
def list_reports(access: OwnerAccess, db: Db) -> list[ReportOut]:
    return db.scalars(
        select(Report)
        .where(Report.business_id == access.business.id)
        .order_by(Report.created_at.desc())
        .limit(50)
    ).all()


def notify_admins(db: Db, report: Report, business_name: str, author: User) -> None:
    """Avisa por correo a quienes administran Gusgear. Si falla, el reporte ya quedó guardado."""
    admins = db.scalars(select(User.email).where(User.is_platform_admin)).all()
    kind, area = KIND_NAMES[report.kind], AREA_NAMES.get(report.area, report.area)
    subject = f"{kind} de {business_name}: {area}"
    link = f"{settings.public_url}/admin/reportes"
    text = (
        f"{author.name} ({author.email}) de {business_name} mandó un reporte.\n\n"
        f"Tipo: {kind}\nDónde: {area}\n\n{report.message}\n\nAtiéndelo en {link}"
    )
    message = escape(report.message).replace("\n", "<br>")
    html = (
        f"<p><strong>{escape(author.name)}</strong> ({escape(author.email)}) de "
        f"<strong>{escape(business_name)}</strong> mandó un reporte.</p>"
        f"<p>Tipo: {kind}<br>Dónde: {area}</p>"
        f'<p style="padding:12px;background:#f7f3ea;border-radius:8px">{message}</p>'
        f'<p><a href="{escape(link)}">Atenderlo en Gusgear</a></p>'
    )
    for email in admins:
        send_email(email, subject, text, html)


@owner_router.post("/reports", status_code=status.HTTP_201_CREATED)
def create_report(data: ReportIn, access: OwnerAccess, db: Db) -> ReportOut:
    within_daily_limit(
        report_limiter, access, "Ya mandaste muchos reportes hoy. Vuelve a intentar mañana"
    )
    report = Report(business_id=access.business.id, author_id=access.user.id, **data.model_dump())
    db.add(report)
    db.commit()
    db.refresh(report)
    notify_admins(db, report, access.business.name, access.user)
    return report


def to_admin_report(report: Report) -> AdminReportOut:
    return AdminReportOut(
        **ReportOut.model_validate(report).model_dump(),
        business_id=report.business_id,
        business_name=report.business.name,
        author_name=report.author.name if report.author else None,
        author_email=report.author.email if report.author else None,
    )


@admin_router.get("")
def admin_list_reports(db: Db, state: Literal["open", "resolved"] = "open") -> list[AdminReportOut]:
    newest_first = state == "resolved"
    reports = db.scalars(
        select(Report)
        .options(joinedload(Report.business), joinedload(Report.author))
        .where(Report.status == ReportStatus(state))
        # Abiertos: el más viejo primero, para atenderlos en orden.
        .order_by(Report.created_at.desc() if newest_first else Report.created_at)
        .limit(200)
    )
    return [to_admin_report(r) for r in reports]


@admin_router.patch("/{report_id}")
def admin_update_report(report_id: uuid.UUID, data: AdminReportUpdate, db: Db) -> AdminReportOut:
    report = db.scalar(
        select(Report)
        .options(joinedload(Report.business), joinedload(Report.author))
        .where(Report.id == report_id)
    )
    if report is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Reporte no encontrado")
    report.status = data.status
    report.reply = data.reply
    report.resolved_at = datetime.now(UTC) if data.status == ReportStatus.resolved else None
    db.commit()
    return to_admin_report(report)
