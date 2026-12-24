from types import SimpleNamespace

import pytest
from google.genai import errors as genai_errors

from app import menu_reader
from app.config import settings
from app.menu_reader import MenuReadError, read_menu
from app.models import Role
from app.routers import menu
from app.schemas import DetectedProduct

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 100
PDF = b"%PDF-1.7\n" + b"0" * 100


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
def fake_reader(monkeypatch):
    """Evita llamar a la IA en las pruebas: guarda lo que recibió y devuelve un producto."""
    calls = []

    def fake(content, media_type):
        calls.append((content, media_type))
        return [DetectedProduct(name="Gringa", category="Tacos", price_cents=6500, description="")]

    monkeypatch.setattr(menu, "read_menu", fake)
    return calls


def test_read_photo_or_pdf(ana, url, fake_reader):
    for body, kind in ((JPEG, "image/jpeg"), (PDF, "application/pdf")):
        response = ana.post(f"{url}/menu-import/read", content=body, headers={"content-type": kind})
        assert response.status_code == 200, response.text
        assert response.json()[0]["name"] == "Gringa"
    assert fake_reader == [(JPEG, "image/jpeg"), (PDF, "application/pdf")]


def test_read_rejects_bad_files(ana, url, fake_reader, monkeypatch):
    post = lambda body, kind: ana.post(  # noqa: E731
        f"{url}/menu-import/read", content=body, headers={"content-type": kind}
    )
    assert post(b"hola", "text/plain").status_code == 415
    assert post(b"no soy pdf", "application/pdf").status_code == 415
    monkeypatch.setattr(menu, "MAX_MENU_BYTES", 50)
    assert post(PDF, "application/pdf").status_code == 413
    assert fake_reader == []


def test_read_error_is_shown_to_person(ana, url, monkeypatch):
    def fail(content, media_type):
        raise MenuReadError("No pudimos leer tu menú.")

    monkeypatch.setattr(menu, "read_menu", fail)
    response = ana.post(
        f"{url}/menu-import/read", content=JPEG, headers={"content-type": "image/jpeg"}
    )
    assert response.status_code == 422
    assert response.json()["detail"] == "No pudimos leer tu menú."


def test_import_creates_products_and_missing_categories(ana, url):
    tacos = ana.post(f"{url}/categories", json={"name": "Tacos"}).json()
    response = ana.post(
        f"{url}/menu-import",
        json={
            "products": [
                {"name": "Taco al pastor", "category": "tacos", "price_cents": 2500},
                {"name": "Horchata", "category": "Bebidas", "price_cents": 3000},
                {"name": "Jamaica", "category": "Bebidas", "price_cents": 3000},
                {"name": "Salsa extra", "price_cents": 0, "description": "Roja o verde"},
            ]
        },
    )
    assert response.status_code == 201, response.text
    assert response.json() == {"created": 4}

    categories = ana.get(f"{url}/categories").json()
    assert [c["name"] for c in categories] == ["Tacos", "Bebidas"]
    bebidas = categories[1]["id"]
    products = {p["name"]: p for p in ana.get(f"{url}/products").json()}
    assert products["Taco al pastor"]["category_id"] == tacos["id"]
    assert products["Horchata"]["category_id"] == bebidas
    assert products["Jamaica"]["category_id"] == bebidas
    assert products["Salsa extra"]["category_id"] is None
    assert products["Salsa extra"]["description"] == "Roja o verde"


def test_import_is_all_or_nothing(ana, url):
    response = ana.post(
        f"{url}/menu-import",
        json={"products": [{"name": "Taco", "price_cents": 2500}, {"name": "", "price_cents": 1}]},
    )
    assert response.status_code == 422
    assert ana.get(f"{url}/products").json() == []
    assert ana.post(f"{url}/menu-import", json={"products": []}).status_code == 422


def test_cashier_cannot_read_or_import(tacos, url, login, fake_reader):
    caja = login("caja@test.com")
    response = caja.post(
        f"{url}/menu-import/read", content=JPEG, headers={"content-type": "image/jpeg"}
    )
    assert response.status_code == 403
    assert fake_reader == []


