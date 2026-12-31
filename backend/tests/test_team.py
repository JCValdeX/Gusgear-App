from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.models import Invitation, Membership, Role
from tests.conftest import PASSWORD


@pytest.fixture
def tacos(add_user, add_business):
    return add_business("Tacos Ana", {add_user("ana@test.com"): Role.owner})


@pytest.fixture
def ana(tacos, login):
    return login("ana@test.com")


def token_of(invitation: dict) -> str:
    return invitation["invite_url"].split("#")[1]


def new_account(client, token, outbox, name="Caja"):
    """Pide el código, lo lee del correo y crea la cuenta con él."""
    assert client.post("/api/invitations/send-code", json={"token": token}).status_code == 204
    code = outbox[-1]["text"].split("\n\n")[1]
    data = {"token": token, "name": name, "password": PASSWORD, "code": code}
    return client.post("/api/invitations/accept", json=data)


def invite(client, business, email="caja@test.com", role="cashier") -> dict:
    response = client.post(
        f"/api/businesses/{business.id}/invitations", json={"email": email, "role": role}
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_admin_creates_business_and_owner_joins(add_user, login, new_client, outbox):
    add_user("admin@test.com", admin=True)
    admin = login("admin@test.com")
    created = admin.post(
        "/api/admin/businesses", json={"name": "Café Ñandú", "owner_email": "Eva@test.com"}
    ).json()
    assert created["business"]["slug"] == "cafe-nandu"
    assert created["invitation"]["invite_url"].startswith("http://app.test/invitacion#")

    eva = new_client()
    token = token_of(created["invitation"])
    preview = eva.post("/api/invitations/preview", json={"token": token}).json()
    assert preview == {
        "business_id": created["business"]["id"],
        "business_name": "Café Ñandú",
        "name": "",
        "email": "eva@test.com",
        "role": "owner",
        "has_account": False,
    }
    accepted = new_account(eva, token, outbox, name="Eva")
    assert accepted.status_code == 200
    assert accepted.json()["businesses"][0]["role"] == "owner"

    listed = admin.get("/api/admin/businesses").json()[0]
    assert [o["email"] for o in listed["owners"]] == ["eva@test.com"]
    assert listed["pending_owner_invitations"] == []


def test_only_admins_use_admin_routes(ana, client):
    assert ana.get("/api/admin/businesses").status_code == 403
    assert client.get("/api/admin/businesses").status_code == 401


def test_same_name_gets_a_different_slug(add_user, login):
    add_user("admin@test.com", admin=True)
    admin = login("admin@test.com")
    data = {"name": "Tacos", "owner_email": "a@test.com"}
    slugs = {
        admin.post("/api/admin/businesses", json=data).json()["business"]["slug"] for _ in range(2)
    }
    assert len(slugs) == 2


def test_invitation_works_once(ana, tacos, new_client, outbox):
    token = token_of(invite(ana, tacos))
    assert new_account(new_client(), token, outbox).status_code == 200
    again = {"token": token, "name": "Caja", "password": PASSWORD, "code": "000000"}
    assert new_client().post("/api/invitations/accept", json=again).status_code == 404


def test_new_invitation_replaces_the_previous_one(ana, tacos, client):
    first, second = invite(ana, tacos), invite(ana, tacos)
    old = client.post("/api/invitations/preview", json={"token": token_of(first)})
    new = client.post("/api/invitations/preview", json={"token": token_of(second)})
    assert (old.status_code, new.status_code) == (404, 200)


def test_expired_and_cancelled_invitations_fail(ana, tacos, client, db):
    expired, cancelled = invite(ana, tacos, "a@test.com"), invite(ana, tacos, "b@test.com")
    row = db.scalar(select(Invitation).where(Invitation.email == "a@test.com"))
    row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    ana.delete(f"/api/businesses/{tacos.id}/invitations/{cancelled['id']}")
    for invitation in (expired, cancelled):
        response = client.post("/api/invitations/preview", json={"token": token_of(invitation)})
        assert response.status_code == 404


def test_existing_account_must_prove_its_password(ana, tacos, add_user, client):
    add_user("caja@test.com")
    token = token_of(invite(ana, tacos))
    wrong = client.post("/api/invitations/accept", json={"token": token, "password": "otra-clave"})
    assert wrong.status_code == 401
    right = client.post("/api/invitations/accept", json={"token": token, "password": PASSWORD})
    assert right.json()["businesses"][0]["role"] == "cashier"


def test_new_account_needs_name_and_long_password(ana, tacos, client):
    token = token_of(invite(ana, tacos))
    for extra in ({"password": PASSWORD}, {"name": "Caja", "password": "corta"}):
        response = client.post("/api/invitations/accept", json={"token": token, **extra})
        assert response.status_code == 422


def test_cannot_invite_someone_already_in_the_team(ana, tacos):
    response = ana.post(
        f"/api/businesses/{tacos.id}/invitations", json={"email": "ana@test.com", "role": "cashier"}
    )
    assert response.status_code == 409


def test_last_owner_cannot_leave_or_be_demoted(ana, tacos):
    ana_id = ana.get("/api/auth/me").json()["id"]
    url = f"/api/businesses/{tacos.id}/members/{ana_id}"
    assert ana.delete(url).status_code == 409
    assert ana.put(url, json={"role": "cashier"}).status_code == 409


def test_removed_member_loses_access_immediately(add_user, add_business, login):
    owner, cashier = add_user("ana@test.com"), add_user("caja@test.com")
    tacos = add_business("Tacos", {owner: Role.owner, cashier: Role.cashier})
    caja = login("caja@test.com")
    assert caja.get(f"/api/businesses/{tacos.id}").status_code == 200
    login("ana@test.com").delete(f"/api/businesses/{tacos.id}/members/{cashier.id}")
    assert caja.get(f"/api/businesses/{tacos.id}").status_code == 404


def test_owner_updates_business_but_not_the_slug(ana, tacos):
    data = {
        "name": "Tacos Doña Ana",
        "currency": "USD",
        "timezone": "America/Tijuana",
        "business_type": "Taquería",
        "phone": "55 4123 8910",
        "address": "Av. Álvaro Obregón 142, CDMX",
        "card_fee_enabled": True,
        "card_fee_bp": 350,
        "card_fee_to_customer": True,
    }
    updated = ana.put(f"/api/businesses/{tacos.id}", json=data).json()
    assert updated == {"id": str(tacos.id), "slug": "tacos-ana", "role": "owner", **data}

    for bad in (
        {"currency": "JPY"},
        {"timezone": "Marte/Base"},
        {"name": "  "},
        {"phone": "1" * 31},
    ):
        response = ana.put(f"/api/businesses/{tacos.id}", json=data | bad)
        assert response.status_code == 422


def test_invitation_carries_the_suggested_name(ana, tacos, client):
    invitation = ana.post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "lupe@test.com", "role": "manager", "name": " Lupe López "},
    ).json()
    assert invitation["name"] == "Lupe López"
    assert invitation["created_at"]
    preview = client.post("/api/invitations/preview", json={"token": token_of(invitation)})
    assert preview.json()["name"] == "Lupe López"
    assert preview.json()["role"] == "manager"


