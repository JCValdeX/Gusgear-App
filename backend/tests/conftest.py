import os

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://gusgear:gusgear@localhost:5432/gusgear_test"
)
os.environ["PUBLIC_URL"] = "http://app.test"
os.environ["COOKIE_SECURE"] = "true"
# Las pruebas nunca mandan correos de verdad.
os.environ["SMTP_USER"] = ""
os.environ["SMTP_PASSWORD"] = ""

import pytest  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from alembic import command  # noqa: E402
from app import mailer  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base, Business, Membership, Role, User  # noqa: E402
from app.security import LIMITERS, hash_password  # noqa: E402

PASSWORD = "una-clave-larga"
PASSWORD_HASH = hash_password(PASSWORD)


@pytest.fixture(scope="session", autouse=True)
def database():
    if not engine.url.database.endswith("_test"):
        pytest.exit("Los tests borran todo: usa una base de datos cuyo nombre termine en _test")
    with engine.begin() as connection:
        connection.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    config = Config("alembic.ini")
    config.attributes["configure_logger"] = False
    command.upgrade(config, "head")


@pytest.fixture(autouse=True)
def clean_state():
    yield
    for limiter in LIMITERS:
        limiter.clear()
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def new_client():
    return lambda: TestClient(app, base_url="https://app.test")


@pytest.fixture
def client(new_client):
    return new_client()


@pytest.fixture
def outbox(monkeypatch):
    """Guarda los correos en una lista en vez de mandarlos."""
    sent = []

    def fake_send(to, subject, text, html):
        sent.append({"to": to, "subject": subject, "text": text, "html": html})
        return True

    monkeypatch.setattr(mailer, "send_email", fake_send)
    return sent


@pytest.fixture
def add_user(db):
    def add(email: str, *, admin: bool = False) -> User:
        user = User(
            email=email,
            name=email.split("@")[0].title(),
            password_hash=PASSWORD_HASH,
            is_platform_admin=admin,
        )
        db.add(user)
        db.commit()
        return user

    return add


@pytest.fixture
def add_business(db):
    def add(name: str, members: dict[User, Role]) -> Business:
        business = Business(name=name, slug=name.lower().replace(" ", "-"))
        business.memberships = [
            Membership(user_id=user.id, role=role) for user, role in members.items()
        ]
        db.add(business)
        db.commit()
        return business

    return add


@pytest.fixture
def login(new_client):
    def do_login(email: str) -> TestClient:
        client = new_client()
        response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
        assert response.status_code == 200, response.text
        return client

    return do_login
