import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.db import Db
from app.models import Business, Membership, Role, User, UserSession
from app.security import AttemptLimiter, hash_token

SESSION_COOKIE = "gusgear_session"


def get_current_user(
    db: Db, session_token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None
) -> User:
    if session_token:
        session = db.scalar(
            select(UserSession)
            .options(joinedload(UserSession.user))
            .where(
                UserSession.token_hash == hash_token(session_token),
                UserSession.expires_at > datetime.now(UTC),
            )
        )
        if session:
            return session.user
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Inicia sesión para continuar")


CurrentUser = Annotated[User, Depends(get_current_user, scope="function")]


def within_daily_limit(limiter: AttemptLimiter, access: "BusinessAccess", message: str) -> None:
    """Cuenta una vez más lo que hizo el negocio hoy; si ya llegó al límite, lo frena."""
    if not limiter.hit(str(access.business.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, message)


def require_platform_admin(user: CurrentUser) -> User:
    if not user.is_platform_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Solo para administradores")
    return user


@dataclass(frozen=True)
class BusinessAccess:
    business: Business
    user: User
    role: Role


def require_role(*allowed: Role) -> Callable[..., BusinessAccess]:
    """Única puerta de entrada a los datos de un negocio.

    Toda ruta bajo /api/businesses/{business_id} debe usarla y consultar solo
    con el negocio que devuelve.
    """

    def dependency(business_id: uuid.UUID, user: CurrentUser, db: Db) -> BusinessAccess:
        membership = db.scalar(
            select(Membership)
            .options(joinedload(Membership.business))
            .where(Membership.business_id == business_id, Membership.user_id == user.id)
        )
        # 404 y no 403: quien no pertenece al negocio no debe saber si existe.
        if membership is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Negocio no encontrado")
        if not membership.business.is_active:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Este negocio está suspendido")
        if membership.role not in allowed:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Tu rol no permite hacer esto")
        return BusinessAccess(membership.business, user, membership.role)

    return dependency


OwnerAccess = Annotated[BusinessAccess, Depends(require_role(Role.owner), scope="function")]
# Dueño y encargado: menú, resumen y cortes.
ManagerAccess = Annotated[
    BusinessAccess, Depends(require_role(Role.owner, Role.manager), scope="function")
]
# Todo el equipo: la caja.
StaffAccess = Annotated[
    BusinessAccess,
    Depends(require_role(Role.owner, Role.manager, Role.cashier), scope="function"),
]
