"""Caja: abrirla, tomar pedidos y cobrarlos. La usan dueños y cajeros."""

import secrets
import uuid
from datetime import UTC, date, datetime, time
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.db import Db
from app.deps import BusinessAccess, ManagerAccess, OwnerAccess, StaffAccess
from app.models import (
    Business,
    CashSession,
    Order,
    OrderItem,
    OrderStatus,
    PaymentMethod,
    Product,
)
from app.routers.tickets import TICKET_DAYS, ticket_expired
from app.schemas import (
    MAX_CENTS,
    CashCutDetail,
    CashCutOut,
    CashCutsOut,
    CashSessionOut,
    CashSummary,
    CloseRegisterIn,
    OpenCashSummary,
    OpenRegisterIn,
    OrderIn,
    OrderOut,
    PayIn,
    RegisterOut,
    TicketLinkOut,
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


def lock_business(db: Session, access: BusinessAccess) -> None:
    """Pone en fila lo que cambia la caja: tomar pedidos y cerrarla."""
    db.scalar(select(Business.id).where(Business.id == access.business.id).with_for_update())


def find_order(db: Session, access: BusinessAccess, order_id: uuid.UUID) -> Order:
    """Trae el pedido para cambiarlo. Lo bloquea hasta guardar: si dos dispositivos lo
    cobran, editan o cancelan a la vez, el segundo espera y ve lo que hizo el primero."""
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.id == order_id, Order.business_id == access.business.id)
        .with_for_update(of=Order)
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
    total = sum(i.unit_price_cents * i.quantity for i in order.items)
    if total > MAX_CENTS:
        # Casi siempre es un error al teclear la cantidad.
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "El pedido pasa de un millón. Revisa las cantidades",
        )
    order.total_cents = total


def percent_of(cents: int, bp: int) -> int:
    """bp centésimas de por ciento de cents, redondeado al centavo (350 = 3.5 %)."""
    return (cents * bp + 5000) // 10000


def apply_card_fee(order: Order, business: Business) -> None:
    """Comisión de la terminal: se suma al total si la paga el cliente y se anota lo que cobra."""
    surcharge = (
        percent_of(order.total_cents, business.card_fee_bp) if business.card_fee_to_customer else 0
    )
    order.card_surcharge_cents = surcharge
    order.total_cents += surcharge
    # La terminal cobra sobre lo que se pasa por ella, con todo y recargo.
    order.card_fee_cents = percent_of(order.total_cents, business.card_fee_bp)


def summarize(db: Session, sessions: list[CashSession]) -> dict[uuid.UUID, CashSummary]:
    """Ventas cobradas de cada caja, separadas por forma de pago."""
    rows = db.execute(
        select(
            Order.session_id,
            Order.payment_method,
            func.sum(Order.total_cents),
            func.count(),
            func.sum(Order.card_fee_cents),
        )
        .where(
            Order.session_id.in_([s.id for s in sessions]),
            Order.paid_at.is_not(None),
            Order.status != OrderStatus.cancelled,
        )
        .group_by(Order.session_id, Order.payment_method)
    )
    sales: dict[uuid.UUID, dict[PaymentMethod, int]] = {s.id: {} for s in sessions}
    counts: dict[uuid.UUID, int] = {s.id: 0 for s in sessions}
    fees: dict[uuid.UUID, int] = {s.id: 0 for s in sessions}
    for session_id, method, total, count, fee in rows:
        sales[session_id][method] = total
        counts[session_id] += count
        fees[session_id] += fee
    result = {}
    for s in sessions:
        by_method = sales[s.id]
        cash = by_method.get(PaymentMethod.cash, 0)
        result[s.id] = CashSummary(
            opening_cash_cents=s.opening_cash_cents,
            cash_sales_cents=cash,
            card_sales_cents=by_method.get(PaymentMethod.card, 0),
            transfer_sales_cents=by_method.get(PaymentMethod.transfer, 0),
            total_sales_cents=sum(by_method.values()),
            card_fees_cents=fees[s.id],
            expected_cash_cents=s.opening_cash_cents + cash,
            orders_count=counts[s.id],
        )
    return result


def unpaid_orders(db: Session, session: CashSession) -> int:
    return db.scalar(
        select(func.count()).where(
            Order.session_id == session.id,
            Order.status == OrderStatus.open,
            Order.paid_at.is_(None),
        )
    )


def cut_out(session: CashSession, summary: CashSummary) -> CashCutOut:
    assert session.closed_at is not None and session.counted_cash_cents is not None
    return CashCutOut(
        **summary.model_dump(),
        id=session.id,
        opened_at=session.opened_at,
        closed_at=session.closed_at,
        opened_by=session.opened_by.name if session.opened_by else "",
        closed_by=session.closed_by.name if session.closed_by else "",
        counted_cash_cents=session.counted_cash_cents,
        difference_cents=session.counted_cash_cents - summary.expected_cash_cents,
        notes=session.notes,
    )


@router.get("/register")
def get_register(access: StaffAccess, db: Db) -> RegisterOut:
    session = open_session(db, access)
    sales = summarize(db, [session])[session.id].total_sales_cents if session else 0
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


def session_orders(db: Session, session: CashSession) -> list[OrderOut]:
    """Pedidos de una caja, el más nuevo primero."""
    orders = db.scalars(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.session_id == session.id)
        .order_by(Order.number.desc())
    )
    return [OrderOut.model_validate(o) for o in orders]


