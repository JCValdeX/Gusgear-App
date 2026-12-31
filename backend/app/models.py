import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    LargeBinary,
    MetaData,
    String,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {datetime: DateTime(timezone=True)}


class Role(enum.StrEnum):
    owner = "owner"
    # Encargado: usa la caja, edita el menú y ve el resumen. No toca ajustes ni equipo.
    manager = "manager"
    cashier = "cashier"


role_type = Enum(
    Role,
    name="role",
    native_enum=False,
    create_constraint=True,
    length=20,
    values_callable=lambda roles: [role.value for role in roles],
)


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    # Siempre en minúsculas; ver schemas.Email.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    is_platform_admin: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    memberships: Mapped[list["Membership"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class UserSession(Base):
    __tablename__ = "sessions"

    # Solo se guarda el hash: quien lea la base de datos no puede usar las sesiones.
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    expires_at: Mapped[datetime]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    user: Mapped[User] = relationship()


class PasswordReset(Base):
    """Código por correo para poner una contraseña nueva. Uno por persona; se borra al usarlo.

    Los contadores valen por una hora desde el primer código (window_started_at): pasada la
    hora, vuelven a cero."""

    __tablename__ = "password_resets"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # Solo se guarda su hash, como las sesiones.
    code_hash: Mapped[str] = mapped_column(String(64))
    code_expires_at: Mapped[datetime]
    window_started_at: Mapped[datetime]
    codes_sent: Mapped[int] = mapped_column(server_default="0")
    code_failures: Mapped[int] = mapped_column(server_default="0")


class Business(Base):
    __tablename__ = "businesses"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    # Dirección del menú público. No cambia al renombrar, para no romper los QR impresos.
    slug: Mapped[str] = mapped_column(String(120), unique=True)
    currency: Mapped[str] = mapped_column(String(3), default="MXN")
    timezone: Mapped[str] = mapped_column(String(64), default="America/Monterrey")
    business_type: Mapped[str] = mapped_column(String(40), server_default="")
    phone: Mapped[str] = mapped_column(String(30), server_default="")
    address: Mapped[str] = mapped_column(String(200), server_default="")
    # Comisión de la terminal por pago con tarjeta. Apagada no se aplica, pero se guarda el %.
    card_fee_enabled: Mapped[bool] = mapped_column(server_default=false())
    # En centésimas de por ciento (350 = 3.5 %).
    card_fee_bp: Mapped[int] = mapped_column(server_default="0")
    # Si es True, la comisión se suma a lo que paga el cliente; si no, la absorbe el negocio.
    card_fee_to_customer: Mapped[bool] = mapped_column(server_default=false())
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    memberships: Mapped[list["Membership"]] = relationship(
        back_populates="business", cascade="all, delete-orphan"
    )
    invitations: Mapped[list["Invitation"]] = relationship(
        back_populates="business", cascade="all, delete-orphan"
    )


class Membership(Base):
    __tablename__ = "memberships"

    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[Role] = mapped_column(role_type)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    user: Mapped[User] = relationship(back_populates="memberships")
    business: Mapped[Business] = relationship(back_populates="memberships")


