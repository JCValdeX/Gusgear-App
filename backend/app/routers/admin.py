import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.db import Db
from app.deps import require_platform_admin
from app.mailer import send_invitation
from app.models import Business, Invitation, Membership, Role
from app.routers.businesses import to_member
from app.schemas import (
    AdminBusinessCreated,
    AdminBusinessIn,
    AdminBusinessOut,
    AdminBusinessUpdate,
    BusinessOut,
    InvitationCreated,
    InvitationOut,
    OwnerInvitationIn,
)
from app.services import create_invitation, make_slug

router = APIRouter(
    prefix="/api/admin/businesses",
    tags=["administración"],
    dependencies=[Depends(require_platform_admin, scope="function")],
)

WITH_TEAM = (
    selectinload(Business.memberships).joinedload(Membership.user),
    selectinload(Business.invitations),
)


def to_admin_business(business: Business) -> AdminBusinessOut:
    return AdminBusinessOut(
        **BusinessOut.model_validate(business).model_dump(),
        is_active=business.is_active,
        created_at=business.created_at,
        owners=[to_member(m) for m in business.memberships if m.role == Role.owner],
        pending_owner_invitations=[
            InvitationOut.model_validate(i) for i in business.invitations if i.role == Role.owner
        ],
    )


def find_business(db: Session, business_id: uuid.UUID) -> Business:
    business = db.scalar(select(Business).options(*WITH_TEAM).where(Business.id == business_id))
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Negocio no encontrado")
    return business


@router.get("")
def list_businesses(db: Db) -> list[AdminBusinessOut]:
    businesses = db.scalars(select(Business).options(*WITH_TEAM).order_by(Business.name))
    return [to_admin_business(b) for b in businesses]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_business(data: AdminBusinessIn, db: Db) -> AdminBusinessCreated:
    business = Business(name=data.name, slug=make_slug(db, data.name))
    db.add(business)
    try:
        db.flush()
    except IntegrityError as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Otro negocio con ese nombre se acaba de crear. Reintenta"
        ) from error
    invitation = create_invitation(db, business, data.owner_email, Role.owner)
    db.commit()
    return AdminBusinessCreated(
        business=to_admin_business(find_business(db, business.id)),
        invitation=send_invitation(invitation, business.name, None),
    )


@router.patch("/{business_id}")
def update_business(business_id: uuid.UUID, data: AdminBusinessUpdate, db: Db) -> AdminBusinessOut:
    business = find_business(db, business_id)
    business.is_active = data.is_active
    db.commit()
    return to_admin_business(business)


@router.post("/{business_id}/invitations", status_code=status.HTTP_201_CREATED)
def invite_owner(business_id: uuid.UUID, data: OwnerInvitationIn, db: Db) -> InvitationCreated:
    business = find_business(db, business_id)
    invitation = create_invitation(db, business, data.email, Role.owner)
    db.commit()
    return send_invitation(invitation, business.name, None)


@router.delete("/{business_id}/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_owner_invitation(business_id: uuid.UUID, invitation_id: uuid.UUID, db: Db) -> None:
    invitation = db.scalar(
        select(Invitation).where(
            Invitation.id == invitation_id, Invitation.business_id == business_id
        )
    )
    if invitation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitación no encontrada")
    db.delete(invitation)
    db.commit()


@router.delete("/{business_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_business(business_id: uuid.UUID, db: Db) -> None:
    """Borra el negocio y todo lo suyo: menú, fotos, pedidos, cortes, equipo e invitaciones.

    Las cuentas de las personas se quedan, porque pueden estar en otros negocios.
    """
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Negocio no encontrado")
    db.delete(business)
    db.commit()
