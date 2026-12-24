import pytest

from app import mailer
from app.models import Role


@pytest.fixture
def tacos(add_user, add_business):
    owner = add_user("ana@test.com")
    return add_business("Tacos <Ana>", {owner: Role.owner})


def test_owner_invitation_sends_an_email(tacos, login, outbox):
    response = login("ana@test.com").post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "lupe@test.com", "role": "manager", "name": "Lupe López"},
    )
    invitation = response.json()
    assert invitation["email_sent"] is True
    [email] = outbox
    assert email["to"] == "lupe@test.com"
    assert invitation["invite_url"] in email["text"]
    assert "Hola, Lupe:" in email["text"]
    assert "como encargado" in email["text"]
    # El nombre del negocio va escapado para que no rompa el HTML.
    assert "Tacos &lt;Ana&gt;" in email["html"]


def test_admin_invitation_sends_an_email(add_user, login, outbox):
    add_user("admin@test.com", admin=True)
    created = login("admin@test.com").post(
        "/api/admin/businesses", json={"name": "Café Eva", "owner_email": "eva@test.com"}
    )
    assert created.json()["invitation"]["email_sent"] is True
    assert outbox[0]["to"] == "eva@test.com"
    assert "como dueño" in outbox[0]["text"]


def test_without_email_settings_nothing_is_sent(tacos, login):
    """Así corren las pruebas: sin datos de correo, se comparte el enlace a mano."""
    invitation = login("ana@test.com").post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "lupe@test.com", "role": "cashier"},
    )
    assert invitation.status_code == 201
    assert invitation.json()["email_sent"] is False


def test_mail_server_error_does_not_break_the_invitation(tacos, login, monkeypatch):
    monkeypatch.setattr(mailer.settings, "smtp_user", "x@gmail.com")
    monkeypatch.setattr(mailer.settings, "smtp_password", "clave")

    def broken(*args, **kwargs):
        raise OSError("sin internet")

    monkeypatch.setattr(mailer.smtplib, "SMTP", broken)
    invitation = login("ana@test.com").post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "lupe@test.com", "role": "cashier"},
    )
    assert invitation.status_code == 201
    assert invitation.json()["email_sent"] is False
    assert invitation.json()["invite_url"]


def test_email_carries_the_logo_inside(monkeypatch):
    captured = {}

    class FakeSMTP:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def starttls(self):
            pass

        def login(self, *args):
            pass

        def send_message(self, message):
            captured["message"] = message

    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    monkeypatch.setattr(mailer.settings, "smtp_user", "x@gmail.com")
    monkeypatch.setattr(mailer.settings, "smtp_password", "clave")
    assert mailer.send_email("a@test.com", "Hola", "texto", f'<img src="cid:{mailer.LOGO_ID}">')
    parts = [part.get_content_type() for part in captured["message"].walk()]
    assert parts == [
        "multipart/alternative",
        "text/plain",
        "multipart/related",
        "text/html",
        "image/png",
    ]


def test_code_email_has_the_code_and_escapes_the_name(tacos, login, new_client, outbox):
    invitation = login("ana@test.com").post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "lupe@test.com", "role": "cashier"},
    )
    token = invitation.json()["invite_url"].split("#")[1]
    assert new_client().post("/api/invitations/send-code", json={"token": token}).status_code == 204
    email = outbox[-1]
    code = email["text"].split("\n\n")[1]
    assert email["to"] == "lupe@test.com"
    assert code in email["subject"] and code in email["html"]
    assert "Tacos &lt;Ana&gt;" in email["html"]