def test_owner_makes_a_cashier_manager(ana, tacos, add_user, login, db):
    lupe = add_user("lupe@test.com")
    db.add(Membership(business_id=tacos.id, user_id=lupe.id, role=Role.cashier))
    db.commit()
    url = f"/api/businesses/{tacos.id}"
    encargado = login("lupe@test.com")
    assert encargado.get(f"{url}/dashboard").status_code == 403

    changed = ana.put(f"{url}/members/{lupe.id}", json={"role": "manager"})
    assert changed.json()["role"] == "manager"
    assert encargado.get(f"{url}/dashboard").status_code == 200
    product = {"name": "Taco", "price_cents": 2500}
    assert encargado.post(f"{url}/products", json=product).status_code == 201
    assert encargado.get(f"{url}/members").status_code == 403


@pytest.fixture
def two_owners(tacos, add_user, db, login):
    """Ana y Beto son dueños de Tacos Ana."""
    beto = add_user("beto@test.com")
    db.add(Membership(business_id=tacos.id, user_id=beto.id, role=Role.owner))
    db.commit()
    return beto, login("beto@test.com")


def test_removed_owner_invitations_stop_working(ana, tacos, two_owners, client):
    beto, beto_client = two_owners
    # Antes de irse, Beto se invita a otro correo suyo como dueño.
    kept = invite(beto_client, tacos, email="beto.otro@test.com", role="owner")
    from_ana = invite(ana, tacos, email="caja@test.com")

    assert ana.delete(f"/api/businesses/{tacos.id}/members/{beto.id}").status_code == 204

    accepted = client.post(
        "/api/invitations/accept",
        json={"token": token_of(kept), "name": "Beto", "password": PASSWORD},
    )
    assert accepted.status_code == 404
    # Las invitaciones que mandó otra dueña siguen en pie.
    pending = ana.get(f"/api/businesses/{tacos.id}/invitations").json()
    assert [i["email"] for i in pending] == [from_ana["email"]]


