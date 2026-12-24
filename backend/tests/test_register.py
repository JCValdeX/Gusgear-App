import pytest

from app.models import Role


@pytest.fixture
def tacos(add_user, add_business):
    owner, cashier = add_user("ana@test.com"), add_user("caja@test.com")
    return add_business("Tacos Ana", {owner: Role.owner, cashier: Role.cashier})


@pytest.fixture
def ana(tacos, login):
    return login("ana@test.com")


@pytest.fixture
def caja(tacos, login):
    return login("caja@test.com")


@pytest.fixture
def url(tacos):
    return f"/api/businesses/{tacos.id}"


@pytest.fixture
def menu(ana, url):
    """Dos productos del menú: pastor a $25 y horchata a $30."""
    add = lambda name, price: ana.post(  # noqa: E731
        f"{url}/products", json={"name": name, "price_cents": price}
    ).json()["id"]
    return {"pastor": add("Taco al pastor", 2500), "horchata": add("Agua de horchata", 3000)}


def open_register(client, url, cents=50000):
    response = client.post(f"{url}/register/open", json={"opening_cash_cents": cents})
    assert response.status_code == 201, response.text
    return response.json()


def new_order(client, url, items, label="Mesa 4", kind="here"):
    response = client.post(f"{url}/orders", json={"label": label, "kind": kind, "items": items})
    assert response.status_code == 201, response.text
    return response.json()


def test_register_starts_closed(ana, url):
    register = ana.get(f"{url}/register").json()
    assert register["session"] is None
    assert register["sales_cents"] == 0
    assert register["suggested_opening_cents"] is None
    assert ana.get(f"{url}/orders").json() == []


def test_cashier_opens_register_once(caja, url):
    register = open_register(caja, url, 50000)
    assert register["session"]["opened_by"] == "Caja"
    assert register["session"]["opening_cash_cents"] == 50000
    assert register["suggested_opening_cents"] == 50000
    again = caja.post(f"{url}/register/open", json={"opening_cash_cents": 100})
    assert again.status_code == 409


def test_order_needs_open_register(ana, url, menu):
    response = ana.post(
        f"{url}/orders",
        json={"kind": "here", "items": [{"product_id": menu["pastor"], "quantity": 1}]},
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "La caja está cerrada. Ábrela primero"


def test_order_uses_menu_prices(caja, url, menu):
    open_register(caja, url)
    order = new_order(
        caja,
        url,
        [
            {"product_id": menu["pastor"], "quantity": 3, "note": "sin cebolla"},
            {"product_id": menu["horchata"], "quantity": 1},
        ],
    )
    assert order["number"] == 1
    assert order["status"] == "open"
    assert order["total_cents"] == 3 * 2500 + 3000
    assert order["items"][0] == {
        "product_id": menu["pastor"],
        "name": "Taco al pastor",
        "unit_price_cents": 2500,
        "quantity": 3,
        "note": "sin cebolla",
    }
    assert new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])["number"] == 2
    assert [o["number"] for o in caja.get(f"{url}/orders").json()] == [2, 1]


def test_order_keeps_price_when_menu_changes(ana, url, menu):
    open_register(ana, url)
    order = new_order(ana, url, [{"product_id": menu["pastor"], "quantity": 2}])
    ana.put(f"{url}/products/{menu['pastor']}", json={"name": "Pastor", "price_cents": 2800})
    saved = ana.get(f"{url}/orders").json()[0]
    assert saved["items"][0]["name"] == "Taco al pastor"
    assert saved["total_cents"] == order["total_cents"] == 5000


