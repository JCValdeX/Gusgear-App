import uuid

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


# Corte de caja


def pay(client, url, order, method, cash=None):
    body = {"method": method, "close": True}
    if cash is not None:
        body["cash_received_cents"] = cash
    assert client.post(f"{url}/orders/{order['id']}/pay", json=body).status_code == 200


def test_summary_and_close_register(caja, ana, url, menu):
    open_register(caja, url, 50000)
    pastor = [{"product_id": menu["pastor"], "quantity": 2}]  # $50
    pay(caja, url, new_order(caja, url, pastor), "cash", 10000)
    pay(caja, url, new_order(caja, url, pastor), "card")
    pay(caja, url, new_order(caja, url, pastor), "transfer")
    cancelled = new_order(caja, url, pastor)
    caja.post(f"{url}/orders/{cancelled['id']}/cancel")

    summary = caja.get(f"{url}/register/summary").json()
    assert summary["opened_by"] == "Caja"
    assert {k: v for k, v in summary.items() if k.endswith(("_cents", "_count", "orders"))} == {
        "opening_cash_cents": 50000,
        "cash_sales_cents": 5000,
        "card_sales_cents": 5000,
        "card_fees_cents": 0,
        "transfer_sales_cents": 5000,
        "total_sales_cents": 15000,
        "expected_cash_cents": 55000,
        "orders_count": 3,
        "unpaid_orders": 0,
    }

    cut = caja.post(
        f"{url}/register/close", json={"counted_cash_cents": 54000, "notes": " Faltó cambio "}
    ).json()
    assert cut["difference_cents"] == -1000
    assert cut["closed_by"] == "Caja"
    assert cut["notes"] == "Faltó cambio"

    register = caja.get(f"{url}/register").json()
    assert register["session"] is None
    assert register["suggested_opening_cents"] == 50000
    assert caja.get(f"{url}/orders").json() == []
    assert caja.get(f"{url}/register/summary").status_code == 409
    assert caja.post(f"{url}/register/close", json={"counted_cash_cents": 0}).status_code == 409

    history = ana.get(f"{url}/cash-cuts").json()
    assert history["total_sales_cents"] == 15000
    assert history["difference_cents"] == -1000
    assert [c["id"] for c in history["cuts"]] == [cut["id"]]


def test_cannot_close_with_unpaid_orders(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    response = caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000})
    assert response.status_code == 409
    assert response.json()["detail"].startswith("Tienes 1 pedido sin cobrar")
    assert caja.get(f"{url}/register/summary").json()["unpaid_orders"] == 1

    caja.post(f"{url}/orders/{order['id']}/cancel")
    assert caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000}).status_code == 200


def test_closing_finishes_paid_orders(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "card"})
    caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000})
    open_register(caja, url)
    # La caja nueva empieza sin pedidos, y el número sigue.
    assert caja.get(f"{url}/orders").json() == []
    assert new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])["number"] == 2


def test_history_by_month(caja, ana, url, db):
    from datetime import UTC, datetime

    from app.models import CashSession

    open_register(caja, url)
    caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000})
    old = db.query(CashSession).one()
    old.opened_at = old.closed_at = datetime(2026, 11, 15, 18, tzinfo=UTC)
    db.commit()
    open_register(caja, url)
    caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000})

    november = ana.get(f"{url}/cash-cuts", params={"month": "2026-11-01"}).json()
    assert [c["id"] for c in november["cuts"]] == [str(old.id)]
    assert len(ana.get(f"{url}/cash-cuts").json()["cuts"]) == 1


def test_cashier_cannot_see_history(caja, url):
    assert caja.get(f"{url}/cash-cuts").status_code == 403


def test_cut_shows_its_orders(caja, ana, url, menu, add_user, add_business, login):
    open_register(caja, url)
    first = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 2}])
    pay(caja, url, first, "card")
    second = new_order(caja, url, [{"product_id": menu["horchata"], "quantity": 1}])
    caja.post(f"{url}/orders/{second['id']}/cancel")
    cut = caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000}).json()
    # Lo de la caja siguiente no aparece en el corte anterior.
    open_register(caja, url)
    new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])

    detail = ana.get(f"{url}/cash-cuts/{cut['id']}").json()
    assert detail["cut"]["id"] == cut["id"]
    assert detail["cut"]["total_sales_cents"] == 5000
    assert [(o["number"], o["status"]) for o in detail["orders"]] == [
        (2, "cancelled"),
        (1, "closed"),
    ]

    assert caja.get(f"{url}/cash-cuts/{cut['id']}").status_code == 403
    open_now = caja.get(f"{url}/register").json()["session"]["id"]
    assert ana.get(f"{url}/cash-cuts/{open_now}").status_code == 404
    other = add_business("Cafe", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    assert beto.get(f"/api/businesses/{other.id}/cash-cuts/{cut['id']}").status_code == 404


def test_delete_cut_without_sales(caja, ana, url, menu):
    open_register(caja, url)
    cancelled = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    caja.post(f"{url}/orders/{cancelled['id']}/cancel")
    empty = caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000}).json()
    open_register(caja, url)
    pay(caja, url, new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}]), "card")
    sold = caja.post(f"{url}/register/close", json={"counted_cash_cents": 50000}).json()

    assert caja.delete(f"{url}/cash-cuts/{empty['id']}").status_code == 403
    response = ana.delete(f"{url}/cash-cuts/{sold['id']}")
    assert response.status_code == 409
    assert response.json()["detail"] == "Este corte tiene ventas cobradas y no se puede borrar"

    assert ana.delete(f"{url}/cash-cuts/{empty['id']}").status_code == 204
    assert [c["id"] for c in ana.get(f"{url}/cash-cuts").json()["cuts"]] == [sold["id"]]
    assert ana.delete(f"{url}/cash-cuts/{empty['id']}").status_code == 404
    # Una caja abierta no es un corte: primero se cierra.
    open_now = open_register(caja, url)["session"]["id"]
    assert ana.delete(f"{url}/cash-cuts/{open_now}").status_code == 404


