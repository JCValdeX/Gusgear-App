import pytest

from app.models import Role
from app.routers import reports


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(reports, "send_email", lambda to, subject, text, html: sent.append(to))
    return sent


@pytest.fixture
def tacos(add_user, add_business):
    ana, lupe = add_user("ana@test.com"), add_user("lupe@test.com")
    return add_business("Tacos Ana", {ana: Role.owner, lupe: Role.manager})


REPORT = {"kind": "problem", "area": "caja", "message": "No me deja cerrar la caja"}


def test_owner_reports_and_admin_resolves(tacos, add_user, login, outbox):
    add_user("admin@test.com", admin=True)
    ana, admin = login("ana@test.com"), login("admin@test.com")
    url = f"/api/businesses/{tacos.id}/reports"

    created = ana.post(url, json=REPORT)
    assert created.status_code == 201
    assert created.json()["status"] == "open"
    assert outbox == ["admin@test.com"]

    [pending] = admin.get("/api/admin/reports").json()
    assert pending["business_name"] == "Tacos Ana"
    assert pending["author_email"] == "ana@test.com"
    assert pending["message"] == REPORT["message"]

    reply = {"status": "resolved", "reply": "Ya quedó, era un pedido sin cobrar."}
    resolved = admin.patch(f"/api/admin/reports/{pending['id']}", json=reply).json()
    assert resolved["resolved_at"]
    assert admin.get("/api/admin/reports").json() == []
    assert len(admin.get("/api/admin/reports", params={"state": "resolved"}).json()) == 1

    [mine] = ana.get(url).json()
    assert (mine["status"], mine["reply"]) == ("resolved", reply["reply"])


def test_report_needs_a_real_message(tacos, login, outbox):
    ana = login("ana@test.com")
    url = f"/api/businesses/{tacos.id}/reports"
    assert ana.post(url, json=REPORT | {"message": "   "}).status_code == 422
    assert ana.post(url, json=REPORT | {"area": "cocina"}).status_code == 422


def test_only_owner_reports_and_only_admin_sees_all(tacos, login, outbox):
    url = f"/api/businesses/{tacos.id}/reports"
    assert login("lupe@test.com").post(url, json=REPORT).status_code == 403
    assert login("ana@test.com").get("/api/admin/reports").status_code == 403


def test_reports_have_a_daily_limit(tacos, login, outbox, monkeypatch):
    from app.security import report_limiter

    monkeypatch.setattr(report_limiter, "max_attempts", 1)
    ana = login("ana@test.com")
    url = f"/api/businesses/{tacos.id}/reports"
    assert ana.post(url, json=REPORT).status_code == 201
    assert ana.post(url, json=REPORT).status_code == 429
    assert len(outbox) <= 1
