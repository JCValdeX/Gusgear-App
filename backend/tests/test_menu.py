import pytest

from app.models import Role

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100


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


def add_product(client, url, **fields) -> dict:
    data = {"name": "Taco al pastor", "price_cents": 2500, **fields}
    response = client.post(f"{url}/products", json=data)
    assert response.status_code == 201, response.text
    return response.json()


def test_owner_builds_menu(ana, url):
    tacos = ana.post(f"{url}/categories", json={"name": " Tacos "}).json()
    assert tacos["name"] == "Tacos"
    product = add_product(ana, url, category_id=tacos["id"], description="Con piña")
    assert product == {
        "id": product["id"],
        "name": "Taco al pastor",
        "description": "Con piña",
        "price_cents": 2500,
        "category_id": tacos["id"],
        "is_available": True,
        "photo_id": None,
    }

    changed = {**product, "price_cents": 2800, "is_available": False}
    del changed["id"], changed["photo_id"]
    assert ana.put(f"{url}/products/{product['id']}", json=changed).json()["price_cents"] == 2800

    assert ana.delete(f"{url}/products/{product['id']}").status_code == 204
    assert ana.get(f"{url}/products").json() == []


def test_cashier_sees_menu(ana, url, login):
    add_product(ana, url)
    cashier = login("caja@test.com")
    assert [p["name"] for p in cashier.get(f"{url}/products").json()] == ["Taco al pastor"]
    assert cashier.post(f"{url}/products", json={"name": "x", "price_cents": 1}).status_code == 403


@pytest.mark.parametrize("price", [-1, 100_000_001, 25.5])
def test_rejects_bad_prices(ana, url, price):
    response = ana.post(f"{url}/products", json={"name": "Taco", "price_cents": price})
    assert response.status_code == 422


def test_category_names_are_unique_per_business(ana, url, add_user, add_business, login):
    assert ana.post(f"{url}/categories", json={"name": "Bebidas"}).status_code == 201
    response = ana.post(f"{url}/categories", json={"name": "Bebidas"})
    assert response.status_code == 409

    other = add_business("Café Beto", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    assert (
        beto.post(f"/api/businesses/{other.id}/categories", json={"name": "Bebidas"}).status_code
        == 201
    )


def test_deleting_category_keeps_products(ana, url):
    drinks = ana.post(f"{url}/categories", json={"name": "Bebidas"}).json()
    add_product(ana, url, name="Horchata", category_id=drinks["id"])
    assert ana.delete(f"{url}/categories/{drinks['id']}").status_code == 204
    assert ana.get(f"{url}/products").json()[0]["category_id"] is None


def test_reorder_categories(ana, url):
    names = ["Tacos", "Bebidas", "Postres"]
    ids = [ana.post(f"{url}/categories", json={"name": n}).json()["id"] for n in names]
    response = ana.put(f"{url}/category-order", json={"ids": ids[::-1]})
    assert response.status_code == 200
    assert [c["name"] for c in ana.get(f"{url}/categories").json()] == names[::-1]
    # Si falta alguna categoría, no se cambia nada.
    assert ana.put(f"{url}/category-order", json={"ids": ids[:2]}).status_code == 409


def test_product_cannot_use_another_business_category(ana, url, add_user, add_business, login):
    other = add_business("Café Beto", {add_user("beto@test.com"): Role.owner})
    beto = login("beto@test.com")
    foreign = beto.post(f"/api/businesses/{other.id}/categories", json={"name": "Café"}).json()
    response = ana.post(
        f"{url}/products", json={"name": "Taco", "price_cents": 1, "category_id": foreign["id"]}
    )
    assert response.status_code == 404


def test_photo_upload_replace_and_delete(ana, url, login):
    product = add_product(ana, url)
    photo_url = f"{url}/products/{product['id']}/photo"
    first = ana.put(photo_url, content=JPEG, headers={"Content-Type": "image/jpeg"}).json()
    assert first["photo_id"]

    cashier = login("caja@test.com")
    response = cashier.get(f"{url}/photos/{first['photo_id']}")
    assert response.content == JPEG
    assert response.headers["content-type"] == "image/jpeg"

    second = ana.put(photo_url, content=JPEG, headers={"Content-Type": "image/jpeg"}).json()
    assert second["photo_id"] != first["photo_id"]
    # La foto anterior se borra al reemplazarla.
    assert ana.get(f"{url}/photos/{first['photo_id']}").status_code == 404

    assert ana.delete(photo_url).json()["photo_id"] is None
    assert ana.get(f"{url}/photos/{second['photo_id']}").status_code == 404


@pytest.mark.parametrize(
    ("content", "content_type", "status"),
    [
        (b"<svg></svg>", "image/svg+xml", 415),
        (b"no es una foto", "image/jpeg", 415),
        (b"\xff\xd8\xff" + b"0" * (2 * 1024 * 1024), "image/jpeg", 413),
    ],
)
def test_rejects_bad_photos(ana, url, content, content_type, status):
    product = add_product(ana, url)
    response = ana.put(
        f"{url}/products/{product['id']}/photo",
        content=content,
        headers={"Content-Type": content_type},
    )
    assert response.status_code == status
