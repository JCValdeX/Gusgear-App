import uuid
from datetime import datetime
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

from app.models import Role


def _valid_timezone(value: str) -> str:
    if value not in available_timezones():
        raise ValueError("Zona horaria desconocida")
    return value


Email = Annotated[EmailStr, AfterValidator(str.lower)]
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
    role: Role
    has_account: bool


class AcceptInvitationIn(Input):
    token: Token
    password: Annotated[str, Field(max_length=128)]
    # Obligatorio solo cuando la persona todavía no tiene cuenta.
    name: Name | None = None


class InvitationIn(Input):
    email: Email
    role: Role


class OwnerInvitationIn(Input):
    email: Email


class InvitationOut(Output):
    id: uuid.UUID
    email: str
    role: Role
    expires_at: datetime


class InvitationCreated(InvitationOut):
    # Solo se muestra una vez; después no se puede recuperar.
    invite_url: str


# Negocios


class BusinessOut(Output):
    id: uuid.UUID
    name: str
    slug: str
    currency: Currency
    timezone: str


class BusinessDetail(BusinessOut):
    role: Role


class BusinessUpdate(Input):
    name: Name
    currency: Currency
    timezone: Timezone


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
