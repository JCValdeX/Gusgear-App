"""Ningún negocio puede ver ni cambiar los datos de otro."""

import uuid

import pytest

from app.main import app
from app.models import Role

PREFIX = "/api/businesses/{business_id}"

# Al agregar una ruta que el cajero sí pueda usar, hay que anotarla aquí.
STAFF_ROUTES = {
    ("GET", PREFIX),
    ("GET", f"{PREFIX}/categories"),
    ("GET", f"{PREFIX}/products"),
    ("GET", f"{PREFIX}/photos/{{photo_id}}"),
    ("GET", f"{PREFIX}/register"),
    ("POST", f"{PREFIX}/register/open"),
    ("GET", f"{PREFIX}/register/summary"),
    ("POST", f"{PREFIX}/register/close"),
    ("GET", f"{PREFIX}/orders"),
    ("POST", f"{PREFIX}/orders"),
    ("PUT", f"{PREFIX}/orders/{{order_id}}"),
    ("POST", f"{PREFIX}/orders/{{order_id}}/pay"),
    ("POST", f"{PREFIX}/orders/{{order_id}}/ticket-link"),
    ("POST", f"{PREFIX}/orders/{{order_id}}/ready"),
    ("POST", f"{PREFIX}/orders/{{order_id}}/cancel"),
}

# El encargado puede, además, editar el menú y ver el resumen y los cortes.
# Ajustes, equipo, reportes y borrar cortes son solo del dueño.
OWNER_ONLY_PREFIXES = (f"{PREFIX}/members", f"{PREFIX}/invitations", f"{PREFIX}/reports")


def owner_only(method: str, path: str) -> bool:
    return (method, path) in {
        ("PUT", PREFIX),
        ("DELETE", f"{PREFIX}/cash-cuts/{{cut_id}}"),
    } or path.startswith(OWNER_ONLY_PREFIXES)


def business_routes() -> list[tuple[str, str]]:
    """Sale del esquema de la API, así que las rutas nuevas se prueban solas."""
    return [
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith(PREFIX)
        for method in operations
    ]


def fill(path: str, business_id) -> str:
    path = path.replace("{business_id}", str(business_id))
    while "{" in path:
        start, end = path.index("{"), path.index("}")
        path = path[:start] + str(uuid.uuid4()) + path[end + 1 :]
    return path


@pytest.fixture
def two_businesses(add_user, add_business):
    ana, beto, caja, lupe = (add_user(f"{n}@test.com") for n in ("ana", "beto", "caja", "lupe"))
    tacos = add_business("Tacos Ana", {ana: Role.owner, caja: Role.cashier, lupe: Role.manager})
    cafe = add_business("Cafe Beto", {beto: Role.owner})
    return tacos, cafe


def test_there_are_routes_to_check():
    assert len(business_routes()) >= 8


@pytest.mark.parametrize(("method", "path"), business_routes())
def test_outsiders_get_404(method, path, two_businesses, login):
    tacos, _ = two_businesses
    response = login("beto@test.com").request(method, fill(path, tacos.id))
    assert response.status_code == 404
    assert response.json()["detail"] == "Negocio no encontrado"


@pytest.mark.parametrize(("method", "path"), business_routes())
def test_anonymous_gets_401(method, path, two_businesses, client):
    tacos, _ = two_businesses
    assert client.request(method, fill(path, tacos.id)).status_code == 401


@pytest.mark.parametrize(("method", "path"), business_routes())
def test_platform_admin_is_not_a_member(method, path, two_businesses, add_user, login):
    tacos, _ = two_businesses
    add_user("admin@test.com", admin=True)
    assert login("admin@test.com").request(method, fill(path, tacos.id)).status_code == 404


@pytest.mark.parametrize(
    ("method", "path"), [r for r in business_routes() if r not in STAFF_ROUTES]
)
def test_cashier_cannot_use_owner_routes(method, path, two_businesses, login):
    tacos, _ = two_businesses
    assert login("caja@test.com").request(method, fill(path, tacos.id)).status_code == 403


@pytest.mark.parametrize(("method", "path"), [r for r in business_routes() if owner_only(*r)])
def test_manager_cannot_use_owner_routes(method, path, two_businesses, login):
    tacos, _ = two_businesses
    assert login("lupe@test.com").request(method, fill(path, tacos.id)).status_code == 403


@pytest.mark.parametrize(("method", "path"), [r for r in business_routes() if not owner_only(*r)])
def test_manager_can_use_the_rest(method, path, two_businesses, login):
    tacos, _ = two_businesses
    assert login("lupe@test.com").request(method, fill(path, tacos.id)).status_code != 403


@pytest.mark.parametrize(("method", "path"), business_routes())
def test_suspended_business_is_closed(method, path, two_businesses, login, db):
    tacos, _ = two_businesses
    tacos.is_active = False
    db.commit()
    assert login("ana@test.com").request(method, fill(path, tacos.id)).status_code == 403


def test_owner_cannot_reach_other_business_through_own_url(two_businesses, login):
    """Ids de otro negocio dentro de la dirección del negocio propio."""
    tacos, cafe = two_businesses
    ana, beto = login("ana@test.com"), login("beto@test.com")
    invitation = ana.post(
        f"/api/businesses/{tacos.id}/invitations",
        json={"email": "nuevo@test.com", "role": "cashier"},
    ).json()
    members = ana.get(f"/api/businesses/{tacos.id}/members").json()
    cashier_id = next(m["user_id"] for m in members if m["role"] == "cashier")

    own = f"/api/businesses/{cafe.id}"
    assert beto.delete(f"{own}/invitations/{invitation['id']}").status_code == 404
    assert beto.delete(f"{own}/members/{cashier_id}").status_code == 404
    assert beto.put(f"{own}/members/{cashier_id}", json={"role": "owner"}).status_code == 404

    assert ana.get(f"/api/businesses/{tacos.id}/members").json() == members
    assert len(ana.get(f"/api/businesses/{tacos.id}/invitations").json()) == 1


def test_each_person_only_lists_own_businesses(two_businesses, login):
    tacos, cafe = two_businesses
    for email, expected in (("ana@test.com", tacos), ("beto@test.com", cafe)):
        businesses = login(email).get("/api/auth/me").json()["businesses"]
        assert [b["id"] for b in businesses] == [str(expected.id)]
