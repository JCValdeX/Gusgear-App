from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.models import Order, Role


@pytest.fixture
def tacos(add_user, add_business):
    owner, cashier = add_user("ana@test.com"), add_user("caja@test.com")
    return add_business("Tacos Ana", {owner: Role.owner, cashier: Role.cashier})


@pytest.fixture
def ana(tacos, login):
    return login("ana@test.com")


@pytest.fixture
def url(tacos):
    return f"/api/businesses/{tacos.id}"


@pytest.fixture
def menu(ana, url):
    add = lambda name, price, available=True: ana.post(  # noqa: E731
        f"{url}/products", json={"name": name, "price_cents": price, "is_available": available}
    ).json()["id"]
    return {
        "pastor": add("Taco al pastor", 2500),
        "horchata": add("Agua de horchata", 3000),
        "flan": add("Flan", 3500, available=False),
    }


@pytest.fixture
def sell(ana, url, db, tacos):
    """Crea un pedido cobrado y le pone la hora que diga la prueba."""
    ana.post(f"{url}/register/open", json={"opening_cash_cents": 0})
    zone = ZoneInfo(tacos.timezone)

    def sell(items, method="cash", at=None, prep_minutes=None, cancel=False):
        order = ana.post(f"{url}/orders", json={"kind": "here", "items": items}).json()
        if cancel:
            ana.post(f"{url}/orders/{order['id']}/cancel")
        else:
            ana.post(f"{url}/orders/{order['id']}/pay", json={"method": method})
        row = db.get(Order, order["id"])
        db.refresh(row)
        created = at or datetime.now(zone)
        row.created_at = created
        row.ready_at = None if prep_minutes is None else created + timedelta(minutes=prep_minutes)
        db.commit()
        return order

    return sell


def test_empty_dashboard(ana, url):
    data = ana.get(f"{url}/dashboard").json()
    assert data["today_sales_cents"] == 0
    assert data["today_orders"] == 0
    assert data["today_prep_seconds"] is None
    assert data["top_products"] == data["payments"] == data["hours"] == []
    assert data["recent_cuts"] == []
    days = ana.get(f"{url}/dashboard/daily").json()["days"]
    assert days[-1]["day"] == data["today"]
    assert all(d["sales_cents"] == 0 for d in days)


def test_dashboard_numbers(ana, url, menu, sell, tacos):
    zone = ZoneInfo(tacos.timezone)
    now = datetime.now(zone)
    pastor = lambda n: {"product_id": menu["pastor"], "quantity": n}  # noqa: E731
    horchata = lambda n: {"product_id": menu["horchata"], "quantity": n}  # noqa: E731

    sell([pastor(3), horchata(1)], "cash", prep_minutes=4)  # $105
    sell([pastor(2)], "card", prep_minutes=6)  # $50
    sell([pastor(10)], cancel=True)  # no cuenta
    sell([horchata(1)], "transfer", at=now - timedelta(days=7, minutes=1))  # $30
    sell([pastor(1)], "cash", at=now - timedelta(days=1), prep_minutes=10)  # $25

    data = ana.get(f"{url}/dashboard").json()
    assert data["today_sales_cents"] == 15500
    assert data["today_orders"] == 2
    assert data["last_week_sales_cents"] == 3000
    assert data["today_prep_seconds"] == pytest.approx(300)
    assert data["yesterday_prep_seconds"] == pytest.approx(600)
    assert (data["products_count"], data["unavailable_products"]) == (3, 1)

    # El mes actual: lo de hace 7 días o ayer solo cuenta si cae en este mes.
    in_month = lambda at: at.month == now.month  # noqa: E731
    expected_month = 15500 + (3000 if in_month(now - timedelta(days=7)) else 0)
    expected_month += 2500 if in_month(now - timedelta(days=1)) else 0
    assert data["month_sales_cents"] == expected_month

    top = {p["name"]: p["quantity"] for p in data["top_products"]}
    assert top["Taco al pastor"] >= 5
    assert "Flan" not in top
    payments = {p["method"]: p["sales_cents"] for p in data["payments"]}
    assert payments["card"] == 5000
    assert sum(h["sales_cents"] for h in data["hours"]) == expected_month

    days = {d["day"]: d for d in ana.get(f"{url}/dashboard/daily").json()["days"]}
    assert days[now.date().isoformat()]["sales_cents"] == 15500
    assert days[now.date().isoformat()]["orders"] == 2


def test_daily_sales_of_past_month(ana, url, menu, sell, tacos):
    zone = ZoneInfo(tacos.timezone)
    sell([{"product_id": menu["pastor"], "quantity": 1}], at=datetime(2026, 2, 10, 13, tzinfo=zone))
    days = ana.get(f"{url}/dashboard/daily", params={"month": "2026-02-01"}).json()["days"]
    assert len(days) == 28
    assert days[9] == {"day": "2026-02-10", "sales_cents": 2500, "orders": 1}


def test_late_night_sale_counts_on_local_day(ana, url, menu, sell, tacos):
    """A las 11 p. m. en México ya es el día siguiente en UTC: debe contar en el día local."""
    zone = ZoneInfo(tacos.timezone)
    late = datetime(2026, 2, 10, 23, 30, tzinfo=zone)
    sell([{"product_id": menu["pastor"], "quantity": 1}], at=late)
    days = ana.get(f"{url}/dashboard/daily", params={"month": "2026-02-01"}).json()["days"]
    assert days[9]["sales_cents"] == 2500
    assert days[10]["sales_cents"] == 0


def test_recent_cuts(ana, url):
    for _ in range(4):
        ana.post(f"{url}/register/open", json={"opening_cash_cents": 0})
        ana.post(f"{url}/register/close", json={"counted_cash_cents": 0})
    assert len(ana.get(f"{url}/dashboard").json()["recent_cuts"]) == 3


def test_cashier_cannot_see_dashboard(tacos, url, login):
    caja = login("caja@test.com")
    assert caja.get(f"{url}/dashboard").status_code == 403
    assert caja.get(f"{url}/dashboard/daily").status_code == 403