def test_demoted_owner_invitations_stop_working(ana, tacos, two_owners, client):
    beto, beto_client = two_owners
    kept = invite(beto_client, tacos, email="beto.otro@test.com", role="owner")

    demoted = ana.put(f"/api/businesses/{tacos.id}/members/{beto.id}", json={"role": "manager"})
    assert demoted.status_code == 200

    accepted = client.post(
        "/api/invitations/accept",
        json={"token": token_of(kept), "name": "Beto", "password": PASSWORD},
    )
    assert accepted.status_code == 404


def test_two_owners_cannot_remove_each_other_at_once(ana, tacos, two_owners):
    """Los cambios del equipo van en fila: el segundo ve que ya solo queda un dueño."""
    import threading

    from app.db import SessionLocal
    from app.services import lock_business

    beto, beto_client = two_owners
    result = {}
    with SessionLocal() as other:
        # "Otro dispositivo" está cambiando el equipo: Ana quita a Beto y aún no guarda.
        lock_business(other, tacos.id)
        thread = threading.Thread(
            target=lambda: result.setdefault(
                "response",
                beto_client.delete(
                    f"/api/businesses/{tacos.id}/members/{tacos.memberships[0].user_id}"
                ),
            )
        )
        thread.start()
        thread.join(0.5)
        assert thread.is_alive(), "el segundo cambio del equipo no esperó"
        other.execute(
            Membership.__table__.delete().where(
                Membership.business_id == tacos.id, Membership.user_id == beto.id
            )
        )
        other.commit()
    thread.join(10)
    # Cuando la petición de Beto avanza, Ana ya es la única dueña: no se puede quitar.
    assert result["response"].status_code == 409
    owners = select(Membership).where(Membership.business_id == tacos.id)
    with SessionLocal() as check:
        assert [m.role for m in check.scalars(owners)] == [Role.owner]


# Código por correo: quien tiene el enlace (por ejemplo, el dueño que invitó) no puede crear
# la cuenta de otra persona, porque el código solo llega al correo invitado.


def test_new_account_needs_the_code_from_the_email(ana, tacos, client, outbox):
    token = token_of(invite(ana, tacos))
    data = {"token": token, "name": "Caja", "password": PASSWORD}
    without = client.post("/api/invitations/accept", json=data)
    assert without.status_code == 422

    assert client.post("/api/invitations/send-code", json={"token": token}).status_code == 204
    [email] = [e for e in outbox if "código" in e["subject"]]
    assert email["to"] == "caja@test.com"
    code = email["text"].split("\n\n")[1]
    assert len(code) == 6 and code.isdigit()

    wrong = "000000" if code != "000000" else "111111"
    bad = client.post("/api/invitations/accept", json={**data, "code": wrong})
    assert bad.status_code == 422
    good = client.post("/api/invitations/accept", json={**data, "code": code})
    assert good.status_code == 200