# Dos dispositivos a la vez. Otra conexión hace de "el otro dispositivo": toma el candado,
# cambia algo y guarda; la petición que llegó mientras tanto debe esperar y verlo.


def run_meanwhile(request):
    """Lanza la petición en otro hilo y confirma que se queda esperando el candado."""
    import threading

    result = {}
    thread = threading.Thread(target=lambda: result.setdefault("response", request()))
    thread.start()
    thread.join(0.5)
    assert thread.is_alive(), "la petición no esperó el candado"
    return thread, result


def test_pay_waits_for_cancel_on_another_device(caja, url, menu):
    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import Order, OrderStatus

    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    with SessionLocal() as other:
        row = other.scalar(select(Order).where(Order.id == order["id"]).with_for_update())
        thread, result = run_meanwhile(
            lambda: caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "cash"})
        )
        row.status = OrderStatus.cancelled
        other.commit()
    thread.join(10)
    # Ya estaba cancelado: no se cobra, y el corte no pierde dinero.
    assert result["response"].status_code == 409


def test_new_order_waits_for_register_close(caja, url, menu):
    from datetime import UTC, datetime

    from sqlalchemy import select

    from app.db import SessionLocal
    from app.models import Business, CashSession

    open_register(caja, url)
    with SessionLocal() as other:
        other.scalar(select(Business).with_for_update())
        thread, result = run_meanwhile(
            lambda: caja.post(
                f"{url}/orders",
                json={"kind": "here", "items": [{"product_id": menu["pastor"], "quantity": 1}]},
            )
        )
        other.scalar(select(CashSession)).closed_at = datetime.now(UTC)
        other.commit()
    thread.join(10)
    # La caja ya se cerró: el pedido no queda escondido en un corte terminado.
    assert result["response"].status_code == 409


def test_huge_total_gets_a_clear_message(caja, ana, url):
    expensive = ana.post(f"{url}/products", json={"name": "Banquete", "price_cents": 999_900})
    open_register(caja, url)
    response = caja.post(
        f"{url}/orders",
        json={"kind": "here", "items": [{"product_id": expensive.json()["id"], "quantity": 999}]},
    )
    assert response.status_code == 422
    assert "un millón" in response.json()["detail"]


# Ticket digital


def paid_order(client, url, menu, cash=10000):
    open_register(client, url)
    order = new_order(
        client, url, [{"product_id": menu["pastor"], "quantity": 3, "note": "sin cebolla"}]
    )
    body = {"method": "cash", "cash_received_cents": cash, "close": True}
    assert client.post(f"{url}/orders/{order['id']}/pay", json=body).status_code == 200
    return order


def test_customer_sees_ticket_without_account(caja, url, menu, client):
    order = paid_order(caja, url, menu)
    link = caja.post(f"{url}/orders/{order['id']}/ticket-link")
    assert link.status_code == 200
    token = link.json()["url"].rsplit("/t/", 1)[1]
    assert len(token) >= 20
    # El mismo enlace cada vez, para volver a mostrar el QR.
    assert caja.post(f"{url}/orders/{order['id']}/ticket-link").json() == link.json()

    ticket = client.get(f"/api/tickets/{token}")
    assert ticket.status_code == 200
    data = ticket.json()
    assert data["business_name"] == "Tacos Ana"
    assert data["number"] == order["number"]
    assert data["total_cents"] == 7500
    assert data["cash_received_cents"] == 10000
    assert data["items"] == [
        {"name": "Taco al pastor", "unit_price_cents": 2500, "quantity": 3, "note": "sin cebolla"}
    ]
    # Nada interno: ni ids del pedido, del negocio ni de productos.
    assert "id" not in data and "business_id" not in data
    assert "product_id" not in data["items"][0]


def test_no_link_before_paying(caja, url, menu):
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["pastor"], "quantity": 1}])
    assert caja.post(f"{url}/orders/{order['id']}/ticket-link").status_code == 409


def test_unknown_ticket_is_not_found(client):
    assert client.get("/api/tickets/no-existe-este-ticket-123").status_code == 404


