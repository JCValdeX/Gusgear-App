import re
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app.models import PasswordReset, UserSession
from tests.conftest import PASSWORD

NEW = "otra-clave-nueva"


def ask_code(client, email: str):
    return client.post("/api/auth/forgot-password", json={"email": email})


def last_code(outbox) -> str:
    return re.search(r"\b(\d{6})\b", outbox[-1]["subject"]).group(1)


def reset(client, email: str, code: str, password: str = NEW):
    return client.post(
        "/api/auth/reset-password", json={"email": email, "code": code, "password": password}
    )


def can_login(new_client, email: str, password: str) -> bool:
    response = new_client().post("/api/auth/login", json={"email": email, "password": password})
    return response.status_code == 200


def test_forgotten_password_is_replaced_with_the_emailed_code(
    add_user, client, new_client, login, outbox, db
):
    add_user("ana@example.com")
    other_device = login("ana@example.com")

    assert ask_code(client, "Ana@Example.com").status_code == 204
    assert outbox[-1]["to"] == "ana@example.com"
    response = reset(client, "ana@example.com", last_code(outbox))

    assert response.status_code == 200
    assert response.json()["email"] == "ana@example.com"
    assert client.get("/api/auth/me").status_code == 200  # ya entró
    assert other_device.get("/api/auth/me").status_code == 401  # las demás sesiones, fuera
    assert can_login(new_client, "ana@example.com", NEW)
    assert not can_login(new_client, "ana@example.com", PASSWORD)
    assert outbox[-1]["subject"] == "Tu contraseña de Gusgear cambió"
    assert db.scalar(select(PasswordReset)) is None


def test_unknown_email_gets_the_same_answer_and_no_email(client, outbox):
    assert ask_code(client, "nadie@example.com").status_code == 204
    assert outbox == []
    response = reset(client, "nadie@example.com", "123456")
    assert response.status_code == 422
    assert response.json()["detail"] == "El código no es correcto o ya venció. Pide otro"


def test_code_works_once(add_user, client, new_client, outbox):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    code = last_code(outbox)
    assert reset(client, "ana@example.com", code).status_code == 200
    assert reset(new_client(), "ana@example.com", code, "tercera-clave").status_code == 422
    assert can_login(new_client, "ana@example.com", NEW)


def test_code_of_one_person_does_not_open_another(add_user, client, outbox):
    add_user("ana@example.com")
    add_user("beto@example.com")
    ask_code(client, "beto@example.com")
    ask_code(client, "ana@example.com")
    ana_code = last_code(outbox)
    assert reset(client, "beto@example.com", ana_code).status_code == 422


def test_expired_code_is_refused(add_user, client, outbox, db):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    db.execute(update(PasswordReset).values(code_expires_at=datetime.now(UTC)))
    db.commit()
    assert reset(client, "ana@example.com", last_code(outbox)).status_code == 422


def test_short_password_keeps_the_code(add_user, client, outbox):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    code = last_code(outbox)
    response = reset(client, "ana@example.com", code, "corta")
    assert response.status_code == 422
    assert "10 caracteres" in response.json()["detail"]
    assert reset(client, "ana@example.com", code).status_code == 200


def test_ten_wrong_codes_lock_it_for_an_hour(add_user, client, outbox, db):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    code = last_code(outbox)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(10):
        assert reset(client, "ana@example.com", wrong).status_code == 422
    assert reset(client, "ana@example.com", code).status_code == 429

    # Pasada la hora, puede pedir un código nuevo.
    an_hour_ago = datetime.now(UTC) - timedelta(hours=1)
    db.execute(update(PasswordReset).values(window_started_at=an_hour_ago))
    db.commit()
    ask_code(client, "ana@example.com")
    assert reset(client, "ana@example.com", last_code(outbox)).status_code == 200


def test_codes_are_sent_at_most_once_a_minute_and_five_an_hour(add_user, client, outbox, db):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    assert ask_code(client, "ana@example.com").status_code == 204  # misma respuesta…
    assert len(outbox) == 1  # …pero sin otro correo

    def a_minute_later():
        db.execute(
            update(PasswordReset).values(
                code_expires_at=PasswordReset.code_expires_at - timedelta(minutes=1)
            )
        )
        db.commit()

    for _ in range(4):
        a_minute_later()
        ask_code(client, "ana@example.com")
    assert len(outbox) == 5
    a_minute_later()
    ask_code(client, "ana@example.com")
    assert len(outbox) == 5


def test_only_the_newest_code_works(add_user, client, outbox, db):
    add_user("ana@example.com")
    ask_code(client, "ana@example.com")
    first = last_code(outbox)
    db.execute(
        update(PasswordReset).values(
            code_expires_at=PasswordReset.code_expires_at - timedelta(minutes=1)
        )
    )
    db.commit()
    ask_code(client, "ana@example.com")
    newest = last_code(outbox)
    if first != newest:
        assert reset(client, "ana@example.com", first).status_code == 422
    assert reset(client, "ana@example.com", newest).status_code == 200


def test_one_computer_cannot_flood_mailboxes(add_user, client, outbox):
    for i in range(10):
        assert ask_code(client, f"persona{i}@example.com").status_code == 204
    assert ask_code(client, "otra@example.com").status_code == 429


def test_resetting_clears_the_login_lock(add_user, client, new_client, outbox, db):
    add_user("ana@example.com")
    for _ in range(10):
        new_client().post(
            "/api/auth/login", json={"email": "ana@example.com", "password": "mala-clave-123"}
        )
    ask_code(client, "ana@example.com")
    assert reset(client, "ana@example.com", last_code(outbox)).status_code == 200
    assert db.scalar(select(UserSession)) is not None
    assert can_login(new_client, "ana@example.com", NEW)
