import uuid

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, joinedload

from app.db import Db
from app.deps import OwnerAccess, StaffAccess, within_daily_limit
from app.mailer import send_invitation
from app.models import Invitation, Membership, Role
from app.schemas import (
    BusinessDetail,
    BusinessOut,
    BusinessUpdate,
    InvitationCreated,
    InvitationIn,
    InvitationOut,
    MemberOut,
    MemberUpdate,
)
from app.security import invitation_limiter
from app.services import create_invitation, lock_business

router = APIRouter(prefix="/api/businesses/{business_id}", tags=["negocio"])


def to_member(membership: Membership) -> MemberOut:
    return MemberOut(
        user_id=membership.user_id,
        name=membership.user.name,
        email=membership.user.email,
        role=membership.role,
    )


@router.get("")
def get_business(access: StaffAccess) -> BusinessDetail:
    business = BusinessOut.model_validate(access.business)
    return BusinessDetail(**business.model_dump(), role=access.role)


@router.put("")
def update_business(data: BusinessUpdate, access: OwnerAccess, db: Db) -> BusinessDetail:
    for field, value in data.model_dump().items():
        setattr(access.business, field, value)
    db.commit()
    return get_business(access)


@router.get("/members")
def list_members(access: OwnerAccess, db: Db) -> list[MemberOut]:
    memberships = db.scalars(
        select(Membership)
        .options(joinedload(Membership.user))
        .where(Membership.business_id == access.business.id)
        .order_by(Membership.created_at)
    )
    return [to_member(m) for m in memberships]


def find_member(db: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> Membership:
    membership = db.scalar(
        select(Membership)
        .options(joinedload(Membership.user))
        .where(Membership.business_id == business_id, Membership.user_id == user_id)
        # Vuelve a leer el rol después de obtener el candado del negocio.
        .execution_options(populate_existing=True)
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Esa persona no está en el equipo")
    return membership


def ensure_another_owner(db: Session, membership: Membership) -> None:
    owners = db.scalar(
        select(func.count())
        .select_from(Membership)
        .where(Membership.business_id == membership.business_id, Membership.role == Role.owner)
    )
    if membership.role == Role.owner and owners == 1:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "El negocio necesita al menos un dueño. Agrega otro primero"
        )


def drop_their_invitations(db: Session, membership: Membership) -> None:
    """Quien deja de ser dueño ya no puede meter gente con invitaciones que mandó antes."""
    db.execute(
        delete(Invitation).where(
            Invitation.business_id == membership.business_id,
            Invitation.created_by_id == membership.user_id,
        )
    )


@router.put("/members/{user_id}")
def update_member(user_id: uuid.UUID, data: MemberUpdate, access: OwnerAccess, db: Db) -> MemberOut:
    lock_business(db, access.business.id)
    membership = find_member(db, access.business.id, user_id)
    if data.role != Role.owner:
        ensure_another_owner(db, membership)
        drop_their_invitations(db, membership)
    membership.role = data.role
    db.commit()
    return to_member(membership)


@router.delete("/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(user_id: uuid.UUID, access: OwnerAccess, db: Db) -> None:
    lock_business(db, access.business.id)
    membership = find_member(db, access.business.id, user_id)
    ensure_another_owner(db, membership)
    drop_their_invitations(db, membership)
    db.delete(membership)
    db.commit()


@router.get("/invitations")
def list_invitations(access: OwnerAccess, db: Db) -> list[InvitationOut]:
    """Incluye las vencidas, para que el dueño pueda renovarlas o borrarlas."""
    return db.scalars(
        select(Invitation)
        .where(Invitation.business_id == access.business.id)
        .order_by(Invitation.created_at)
    ).all()


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def invite_member(data: InvitationIn, access: OwnerAccess, db: Db) -> InvitationCreated:
    within_daily_limit(
        invitation_limiter, access, "Ya mandaste muchas invitaciones hoy. Vuelve a intentar mañana"
    )
    invitation = create_invitation(
        db, access.business, data.email, data.role, data.name, created_by=access.user
    )
    db.commit()
    return send_invitation(invitation, access.business.name, access.user.name)


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_invitation(invitation_id: uuid.UUID, access: OwnerAccess, db: Db) -> None:
    invitation = db.scalar(
        select(Invitation).where(
            Invitation.id == invitation_id, Invitation.business_id == access.business.id
        )
    )
    if invitation is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Invitación no encontrada")
    db.delete(invitation)
    db.commit()
