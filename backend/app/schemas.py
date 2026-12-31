import uuid
from datetime import date, datetime
from typing import Annotated, Literal
from zoneinfo import available_timezones

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
)

from app.models import OrderKind, OrderStatus, PaymentMethod, ReportKind, ReportStatus, Role


def _valid_timezone(value: str) -> str:
    if value not in available_timezones():
        raise ValueError("Zona horaria desconocida")
    return value


Email = Annotated[EmailStr, AfterValidator(str.lower)]
# Tope para precios, efectivo y el total de un pedido: un millón de pesos.
MAX_CENTS = 100_000_000
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Token = Annotated[str, Field(min_length=20, max_length=100)]
Timezone = Annotated[str, AfterValidator(_valid_timezone)]
# Los precios se guardarán en centavos, así que solo se aceptan monedas con dos decimales.
Currency = Literal["MXN", "USD"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# Sesión


class LoginIn(Input):
    email: Email
    password: Annotated[str, Field(max_length=128)]


class ForgotPasswordIn(Input):
    email: Email


class ResetPasswordIn(Input):
    email: Email
    code: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10)]
    password: Annotated[str, Field(max_length=128)]


class MyBusiness(BaseModel):
    id: uuid.UUID
    name: str
    role: Role
    is_active: bool


class MeOut(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    is_platform_admin: bool
    businesses: list[MyBusiness]


# Invitaciones


class InvitationTokenIn(Input):
    token: Token


class InvitationPreview(BaseModel):
    business_id: uuid.UUID
    business_name: str
    email: str
    name: str
    role: Role
    has_account: bool


class AcceptInvitationIn(Input):
    token: Token
    password: Annotated[str, Field(max_length=128)]
    # Obligatorios solo cuando la persona todavía no tiene cuenta.
    name: Name | None = None
    code: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10)] | None = None


class InvitationIn(Input):
    email: Email
    role: Role
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""


class OwnerInvitationIn(Input):
    email: Email


class InvitationOut(Output):
    id: uuid.UUID
    email: str
    name: str
    role: Role
    expires_at: datetime
    created_at: datetime


class InvitationCreated(InvitationOut):
    # Solo se muestra una vez; después no se puede recuperar.
    invite_url: str
    # Si el correo salió. Si no, quien invita comparte el enlace a mano.
    email_sent: bool = False


# Negocios


class BusinessOut(Output):
    id: uuid.UUID
    name: str
    slug: str
    currency: Currency
    timezone: str
    business_type: str
    phone: str
    address: str
    card_fee_enabled: bool
    card_fee_bp: int
    card_fee_to_customer: bool


class BusinessDetail(BusinessOut):
    role: Role


class BusinessUpdate(Input):
    name: Name
    currency: Currency
    timezone: Timezone
    business_type: Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)] = ""
    phone: Annotated[str, StringConstraints(strip_whitespace=True, max_length=30)] = ""
    address: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    card_fee_enabled: bool = False
    # Hasta 10 %: más que eso casi seguro es un error al teclear.
    card_fee_bp: Annotated[int, Field(ge=0, le=1000)] = 0
    card_fee_to_customer: bool = False


class MemberOut(BaseModel):
    user_id: uuid.UUID
    name: str
    email: str
    role: Role


class MemberUpdate(Input):
    role: Role


# Administración de la plataforma


class AdminBusinessIn(Input):
    name: Name
    owner_email: Email


class AdminBusinessUpdate(Input):
    is_active: bool


class AdminBusinessOut(BusinessOut):
    is_active: bool
    created_at: datetime
    owners: list[MemberOut]
    pending_owner_invitations: list[InvitationOut]


class AdminBusinessCreated(BaseModel):
    business: AdminBusinessOut
    invitation: InvitationCreated


# Menú
CategoryName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class CategoryIn(Input):
    name: CategoryName


class CategoryOut(Output):
    id: uuid.UUID
    name: str


class CategoryOrderIn(Input):
    # Todas las categorías del negocio, en el orden nuevo.
    ids: list[uuid.UUID]


class ProductIn(Input):
    name: Name
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    # Hasta $1,000,000.00.
    price_cents: Annotated[int, Field(ge=0, le=MAX_CENTS)]
    category_id: uuid.UUID | None = None
    is_available: bool = True


class ProductOut(Output):
    id: uuid.UUID
    name: str
    description: str
    price_cents: int
    category_id: uuid.UUID | None
    is_available: bool
    photo_id: uuid.UUID | None


# Subir menú con foto o PDF
class DetectedProduct(BaseModel):
    name: str
    category: str
    # None cuando el precio no se leyó bien.
    price_cents: int | None
    description: str


