"""Resumen del dueño: cómo van las ventas, con datos de la caja."""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session, selectinload

from app.db import Db
from app.deps import BusinessAccess, ManagerAccess
from app.models import CashSession, Order, OrderItem, OrderStatus, Product
from app.routers.register import cut_out, summarize
from app.schemas import (
    DailySalesOut,
    DashboardOut,
    DaySales,
    HourSales,
    PaymentTotal,
    TopProduct,
)

router = APIRouter(prefix="/api/businesses/{business_id}", tags=["resumen"])


def month_bounds(day: date) -> tuple[date, date]:
    start = day.replace(day=1)
    return start, date(start.year + start.month // 12, start.month % 12 + 1, 1)


class Sales:
    """Ventas cobradas del negocio, contadas en su zona horaria."""

    def __init__(self, db: Session, access: BusinessAccess):
        self.db = db
        self.business_id = access.business.id
        self.tz = access.business.timezone
        self.zone = ZoneInfo(self.tz)
        # Hora local de cada pedido, para agrupar por día y por hora.
        self.local = func.timezone(self.tz, Order.created_at)

    def at(self, day: date) -> datetime:
        return datetime.combine(day, time(), self.zone)

    def paid(self, query: Select, start: datetime, end: datetime) -> Select:
        return query.where(
            Order.business_id == self.business_id,
            Order.paid_at.is_not(None),
            Order.status != OrderStatus.cancelled,
            Order.created_at >= start,
            Order.created_at < end,
        )

    def total(self, start: datetime, end: datetime) -> tuple[int, int]:
        query = select(func.coalesce(func.sum(Order.total_cents), 0), func.count())
        sales, count = self.db.execute(self.paid(query, start, end)).one()
        return sales, count

    def prep_seconds(self, start: datetime, end: datetime) -> float | None:
        seconds = func.extract("epoch", Order.ready_at - Order.created_at)
        value = self.db.scalar(
            select(func.avg(seconds)).where(
                Order.business_id == self.business_id,
                Order.ready_at.is_not(None),
                Order.status != OrderStatus.cancelled,
                Order.created_at >= start,
                Order.created_at < end,
            )
        )
        return None if value is None else float(value)

    def by_day(self, start: datetime, end: datetime) -> dict[date, tuple[int, int]]:
        day = func.date(self.local)
        query = select(day, func.sum(Order.total_cents), func.count()).group_by(day)
        return {d: (s, c) for d, s, c in self.db.execute(self.paid(query, start, end))}


@router.get("/dashboard")
def dashboard(access: ManagerAccess, db: Db) -> DashboardOut:
    sales = Sales(db, access)
    now = datetime.now(UTC)
    today = now.astimezone(sales.zone).date()
    start, tomorrow = sales.at(today), sales.at(today + timedelta(days=1))
    yesterday = sales.at(today - timedelta(days=1))
    week = timedelta(days=7)
    month_start, month_end = (sales.at(d) for d in month_bounds(today))

    today_sales, today_orders = sales.total(start, tomorrow)
    last_week_sales, _ = sales.total(start - week, now - week)
    month_sales, _ = sales.total(month_start, month_end)
    month_days = len(sales.by_day(month_start, month_end))

    top = db.execute(
        sales.paid(
            select(OrderItem.name, func.sum(OrderItem.quantity).label("quantity"))
            .join(Order, OrderItem.order_id == Order.id)
            .group_by(OrderItem.name)
            .order_by(func.sum(OrderItem.quantity).desc(), OrderItem.name)
            .limit(5),
            month_start,
            month_end,
        )
    )
    payments = db.execute(
        sales.paid(
            select(Order.payment_method, func.sum(Order.total_cents))
            .group_by(Order.payment_method)
            .order_by(func.sum(Order.total_cents).desc()),
            month_start,
            month_end,
        )
    )
    card_fees = db.scalar(
        sales.paid(select(func.coalesce(func.sum(Order.card_fee_cents), 0)), month_start, month_end)
    )
    hour = func.extract("hour", sales.local)
    hours = db.execute(
        sales.paid(
            select(hour, func.sum(Order.total_cents)).group_by(hour).order_by(hour),
            month_start,
            month_end,
        )
    )
    products = db.execute(
        select(func.count(), func.count().filter(Product.is_available.is_(False))).where(
            Product.business_id == access.business.id
        )
    ).one()
    cuts = list(
        db.scalars(
            select(CashSession)
            .options(selectinload(CashSession.opened_by), selectinload(CashSession.closed_by))
            .where(
                CashSession.business_id == access.business.id,
                CashSession.closed_at.is_not(None),
            )
            .order_by(CashSession.opened_at.desc())
            .limit(3)
        )
    )
    summaries = summarize(db, cuts)

    return DashboardOut(
        today=today,
        today_sales_cents=today_sales,
        last_week_sales_cents=last_week_sales,
        today_orders=today_orders,
        today_prep_seconds=sales.prep_seconds(start, tomorrow),
        yesterday_prep_seconds=sales.prep_seconds(yesterday, start),
        month_sales_cents=month_sales,
        month_days=month_days,
        products_count=products[0],
        unavailable_products=products[1],
        top_products=[TopProduct(name=n, quantity=q) for n, q in top],
        payments=[PaymentTotal(method=m, sales_cents=s) for m, s in payments],
        month_card_fees_cents=card_fees,
        hours=[HourSales(hour=int(h), sales_cents=s) for h, s in hours],
        recent_cuts=[cut_out(c, summaries[c.id]) for c in cuts],
    )


@router.get("/dashboard/daily")
def daily_sales(access: ManagerAccess, db: Db, month: date | None = None) -> DailySalesOut:
    """Ventas por día de un mes (el actual si no se dice), hasta hoy."""
    sales = Sales(db, access)
    today = datetime.now(sales.zone).date()
    first, after = month_bounds(month or today)
    totals = sales.by_day(sales.at(first), sales.at(after))
    last = min(after - timedelta(days=1), today)
    days = []
    day = first
    while day <= last:
        cents, orders = totals.get(day, (0, 0))
        days.append(DaySales(day=day, sales_cents=cents, orders=orders))
        day += timedelta(days=1)
    return DailySalesOut(days=days)