PRODUCTS = [
    menu_reader._Product(name=" Taco al pastor ", category="Tacos", price=25.5, description=""),
    menu_reader._Product(
        name="GRINGA  DE PASTOR", category="TACOS", price=None, description="Con queso"
    ),
    menu_reader._Product(name="   ", category="Tacos", price=10, description=""),
    menu_reader._Product(name="Agua", category="Bebidas", price=-3, description=""),
]


def use_gemini(monkeypatch, parsed=None, error=None, key="clave-de-prueba", finish_reason="STOP"):
    sent = {}

    def generate_content(**kwargs):
        sent.update(kwargs)
        if error:
            raise error
        return SimpleNamespace(
            parsed=parsed, candidates=[SimpleNamespace(finish_reason=finish_reason)]
        )

    client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    monkeypatch.setattr(settings, "menu_ai", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", key)
    monkeypatch.setattr(menu_reader.genai, "Client", lambda api_key: client)
    return sent


def use_claude(monkeypatch, stop_reason="end_turn", products=None, error=None):
    reading = None if products is None else menu_reader._Reading(products=products)

    def parse(**kwargs):
        if error:
            raise error
        return SimpleNamespace(stop_reason=stop_reason, parsed_output=reading)

    client = SimpleNamespace(messages=SimpleNamespace(parse=parse))
    monkeypatch.setattr(settings, "menu_ai", "claude")
    monkeypatch.setattr(menu_reader, "_claude_client", lambda: client)


EXPECTED = [("Taco al pastor", 2550), ("Gringa de pastor", None), ("Agua", None)]


def test_gemini_reads_menu(monkeypatch):
    sent = use_gemini(monkeypatch, parsed=menu_reader._Reading(products=PRODUCTS))
    result = read_menu(PDF, "application/pdf")
    assert [(p.name, p.price_cents) for p in result] == EXPECTED
    assert [p.category for p in result] == ["Tacos", "Tacos", "Bebidas"]
    assert sent["model"] == settings.gemini_model
    assert sent["contents"][0].inline_data.mime_type == "application/pdf"


def test_claude_reads_menu(monkeypatch):
    use_claude(monkeypatch, products=PRODUCTS)
    assert [(p.name, p.price_cents) for p in read_menu(JPEG, "image/jpeg")] == EXPECTED


@pytest.mark.parametrize(
    ("setup", "message"),
    [
        (lambda m: use_gemini(m, parsed=menu_reader._Reading(products=[])), "No encontramos"),
        (lambda m: use_gemini(m, parsed=None), menu_reader.UNCLEAR),
        (lambda m: use_gemini(m, key=""), menu_reader.DOWN),
        (
            lambda m: use_gemini(m, error=genai_errors.ClientError(429, {"error": {}})),
            menu_reader.BUSY,
        ),
        (
            lambda m: use_gemini(m, error=genai_errors.ClientError(400, {"error": {}})),
            menu_reader.DOWN,
        ),
        (lambda m: use_gemini(m, finish_reason="MAX_TOKENS"), menu_reader.TOO_LONG),
        (lambda m: use_gemini(m, error=RuntimeError("se cerró la conexión")), menu_reader.DOWN),
        (
            lambda m: use_gemini(m, error=genai_errors.ServerError(503, {"error": {}})),
            menu_reader.DOWN,
        ),
        (lambda m: use_claude(m, products=[]), "No encontramos"),
        (lambda m: use_claude(m, stop_reason="max_tokens"), menu_reader.TOO_LONG),
        (lambda m: use_claude(m, stop_reason="refusal"), menu_reader.UNCLEAR),
    ],
)
def test_reader_fails_with_friendly_message(monkeypatch, setup, message):
    setup(monkeypatch)
    with pytest.raises(MenuReadError, match=message):
        read_menu(JPEG, "image/jpeg")


def test_menu_reads_have_a_daily_limit(ana, url, fake_reader, monkeypatch):
    from app.security import menu_read_limiter

    monkeypatch.setattr(menu_read_limiter, "max_attempts", 1)
    read = lambda: ana.post(  # noqa: E731
        f"{url}/menu-import/read", content=JPEG, headers={"content-type": "image/jpeg"}
    )
    assert read().status_code == 200
    assert read().status_code == 429
    assert len(fake_reader) == 1