@router.get("/orders")
def list_orders(access: StaffAccess, db: Db) -> list[OrderOut]:
    """Pedidos de la caja abierta."""
    session = open_session(db, access)
    return session_orders(db, session) if session else []


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_order(data: OrderIn, access: StaffAccess, db: Db) -> OrderOut:
    # Primero el candado y luego la caja: así nadie la cierra mientras se toma el pedido,
    # y dos cajas no sacan el mismo número.
    lock_business(db, access)
    session = require_open_session(db, access)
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
    if data.method == PaymentMethod.card and access.business.card_fee_enabled:
        apply_card_fee(order, access.business)
    now = datetime.now(UTC)
    order.payment_method = data.method
    order.paid_at = now
    if data.close and order.ready_at is None:
        order.ready_at = now
    close_if_done(order, now)
    db.commit()
    return OrderOut.model_validate(order)


@router.post("/orders/{order_id}/ticket-link")
def ticket_link(order_id: uuid.UUID, access: StaffAccess, db: Db) -> TicketLinkOut:
    """Enlace del ticket digital de un pedido cobrado. Siempre el mismo para ese pedido."""
    order = find_order(db, access, order_id)
    if order.paid_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Primero hay que cobrar el pedido")
    if ticket_expired(order.paid_at):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"El ticket digital dura {TICKET_DAYS} días y este ya venció. Puedes imprimirlo",
        )
    if order.ticket_token is None:
        order.ticket_token = secrets.token_urlsafe(16)
        db.commit()
    return TicketLinkOut(url=f"{settings.public_url}/t/{order.ticket_token}")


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


# Corte de caja


@router.get("/register/summary")
def register_summary(access: StaffAccess, db: Db) -> OpenCashSummary:
    """Lo que debe haber en la caja abierta, para el corte."""
    session = require_open_session(db, access)
    return OpenCashSummary(
        **summarize(db, [session])[session.id].model_dump(),
        opened_at=session.opened_at,
        opened_by=session.opened_by.name if session.opened_by else "",
        unpaid_orders=unpaid_orders(db, session),
    )


@router.post("/register/close")
def close_register(data: CloseRegisterIn, access: StaffAccess, db: Db) -> CashCutOut:
    # El mismo candado que al tomar un pedido: no puede entrar uno nuevo mientras se cierra.
    lock_business(db, access)
    session = require_open_session(db, access)
    pending = unpaid_orders(db, session)
    if pending:
        word = "pedido" if pending == 1 else "pedidos"
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Tienes {pending} {word} sin cobrar. Cóbralos o cancélalos antes de cerrar la caja",
        )
    now = datetime.now(UTC)
    # Los que ya se pagaron pero no se marcaron listos se dan por entregados.
    for order in db.scalars(
        select(Order).where(
            Order.session_id == session.id,
            Order.status == OrderStatus.open,
            Order.paid_at.is_not(None),
        )
    ):
        order.ready_at = order.ready_at or now
        order.status = OrderStatus.closed
        order.closed_at = now
    session.closed_at = now
    session.closed_by_id = access.user.id
    session.counted_cash_cents = data.counted_cash_cents
    session.notes = data.notes
    db.commit()
    db.refresh(session)
    return cut_out(session, summarize(db, [session])[session.id])


@router.get("/cash-cuts")
def list_cash_cuts(access: ManagerAccess, db: Db, month: date | None = None) -> CashCutsOut:
    """Cortes de un mes (el actual si no se dice), del más nuevo al más viejo.

    month: cualquier día del mes, por ejemplo 2026-12-01.
    """
    zone = ZoneInfo(access.business.timezone)
    day = month or datetime.now(zone).date()
    start = datetime.combine(day.replace(day=1), time(), zone)
    end = datetime.combine(date(day.year + day.month // 12, day.month % 12 + 1, 1), time(), zone)
    sessions = list(
        db.scalars(
            select(CashSession)
            .options(selectinload(CashSession.opened_by), selectinload(CashSession.closed_by))
            .where(
                CashSession.business_id == access.business.id,
                CashSession.closed_at.is_not(None),
                CashSession.opened_at >= start,
                CashSession.opened_at < end,
            )
            .order_by(CashSession.opened_at.desc())
        )
    )
    summaries = summarize(db, sessions)
    cuts = [cut_out(s, summaries[s.id]) for s in sessions]
    return CashCutsOut(
        cuts=cuts,
        total_sales_cents=sum(c.total_sales_cents for c in cuts),
        difference_cents=sum(c.difference_cents for c in cuts),
    )


@router.get("/cash-cuts/{cut_id}")
def get_cash_cut(cut_id: uuid.UUID, access: ManagerAccess, db: Db) -> CashCutDetail:
    """Un corte con todos los pedidos de ese turno."""
    session = db.scalar(
        select(CashSession).where(
            CashSession.id == cut_id,
            CashSession.business_id == access.business.id,
            CashSession.closed_at.is_not(None),
        )
    )
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Corte no encontrado")
    return CashCutDetail(
        cut=cut_out(session, summarize(db, [session])[session.id]),
        orders=session_orders(db, session),
    )


@router.delete("/cash-cuts/{cut_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cash_cut(cut_id: uuid.UUID, access: OwnerAccess, db: Db) -> None:
    """Borra un corte abierto por error. Solo si no tuvo ventas: el dinero cobrado no se borra."""
    session = db.scalar(
        select(CashSession)
        .where(
            CashSession.id == cut_id,
            CashSession.business_id == access.business.id,
            CashSession.closed_at.is_not(None),
        )
        .with_for_update()
    )
    if session is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Corte no encontrado")
    if summarize(db, [session])[session.id].orders_count:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Este corte tiene ventas cobradas y no se puede borrar"
        )
    # Sus pedidos cancelados se borran con él.
    db.delete(session)
    db.commit()