class Invitation(Base):
    """Invitación pendiente. Se borra al aceptarla, cancelarla o reemplazarla."""

    __tablename__ = "invitations"
    __table_args__ = (UniqueConstraint("business_id", "email"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(254))
    role: Mapped[Role] = mapped_column(role_type)
    # Nombre sugerido por quien invita; la persona lo puede cambiar al aceptar.
    name: Mapped[str] = mapped_column(String(100), server_default="")
    # Quién la mandó; vacío si fue el administrador de la plataforma. Si esa persona deja
    # de ser dueña, sus invitaciones pendientes se borran.
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Código que llega al correo para crear la cuenta: prueba que el correo es de la persona,
    # no de quien tiene el enlace. Solo se guarda su hash.
    code_hash: Mapped[str | None] = mapped_column(String(64))
    code_expires_at: Mapped[datetime | None]
    codes_sent: Mapped[int] = mapped_column(server_default="0")
    code_failures: Mapped[int] = mapped_column(server_default="0")

    business: Mapped[Business] = relationship(back_populates="invitations")


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("business_id", "name"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(60))
    # Orden en que el dueño quiere ver sus categorías, de menor a mayor.
    position: Mapped[int] = mapped_column(default=0)


class ProductPhoto(Base):
    """Foto aparte del producto, para no cargarla cada vez que se lista el menú."""

    __tablename__ = "product_photos"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    content_type: Mapped[str] = mapped_column(String(20))
    content: Mapped[bytes] = mapped_column(LargeBinary)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (CheckConstraint("price_cents >= 0", name="price_not_negative"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    # Al borrar la categoría, el producto queda "Sin categoría".
    category_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(300), default="")
    # En centavos, para que las sumas de dinero sean exactas.
    price_cents: Mapped[int]
    is_available: Mapped[bool] = mapped_column(default=True)
    photo_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("product_photos.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


# Caja


class CashSession(Base):
    """Un turno de caja: de que se abre a que se cierra."""

    __tablename__ = "cash_sessions"
    __table_args__ = (
        # Solo una caja abierta por negocio.
        Index(
            "uq_cash_sessions_one_open",
            "business_id",
            unique=True,
            postgresql_where=text("closed_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    opened_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    opened_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Efectivo con el que empieza, para dar cambio.
    opening_cash_cents: Mapped[int]
    closed_at: Mapped[datetime | None]
    closed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    # Efectivo que se contó al cerrar.
    counted_cash_cents: Mapped[int | None]
    notes: Mapped[str] = mapped_column(String(300), default="", server_default="")

    opened_by: Mapped[User | None] = relationship(foreign_keys=[opened_by_id])
    closed_by: Mapped[User | None] = relationship(foreign_keys=[closed_by_id])


class PaymentMethod(enum.StrEnum):
    cash = "cash"
    card = "card"
    transfer = "transfer"


class OrderKind(enum.StrEnum):
    here = "here"
    to_go = "to_go"


class OrderStatus(enum.StrEnum):
    open = "open"
    # Listo y pagado.
    closed = "closed"
    cancelled = "cancelled"


def _str_enum(cls: type[enum.StrEnum], name: str) -> Enum:
    return Enum(
        cls,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=20,
        values_callable=lambda items: [item.value for item in items],
    )


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("cash_sessions.id", ondelete="CASCADE"), index=True
    )
    # #1, #2, #3… seguido en cada negocio.
    number: Mapped[int]
    # "Mesa 4" o el nombre de quien pide.
    label: Mapped[str] = mapped_column(String(60), default="")
    kind: Mapped[OrderKind] = mapped_column(_str_enum(OrderKind, "order_kind"))
    status: Mapped[OrderStatus] = mapped_column(
        _str_enum(OrderStatus, "order_status"), default=OrderStatus.open
    )
    total_cents: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Ya se preparó o entregó: aquí se detiene el cronómetro, aunque falte cobrar.
    ready_at: Mapped[datetime | None]
    closed_at: Mapped[datetime | None]
    payment_method: Mapped[PaymentMethod | None] = mapped_column(
        _str_enum(PaymentMethod, "payment_method")
    )
    paid_at: Mapped[datetime | None]
    # Con cuánto pagó en efectivo, para saber el cambio.
    cash_received_cents: Mapped[int | None]
    # Tarjeta: lo que se sumó al cliente por la comisión (ya va dentro de total_cents)
    # y lo que se queda la terminal. Se fijan al cobrar con el ajuste del negocio de ese momento.
    card_surcharge_cents: Mapped[int] = mapped_column(default=0, server_default="0")
    card_fee_cents: Mapped[int] = mapped_column(default=0, server_default="0")
    # Clave secreta del ticket digital (/t/<clave>). Se crea la primera vez que se pide; se
    # guarda tal cual para poder volver a mostrar el mismo QR. Solo deja ver ese ticket.
    ticket_token: Mapped[str | None] = mapped_column(String(32), unique=True)

    items: Mapped[list["OrderItem"]] = relationship(
        cascade="all, delete-orphan", order_by="OrderItem.position"
    )


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (CheckConstraint("quantity > 0", name="quantity_positive"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    order_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL")
    )
    # Copia del nombre y precio: si luego cambia el menú, el pedido no cambia.
    name: Mapped[str] = mapped_column(String(100))
    unit_price_cents: Mapped[int]
    quantity: Mapped[int]
    note: Mapped[str] = mapped_column(String(100), default="")
    position: Mapped[int] = mapped_column(default=0)


class ReportKind(enum.StrEnum):
    problem = "problem"
    idea = "idea"
    question = "question"


class ReportStatus(enum.StrEnum):
    open = "open"
    resolved = "resolved"


class Report(Base):
    """Un problema, idea o duda que el dueño le manda a quien administra Gusgear."""

    __tablename__ = "reports"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    business_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("businesses.id", ondelete="CASCADE"), index=True
    )
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    kind: Mapped[ReportKind] = mapped_column(_str_enum(ReportKind, "report_kind"))
    # Dónde pasó: caja, menú, resumen, equipo, otro.
    area: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(String(2000))
    status: Mapped[ReportStatus] = mapped_column(
        _str_enum(ReportStatus, "report_status"), default=ReportStatus.open, index=True
    )
    # Respuesta del admin; el dueño la ve en Ajustes.
    reply: Mapped[str] = mapped_column(String(1000), server_default="")
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    resolved_at: Mapped[datetime | None]

    business: Mapped[Business] = relationship()
    author: Mapped[User | None] = relationship()