def test_other_business_cannot_make_link(caja, url, menu, add_user, add_business, login):
    order = paid_order(caja, url, menu)
    other = add_business("Cafe", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    response = beto.post(f"/api/businesses/{other.id}/orders/{order['id']}/ticket-link")
    assert response.status_code == 404


def test_ticket_link_needs_login(caja, url, menu, client):
    order = paid_order(caja, url, menu)
    assert client.post(f"{url}/orders/{order['id']}/ticket-link").status_code == 401


def make_paid_long_ago(db, order, days):
    from datetime import UTC, datetime, timedelta

    from app.models import Order

    row = db.get(Order, uuid.UUID(order["id"]))
    row.paid_at = datetime.now(UTC) - timedelta(days=days)
    db.commit()


def test_ticket_expires_after_60_days(caja, url, menu, client, db):
    order = paid_order(caja, url, menu)
    token = caja.post(f"{url}/orders/{order['id']}/ticket-link").json()["url"].rsplit("/t/", 1)[1]
    make_paid_long_ago(db, order, days=59)
    ticket = client.get(f"/api/tickets/{token}")
    assert ticket.status_code == 200
    assert ticket.json()["expires_at"]
    make_paid_long_ago(db, order, days=60)
    expired = client.get(f"/api/tickets/{token}")
    assert expired.status_code == 410
    assert "60 días" in expired.json()["detail"]
    # Ya vencido tampoco se vuelve a dar el enlace.
    assert caja.post(f"{url}/orders/{order['id']}/ticket-link").status_code == 409


def test_too_many_ticket_lookups_are_stopped(client):
    for _ in range(60):
        assert client.get("/api/tickets/clave-que-no-existe").status_code == 404
    assert client.get("/api/tickets/clave-que-no-existe").status_code == 429


def set_card_fee(client, url, bp, to_customer, enabled=True):
    business = client.get(url).json()
    body = {k: business[k] for k in ("name", "currency", "timezone")}
    body |= {"card_fee_enabled": enabled, "card_fee_bp": bp, "card_fee_to_customer": to_customer}
    return client.put(url, json=body)


def test_card_fee_charged_to_customer(ana, caja, url, menu):
    """3.5 % pagado por el cliente: $80 → $82.80, y la terminal se queda 3.5 % de eso."""
    assert set_card_fee(caja, url, 350, True).status_code == 403  # solo el dueño
    assert set_card_fee(ana, url, 1001, True).status_code == 422  # más de 10 %
    assert set_card_fee(ana, url, 350, True).json()["card_fee_bp"] == 350
    open_register(caja, url)
    items = [
        {"product_id": menu["pastor"], "quantity": 2},
        {"product_id": menu["horchata"], "quantity": 1},
    ]
    card = new_order(caja, url, items)
    paid = caja.post(f"{url}/orders/{card['id']}/pay", json={"method": "card"}).json()
    assert (paid["total_cents"], paid["card_surcharge_cents"], paid["card_fee_cents"]) == (
        8280,
        280,
        290,
    )
    # En efectivo no cambia nada.
    cash = new_order(caja, url, items)
    paid = caja.post(f"{url}/orders/{cash['id']}/pay", json={"method": "cash"}).json()
    assert (paid["total_cents"], paid["card_surcharge_cents"], paid["card_fee_cents"]) == (
        8000,
        0,
        0,
    )

    summary = caja.get(f"{url}/register/summary").json()
    assert (summary["card_sales_cents"], summary["card_fees_cents"]) == (8280, 290)
    assert summary["total_sales_cents"] == 16280
    link = caja.post(f"{url}/orders/{card['id']}/ticket-link").json()["url"]
    ticket = caja.get("/api/tickets/" + link.rsplit("/", 1)[1]).json()
    assert (ticket["total_cents"], ticket["card_surcharge_cents"]) == (8280, 280)


def test_card_fee_absorbed_by_business(ana, caja, url, menu):
    set_card_fee(ana, url, 350, False)
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["horchata"], "quantity": 1}])
    paid = caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "card"}).json()
    assert (paid["total_cents"], paid["card_surcharge_cents"], paid["card_fee_cents"]) == (
        3000,
        0,
        105,
    )
    assert ana.get(f"{url}/dashboard").json()["month_card_fees_cents"] == 105


def test_card_fee_switched_off_keeps_percent(ana, caja, url, menu):
    """Apagado no se cobra comisión, pero el % se queda guardado para cuando se prenda."""
    business = set_card_fee(ana, url, 350, True, enabled=False).json()
    assert (business["card_fee_enabled"], business["card_fee_bp"]) == (False, 350)
    open_register(caja, url)
    order = new_order(caja, url, [{"product_id": menu["horchata"], "quantity": 1}])
    paid = caja.post(f"{url}/orders/{order['id']}/pay", json={"method": "card"}).json()
    assert (paid["total_cents"], paid["card_surcharge_cents"], paid["card_fee_cents"]) == (
        3000,
        0,
        0,
    )