def test_code_is_not_stored_in_plain_text(ana, tacos, client, outbox, db):
    token = token_of(invite(ana, tacos))
    client.post("/api/invitations/send-code", json={"token": token})
    code = outbox[-1]["text"].split("\n\n")[1]
    row = db.scalar(select(Invitation))
    assert row.code_hash and code not in row.code_hash


def test_code_expires(ana, tacos, client, outbox, db):
    token = token_of(invite(ana, tacos))
    client.post("/api/invitations/send-code", json={"token": token})
    code = outbox[-1]["text"].split("\n\n")[1]
    row = db.scalar(select(Invitation))
    row.code_expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    data = {"token": token, "name": "Caja", "password": PASSWORD, "code": code}
    response = client.post("/api/invitations/accept", json=data)
    assert response.status_code == 422
    assert "venció" in response.json()["detail"]


def test_too_many_wrong_codes_lock_the_invitation(ana, tacos, client, outbox):
    from app.routers.auth import MAX_CODE_FAILURES

    token = token_of(invite(ana, tacos))
    client.post("/api/invitations/send-code", json={"token": token})
    code = outbox[-1]["text"].split("\n\n")[1]
    wrong = "000000" if code != "000000" else "111111"
    data = {"token": token, "name": "Caja", "password": PASSWORD}
    for _ in range(MAX_CODE_FAILURES):
        client.post("/api/invitations/accept", json={**data, "code": wrong})
    # Ni el código correcto sirve ya: hay que pedir otra invitación.
    locked = client.post("/api/invitations/accept", json={**data, "code": code})
    assert locked.status_code == 429


def test_codes_wait_a_minute_and_have_a_limit(ana, tacos, client, outbox, db):
    from app.routers.auth import MAX_CODES_SENT

    token = token_of(invite(ana, tacos))
    send = lambda: client.post("/api/invitations/send-code", json={"token": token})  # noqa: E731
    assert send().status_code == 204
    assert send().status_code == 429
    row = db.scalar(select(Invitation))
    for _ in range(MAX_CODES_SENT - 1):
        row.code_expires_at = datetime.now(UTC) - timedelta(minutes=30)
        db.commit()
        assert send().status_code == 204
        db.refresh(row)
    row.code_expires_at = datetime.now(UTC) - timedelta(minutes=30)
    db.commit()
    assert send().status_code == 429
    assert len(outbox) == 1 + MAX_CODES_SENT


def test_existing_account_gets_no_code(ana, tacos, add_user, client, outbox):
    add_user("caja@test.com")
    token = token_of(invite(ana, tacos))
    assert client.post("/api/invitations/send-code", json={"token": token}).status_code == 409


def test_failed_email_does_not_use_up_a_code(ana, tacos, client, db):
    """Sin datos de correo (como en las pruebas) no sale nada y se avisa."""
    token = token_of(invite(ana, tacos))
    response = client.post("/api/invitations/send-code", json={"token": token})
    assert response.status_code == 503
    assert db.scalar(select(Invitation)).codes_sent == 0


def test_invitations_have_a_daily_limit_per_business(
    ana, tacos, add_user, add_business, login, monkeypatch
):
    from app.security import invitation_limiter

    monkeypatch.setattr(invitation_limiter, "max_attempts", 2)
    invite(ana, tacos, "a@test.com")
    invite(ana, tacos, "b@test.com")
    third = ana.post(
        f"/api/businesses/{tacos.id}/invitations", json={"email": "c@test.com", "role": "cashier"}
    )
    assert third.status_code == 429
    # Otro negocio lleva su propia cuenta.
    cafe = add_business("Cafe", {add_user("beto@test.com"): Role.owner})
    invite(login("beto@test.com"), cafe, "c@test.com")
