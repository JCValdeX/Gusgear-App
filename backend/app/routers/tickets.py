"""Ticket digital: lo abre el cliente desde el QR o WhatsApp, sin cuenta."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.db import Db
from app.models import Business, Order
from app.routers.auth import client_ip
from app.schemas import TicketItemOut, TicketOut
from app.security import ticket_limiter

router = APIRouter(prefix="/api/tickets", tags=["ticket digital"])

# El enlace del ticket digital funciona estos días después del cobro.
TICKET_DAYS = 60


def ticket_expires_at(paid_at: datetime) -> datetime:
    return paid_at + timedelta(days=TICKET_DAYS)


def ticket_expired(paid_at: datetime) -> bool:
    return datetime.now(UTC) >= ticket_expires_at(paid_at)


@router.get("/{token}")
def read_ticket(token: str, request: Request, db: Db) -> TicketOut:
    if not ticket_limiter.hit(client_ip(request)):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiadas consultas. Espera un minuto y vuelve a intentar",
        )
    row = db.execute(
        select(Order, Business)
        .join(Business, Business.id == Order.business_id)
        .options(selectinload(Order.items))
        .where(Order.ticket_token == token, Business.is_active)
    ).first()
    if row is None or row.Order.paid_at is None or row.Order.payment_method is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Revisa que el enlace esté completo")
    order, business = row.Order, row.Business
    if ticket_expired(order.paid_at):
        raise HTTPException(
            status.HTTP_410_GONE,
            f"Los tickets digitales duran {TICKET_DAYS} días y este ya venció. "
            "Si lo necesitas, pídelo en el negocio",
        )
    return TicketOut(
        business_name=business.name,
        business_address=business.address,
        business_phone=business.phone,
        currency=business.currency,
        timezone=business.timezone,
        number=order.number,
        label=order.label,
        kind=order.kind,
        total_cents=order.total_cents,
        payment_method=order.payment_method,
        paid_at=order.paid_at,
        cash_received_cents=order.cash_received_cents,
        card_surcharge_cents=order.card_surcharge_cents,
        items=[TicketItemOut.model_validate(item) for item in order.items],
        expires_at=ticket_expires_at(order.paid_at),
    )