def test_order_rejects_bad_items(ana, url, menu, add_user, add_business, login):
    open_register(ana, url)
    post = lambda items: ana.post(  # noqa: E731
        f"{url}/orders", json={"kind": "here", "items": items}
    )
    assert post([]).status_code == 422
    assert post([{"product_id": menu["pastor"], "quantity": 0}]).status_code == 422

    other = add_business("Cafe", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    coffee = beto.post(
        f"/api/businesses/{other.id}/products", json={"name": "Café", "price_cents": 100}
    ).json()["id"]
    assert post([{"product_id": coffee, "quantity": 1}]).status_code == 404


def test_add_items_to_unpaid_order(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    response = caja.put(
        f"{url}/orders/{order['id']}",
        json={
            "label": "Mesa 5",
            "kind": "to_go",
            "items": [
                {"product_id": menu["pastor"], "quantity": 2},
                {"product_id": menu["horchata"], "quantity": 1},
            ],
        },
    )
    assert response.status_code == 200, response.text
    changed = response.json()
    assert (changed["label"], changed["kind"], changed["total_cents"]) == ("Mesa 5", "to_go", 8000)
    assert changed["number"] == order["number"]


def test_pay_cash_then_close(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 4}])
    pay = f"{url}/orders/{order['id']}/pay"
    assert caja.post(pay, json={"method": "cash", "cash_received_cents": 5000}).status_code == 422
    paid = caja.post(pay, json={"method": "cash", "cash_received_cents": 20000}).json()
    assert paid["payment_method"] == "cash"
    assert paid["cash_received_cents"] == 20000
    assert paid["status"] == "open"
    assert caja.get(f"{url}/register").json()["sales_cents"] == 10000

    # Ya cobrado: no se puede volver a cobrar ni cambiar.
    assert caja.post(pay, json={"method": "card"}).status_code == 409
    edit = {"kind": "here", "items": [{"product_id": menu["pastor"], "quantity": 1}]}
    assert caja.put(f"{url}/orders/{order['id']}", json=edit).status_code == 409

    closed = caja.post(f"{url}/orders/{order['id']}/ready").json()
    assert closed["status"] == "closed"
    assert closed["ready_at"] == closed["closed_at"] is not None
    assert caja.post(f"{url}/orders/{order['id']}/ready").status_code == 409


def test_pay_and_close_at_once(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["horchata"], "quantity": 1}])
    done = caja.post(
        f"{url}/orders/{order['id']}/pay", json={"method": "card", "close": True}
    ).json()
    assert (done["status"], done["payment_method"]) == ("closed", "card")
    assert done["cash_received_cents"] is None
    assert done["closed_at"] == done["paid_at"] == done["ready_at"]


def test_ready_before_paying_stops_timer(caja, url, menu):
    """La mesa ya comió pero no ha pagado: el cronómetro se detiene, el pedido sigue abierto."""
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    ready = caja.post(f"{url}/orders/{order['id']}/ready").json()
    assert ready["status"] == "open"
    assert ready["ready_at"] is not None
    assert ready["closed_at"] is None
    # Tocar "Listo" otra vez no mueve la hora.
    again = caja.post(f"{url}/orders/{order['id']}/ready").json()
    assert again["ready_at"] == ready["ready_at"]

    paid = caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "card"}).json()
    assert paid["status"] == "closed"
    assert paid["ready_at"] == ready["ready_at"]
    assert paid["closed_at"] == paid["paid_at"]


def test_adding_items_restarts_timer(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    caja.post(f"{url}/orders/{order['id']}/ready")
    more = {"kind": "here", "items": [{"product_id": menu["pastor"], "quantity": 3}]}
    changed = caja.put(f"{url}/orders/{order['id']}", json=more).json()
    assert changed["ready_at"] is None


def test_cancel_unpaid_order_is_not_a_sale(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    cancelled = caja.post(f"{url}/orders/{order['id']}/cancel").json()
    assert cancelled["status"] == "cancelled"
    pay = caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "card"})
    assert pay.status_code == 409
    assert caja.get(f"{url}/register").json()["sales_cents"] == 0


def test_cannot_cancel_paid_order(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "transfer"})
    assert caja.post(f"{url}/orders/{order['id']}/cancel").status_code == 409


def test_order_from_other_business_is_hidden(caja, url, menu, add_user, add_business, login):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    other = add_business("Cafe", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    own = f"/api/businesses/{other.id}"
    open_register(beto, own)
    assert beto.post(f"{own}/orders/{order['id']}/pay", json={"method": "card"}).status_code == 404
    assert beto.get(f"{own}/orders").json() == []
