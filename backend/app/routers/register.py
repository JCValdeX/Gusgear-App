"""Caja: abrirla, tomar pedidos y cobrarlos. La usan dueños y cajeros."""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db import Db
from app.deps import BusinessAccess, StaffAccess
from app.models import (
    Business,
    CashSession,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    Product,
)
from app.schemas import (
    CashSessionOut,
    OpenRegisterIn,
    OrderIn,
    OrderOut,
    PayIn,
    RegisterOut,
)

router = APIRouter(prefix="/api/businesses/{business_id}", tags=["caja"])


def open_session(db: Session, access: BusinessAccess) -> CashSession | None:
    return db.scalar(
        select(CashSession).where(
            CashSession.business_id == access.business.id, CashSession.closed_at.is_(None)
        )
    )


def require_open_session(db: Session, access: BusinessAccess) -> CashSession:
    session = open_session(db, access)
    if session is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "La caja está cerrada. Ábrela primero")
    return session


def find_order(db: Session, access: BusinessAccess, order_id: uuid.UUID) -> Order:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id, Order.business_id == access.business.id)
    )
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pedido no encontrado")
    return order


def close_if_done(order: Order, now: datetime) -> None:
    """Un pedido se cierra cuando ya está listo y pagado."""
    if order.ready_at and order.paid_at:
        order.status = OrderStatus.closed
        order.closed_at = now


def require_unpaid_open(order: Order) -> None:
    if order.status != OrderStatus.open:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido ya está cerrado")
    if order.paid_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido ya está cobrado")


def fill_order(db: Session, access: BusinessAccess, order: Order, data: OrderIn) -> None:
    """Pone los productos con el precio del menú; el precio nunca viene del navegador."""
    ids = {item.product_id for item in data.items}
    products = {
        p.id: p
        for p in db.scalars(
            select(Product).where(Product.id.in_(ids), Product.business_id == access.business.id)
        )
    }
    if len(products) != len(ids):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Producto no encontrado")
    order.label = data.label
    order.kind = data.kind
    order.items = [
        OrderItem(
            product_id=item.product_id,
            name=products[item.product_id].name,
            unit_price_cents=products[item.product_id].price_cents,
            quantity=item.quantity,
            note=item.note,
            position=position,
        )
        for position, item in enumerate(data.items)
    ]
    order.total_cents = sum(i.unit_price_cents * i.quantity for i in order.items)


@router.get("/register")
def get_register(access: StaffAccess, db: Db) -> RegisterOut:
    session = open_session(db, access)
    sales = 0
    if session:
        sales = db.scalar(
            select(func.coalesce(func.sum(Order.total_cents), 0)).where(
                Order.session_id == session.id,
                Order.paid_at.is_not(None),
                Order.status != OrderStatus.cancelled,
            )
        )
    last_opening = db.scalar(
        select(CashSession.opening_cash_cents)
        .where(CashSession.business_id == access.business.id)
        .order_by(CashSession.opened_at.desc())
        .limit(1)
    )
    return RegisterOut(
        session=session
        and CashSessionOut(
            id=session.id,
            opened_at=session.opened_at,
            opened_by=session.opened_by.name if session.opened_by else "",
            opening_cash_cents=session.opening_cash_cents,
        ),
        sales_cents=sales,
        suggested_opening_cents=last_opening,
        now=datetime.now(UTC),
    )


@router.post("/register/open", status_code=status.HTTP_201_CREATED)
def open_register(data: OpenRegisterIn, access: StaffAccess, db: Db) -> RegisterOut:
    db.add(
        CashSession(
            business_id=access.business.id,
            opened_by_id=access.user.id,
            opening_cash_cents=data.opening_cash_cents,
        )
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "La caja ya está abierta") from None
    return get_register(access, db)


@router.get("/orders")
def list_orders(access: StaffAccess, db: Db) -> list[OrderOut]:
    """Pedidos de la caja abierta, el más nuevo primero."""
    session = open_session(db, access)
    if session is None:
        return []
    orders = db.scalars(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.session_id == session.id)
        .order_by(Order.number.desc())
    )
    return [OrderOut.model_validate(o) for o in orders]


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(data: OrderIn, access: StaffAccess, db: Db) -> OrderOut:
    session = require_open_session(db, access)
    # Bloquea el negocio un instante para que dos cajas no saquen el mismo número.
    db.scalar(select(Business.id).where(Business.id == access.business.id).with_for_update())
    last = db.scalar(select(func.max(Order.number)).where(Order.business_id == access.business.id))
    order = Order(business_id=access.business.id, session_id=session.id, number=(last or 0) + 1)
    fill_order(db, access, order, data)
    db.add(order)
    db.commit()
    return OrderOut.model_validate(order)


@router.put("/orders/{order_id}")
def update_order(order_id: uuid.UUID, data: OrderIn, access: StaffAccess, db: Db) -> OrderOut:
    order = find_order(db, access, order_id)
    require_unpaid_open(order)
    fill_order(db, access, order, data)
    # Si pidieron algo más, hay que prepararlo: el cronómetro vuelve a correr.
    order.ready_at = None
    db.commit()
    return OrderOut.model_validate(order)


@router.post("/orders/{order_id}/pay")
def pay_order(order_id: uuid.UUID, data: PayIn, access: StaffAccess, db: Db) -> OrderOut:
    order = find_order(db, access, order_id)
    require_unpaid_open(order)
    if data.method == PaymentMethod.cash:
        received = data.cash_received_cents
        if received is None:
            received = order.total_cents
        if received < order.total_cents:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "El pago es menor que el total"
            )
        order.cash_received_cents = received
    now = datetime.now(UTC)
    order.payment_method = data.method
    order.paid_at = now
    if data.close and order.ready_at is None:
        order.ready_at = now
    close_if_done(order, now)
    db.commit()
    return OrderOut.model_validate(order)


@router.post("/orders/{order_id}/ready")
def mark_ready(order_id: uuid.UUID, access: StaffAccess, db: Db) -> OrderOut:
    """Ya se preparó: se detiene el cronómetro. Si ya se pagó, el pedido se cierra."""
    order = find_order(db, access, order_id)
    if order.status != OrderStatus.open:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido ya está cerrado")
    if order.ready_at is None:
        now = datetime.now(UTC)
        order.ready_at = now
        close_if_done(order, now)
        db.commit()
    return OrderOut.model_validate(order)


@router.post("/orders/{order_id}/cancel")
def cancel_order(order_id: uuid.UUID, access: StaffAccess, db: Db) -> OrderOut:
    order = find_order(db, access, order_id)
    require_unpaid_open(order)
    order.status = OrderStatus.cancelled
    order.closed_at = datetime.now(UTC)
    db.commit()
    return OrderOut.model_validate(order)