class ImportProduct(Input):
    name: Name
    category: CategoryName | None = None
    price_cents: Annotated[int, Field(ge=0, le=MAX_CENTS)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class MenuImportIn(Input):
    products: Annotated[list[ImportProduct], Field(min_length=1, max_length=300)]


class MenuImportOut(BaseModel):
    created: int


# Caja
Cents = Annotated[int, Field(ge=0, le=MAX_CENTS)]


class CashSessionOut(BaseModel):
    id: uuid.UUID
    opened_at: datetime
    opened_by: str
    opening_cash_cents: int


class RegisterOut(BaseModel):
    session: CashSessionOut | None
    # Lo cobrado en esta caja.
    sales_cents: int
    # El fondo con que se abrió la última vez.
    suggested_opening_cents: int | None
    # Hora del servidor, para que los cronómetros no dependan del reloj del celular.
    now: datetime


class OpenRegisterIn(Input):
    opening_cash_cents: Cents


class OrderItemIn(Input):
    product_id: uuid.UUID
    quantity: Annotated[int, Field(ge=1, le=999)]
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)] = ""


class OrderIn(Input):
    label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)] = ""
    kind: OrderKind
    items: Annotated[list[OrderItemIn], Field(min_length=1, max_length=100)]


class OrderItemOut(Output):
    product_id: uuid.UUID | None
    name: str
    unit_price_cents: int
    quantity: int
    note: str


class OrderOut(Output):
    id: uuid.UUID
    number: int
    label: str
    kind: OrderKind
    status: OrderStatus
    total_cents: int
    created_at: datetime
    ready_at: datetime | None
    closed_at: datetime | None
    payment_method: PaymentMethod | None
    paid_at: datetime | None
    cash_received_cents: int | None
    card_surcharge_cents: int
    card_fee_cents: int
    items: list[OrderItemOut]


class TicketLinkOut(BaseModel):
    url: str


class TicketItemOut(Output):
    name: str
    unit_price_cents: int
    quantity: int
    note: str


class TicketOut(BaseModel):
    """Lo que ve el cliente en su ticket digital: sin datos internos."""

    business_name: str
    business_address: str
    business_phone: str
    currency: str
    timezone: str
    number: int
    label: str
    kind: OrderKind
    total_cents: int
    payment_method: PaymentMethod
    paid_at: datetime
    cash_received_cents: int | None
    card_surcharge_cents: int
    items: list[TicketItemOut]
    # Después de esta fecha el enlace deja de funcionar.
    expires_at: datetime


class PayIn(Input):
    method: PaymentMethod
    # Solo en efectivo: con cuánto pagó.
    cash_received_cents: Cents | None = None
    # Cobrar y además marcar como listo, para cerrar el pedido de una vez.
    close: bool = False


# Corte de caja
class CashSummary(BaseModel):
    opening_cash_cents: int
    cash_sales_cents: int
    card_sales_cents: int
    transfer_sales_cents: int
    total_sales_cents: int
    # Lo que se quedó la terminal por los pagos con tarjeta.
    card_fees_cents: int
    # Fondo inicial + ventas en efectivo.
    expected_cash_cents: int
    # Pedidos cobrados.
    orders_count: int


class OpenCashSummary(CashSummary):
    opened_at: datetime
    opened_by: str
    # Pedidos sin cobrar: no se puede cerrar la caja mientras haya.
    unpaid_orders: int


class CloseRegisterIn(Input):
    counted_cash_cents: Cents
    notes: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""


class CashCutOut(CashSummary):
    id: uuid.UUID
    opened_at: datetime
    closed_at: datetime
    opened_by: str
    closed_by: str
    counted_cash_cents: int
    # Contado menos esperado: negativo si faltó, positivo si sobró.
    difference_cents: int
    notes: str


class CashCutsOut(BaseModel):
    cuts: list[CashCutOut]
    total_sales_cents: int
    difference_cents: int


class CashCutDetail(BaseModel):
    cut: CashCutOut
    orders: list[OrderOut]


# Resumen del dueño
class TopProduct(BaseModel):
    name: str
    quantity: int


class PaymentTotal(BaseModel):
    method: PaymentMethod
    sales_cents: int


class HourSales(BaseModel):
    hour: int
    sales_cents: int


class DaySales(BaseModel):
    day: date
    sales_cents: int
    orders: int


class DashboardOut(BaseModel):
    today: date
    today_sales_cents: int
    # Lo vendido el mismo día de la semana pasada, hasta la misma hora.
    last_week_sales_cents: int
    today_orders: int
    # Segundos de "creado" a "listo", en promedio.
    today_prep_seconds: float | None
    yesterday_prep_seconds: float | None
    month_sales_cents: int
    month_days: int
    products_count: int
    unavailable_products: int
    # Lo de abajo es del mes actual.
    top_products: list[TopProduct]
    payments: list[PaymentTotal]
    month_card_fees_cents: int
    hours: list[HourSales]
    recent_cuts: list[CashCutOut]


class DailySalesOut(BaseModel):
    days: list[DaySales]


# Reportes
ReportArea = Literal["caja", "menu", "resumen", "equipo", "otro"]


class ReportIn(Input):
    kind: ReportKind
    area: ReportArea
    message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=2000)]


class ReportOut(Output):
    id: uuid.UUID
    kind: ReportKind
    area: str
    message: str
    status: ReportStatus
    reply: str
    created_at: datetime
    resolved_at: datetime | None


class AdminReportOut(ReportOut):
    business_id: uuid.UUID
    business_name: str
    author_name: str | None
    author_email: str | None


class AdminReportUpdate(Input):
    status: ReportStatus
    reply: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""
