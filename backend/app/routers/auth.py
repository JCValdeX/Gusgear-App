import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db import Db
from app.deps import SESSION_COOKIE, CurrentUser
from app.mailer import send_invitation_code
from app.models import Invitation, Membership, User, UserSession
from app.schemas import (
    AcceptInvitationIn,
    InvitationPreview,
    InvitationTokenIn,
    LoginIn,
    MeOut,
    MyBusiness,
)
from app.security import (
    account_limiter,
    hash_password,
    hash_token,
    login_limiter,
    new_token,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["sesión"])

MIN_PASSWORD_LENGTH = 10

# Código por correo para crear una cuenta desde una invitación. Con estos límites, adivinarlo
# tiene menos de 1 en 10,000 de probabilidad: 10 intentos entre un millón de códigos.
CODE_MINUTES = 15
CODE_RESEND_SECONDS = 60
MAX_CODES_SENT = 5
MAX_CODE_FAILURES = 10


def client_ip(request: Request) -> str:
    """Dirección de quien se conecta. Detrás de Fly o Cloudflare, todas las conexiones llegan
    desde el intermediario; la real viene en un encabezado que él mismo pone."""
    if settings.client_ip_header:
        return request.headers.get(settings.client_ip_header, "")
    return request.client.host if request.client else ""


def check_password(request: Request, email: str, password: str, user: User | None) -> None:
    key = f"{client_ip(request)}|{email}"
    # Cada intento cuenta antes de revisar la contraseña; si acierta, su cuenta vuelve a cero.
    if not (login_limiter.hit(key) and account_limiter.hit(email)):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiados intentos. Espera 15 minutos y vuelve a probar",
        )
    if not verify_password(password, user.password_hash if user else None):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Correo o contraseña incorrectos")
    login_limiter.reset(key)
    account_limiter.reset(email)


def start_session(db: Session, response: Response, user: User) -> None:
    now = datetime.now(UTC)
    db.execute(
        delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at <= now)
    )
    token, token_hash = new_token()
    lifetime = timedelta(days=settings.session_days)
    db.add(UserSession(token_hash=token_hash, user_id=user.id, expires_at=now + lifetime))
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(lifetime.total_seconds()),
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def describe_user(db: Session, user: User) -> MeOut:
    memberships = db.scalars(
        select(Membership)
        .options(joinedload(Membership.business))
        .where(Membership.user_id == user.id)
    ).all()
    businesses = [
        MyBusiness(
            id=m.business.id, name=m.business.name, role=m.role, is_active=m.business.is_active
        )
        for m in memberships
    ]
    return MeOut(
        id=user.id,
        email=user.email,
        name=user.name,
        is_platform_admin=user.is_platform_admin,
        businesses=sorted(businesses, key=lambda b: b.name.lower()),
    )


@router.post("/auth/login")
def login(data: LoginIn, request: Request, response: Response, db: Db) -> MeOut:
    user = db.scalar(select(User).where(User.email == data.email))
    check_password(request, data.email, data.password, user)
    start_session(db, response, user)
    db.commit()
    return describe_user(db, user)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    db: Db,
    session_token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> None:
    if session_token:
        db.execute(delete(UserSession).where(UserSession.token_hash == hash_token(session_token)))
        db.commit()
    response.delete_cookie(
        SESSION_COOKIE, httponly=True, secure=settings.cookie_secure, samesite="lax"
    )


@router.get("/auth/me")
def me(user: CurrentUser, db: Db) -> MeOut:
    return describe_user(db, user)


def find_invitation(db: Session, token: str, *, lock: bool = False) -> Invitation:
    query = select(Invitation).where(
        Invitation.token_hash == hash_token(token), Invitation.expires_at > datetime.now(UTC)
    )
    invitation = db.scalar(query.with_for_update() if lock else query)
    if invitation is None or not invitation.business.is_active:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Esta invitación ya se usó, venció o fue cancelada. Pide una nueva",
        )
    return invitation


@router.post("/invitations/preview")
def preview_invitation(data: InvitationTokenIn, db: Db) -> InvitationPreview:
    invitation = find_invitation(db, data.token)
    has_account = db.scalar(select(User.id).where(User.email == invitation.email)) is not None
    return InvitationPreview(
        business_id=invitation.business_id,
        business_name=invitation.business.name,
        email=invitation.email,
        name=invitation.name,
        role=invitation.role,
        has_account=has_account,
    )


def code_hash(invitation: Invitation, code: str) -> str:
    return hash_token(f"{invitation.id}:{code}")


@router.post("/invitations/send-code", status_code=status.HTTP_204_NO_CONTENT)
def send_code(data: InvitationTokenIn, db: Db) -> None:
    """Manda al correo invitado el código para crear la cuenta."""
    invitation = find_invitation(db, data.token, lock=True)
    if db.scalar(select(User.id).where(User.email == invitation.email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya tienes cuenta: entra con tu contraseña")
    if invitation.codes_sent >= MAX_CODES_SENT or invitation.code_failures >= MAX_CODE_FAILURES:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Ya no se pueden mandar más códigos. Pide una invitación nueva",
        )
    now = datetime.now(UTC)
    last_sent = invitation.code_expires_at and invitation.code_expires_at - timedelta(
        minutes=CODE_MINUTES
    )
    if last_sent and now - last_sent < timedelta(seconds=CODE_RESEND_SECONDS):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Espera un minuto antes de pedir otro código"
        )
    code = f"{secrets.randbelow(1_000_000):06d}"
    if not send_invitation_code(invitation.email, invitation.business.name, code, CODE_MINUTES):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "No pudimos mandar el correo. Intenta de nuevo en un rato",
        )
    invitation.code_hash = code_hash(invitation, code)
    invitation.code_expires_at = now + timedelta(minutes=CODE_MINUTES)
    invitation.codes_sent += 1
    db.commit()


def check_code(db: Session, invitation: Invitation, code: str | None) -> None:
    """Confirma que quien crea la cuenta recibió el código en ese correo."""
    if invitation.code_failures >= MAX_CODE_FAILURES:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Demasiados códigos equivocados. Pide una invitación nueva",
        )
    if not invitation.code_hash or not code:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Pide el código que llega a tu correo"
        )
    if invitation.code_expires_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El código venció. Pide otro")
    if not hmac.compare_digest(code_hash(invitation, code), invitation.code_hash):
        invitation.code_failures += 1
        db.commit()
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "El código no es correcto")


@router.post("/invitations/accept")
def accept_invitation(
    data: AcceptInvitationIn, request: Request, response: Response, db: Db
) -> MeOut:
    """Une a la persona al negocio. Si tenía cuenta, pide su contraseña; si no, la crea con el
    código que le llegó al correo."""
    invitation = find_invitation(db, data.token, lock=True)
    user = db.scalar(select(User).where(User.email == invitation.email))
    if user:
        check_password(request, user.email, data.password, user)
    else:
        if data.name is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Escribe tu nombre")
        if len(data.password) < MIN_PASSWORD_LENGTH:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"La contraseña necesita al menos {MIN_PASSWORD_LENGTH} caracteres",
            )
        check_code(db, invitation, data.code)
        user = User(
            email=invitation.email, name=data.name, password_hash=hash_password(data.password)
        )
        db.add(user)

    try:
        db.flush()
        db.add(
            Membership(business_id=invitation.business_id, user_id=user.id, role=invitation.role)
        )
        db.delete(invitation)
        start_session(db, response, user)
        db.commit()
    except IntegrityError as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Esa cuenta se acaba de crear. Vuelve a abrir la invitación"
        ) from error
    return describe_user(db, user)
