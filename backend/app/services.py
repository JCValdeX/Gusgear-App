import re
import secrets
import unicodedata
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Business, Invitation, Membership, Role, User
from app.schemas import InvitationCreated, InvitationOut
from app.security import new_token


def make_slug(db: Session, name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    base = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-") or "negocio"
    taken = db.scalar(select(Business.id).where(Business.slug == base))
    return f"{base}-{secrets.token_hex(3)}" if taken else base


def lock_business(db: Session, business_id: uuid.UUID) -> None:
    """Pone en fila los cambios de equipo de un mismo negocio."""
    # key_share evita un bloqueo mutuo con quien está aceptando una invitación.
    db.execute(
        select(Business.id).where(Business.id == business_id).with_for_update(key_share=True)
    )


def create_invitation(
    db: Session,
    business: Business,
    email: str,
    role: Role,
    name: str = "",
    created_by: User | None = None,
) -> InvitationCreated:
    """Crea la invitación y reemplaza la anterior del mismo correo, si había.

    created_by: el dueño que invita; None si es el administrador de la plataforma.
    """
    lock_business(db, business.id)
    already_member = db.scalar(
        select(Membership.user_id)
        .join(User)
        .where(Membership.business_id == business.id, User.email == email)
    )
    if already_member:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esa persona ya está en el equipo")

    db.execute(
        delete(Invitation).where(Invitation.business_id == business.id, Invitation.email == email)
    )
    token, token_hash = new_token()
    invitation = Invitation(
        business_id=business.id,
        email=email,
        name=name,
        role=role,
        created_by_id=created_by.id if created_by else None,
        token_hash=token_hash,
        expires_at=datetime.now(UTC) + timedelta(days=settings.invitation_days),
    )
    db.add(invitation)
    db.flush()
    db.refresh(invitation)
    # El token va después de # para que nunca llegue a los registros del servidor.
    return InvitationCreated(
        **InvitationOut.model_validate(invitation).model_dump(),
        invite_url=f"{settings.public_url}/invitacion#{token}",
    )
