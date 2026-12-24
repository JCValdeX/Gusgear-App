from sqlalchemy import select

from app import cli
from app.models import User, UserSession
from app.security import verify_password


def test_create_admin_takes_back_an_existing_account(add_user, login, db, monkeypatch):
    # Alguien creó la cuenta antes (por ejemplo, aceptando una invitación ajena) y tiene sesión.
    add_user("futura@test.com")
    login("futura@test.com")
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt: "clave-nueva-del-admin")

    cli.create_admin("futura@test.com", "Futura")

    db.expire_all()
    user = db.scalar(select(User).where(User.email == "futura@test.com"))
    assert user.is_platform_admin
    assert verify_password("clave-nueva-del-admin", user.password_hash)
    assert db.scalar(select(UserSession).where(UserSession.user_id == user.id)) is None
