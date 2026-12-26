"""Ticket digital: lo abre el cliente desde el QR o WhatsApp, sin cuenta."""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.db import Db
from app.models import Business, Order
from app.schemas import TicketItemOut, TicketOut

router = APIRouter(prefix="/api/tickets", tags=["ticket digital"])


@router.get("/{token}")
def read_ticket(token: str, db: Db) -> TicketOut:
    row = db.execute(
        select(Order, Business)
        .join(Business, Business.id == Order.business_id)
        .options(selectinload(Order.items))
        .where(Order.ticket_token == token, Business.is_active)
    ).first()
    if row is None or row.Order.paid_at is None or row.Order.payment_method is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontramos este ticket")
    order, business = row.Order, row.Business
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
        items=[TicketItemOut.model_validate(item) for item in order.items],
    )
