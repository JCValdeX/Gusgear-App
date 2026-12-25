"""Lo que solo se usa en producción: la página servida por el servidor y la dirección real
detrás del intermediario."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.frontend import serve_frontend
from tests.conftest import PASSWORD


@pytest.fixture
def site(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<p>la app</p>")
    (tmp_path / "assets" / "app-123.js").write_text("console.log(1)")
    (tmp_path / "favicon.ico").write_bytes(b"ico")
    (tmp_path.parent / "secreto.txt").write_text("no")
    app = FastAPI()

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    serve_frontend(app, tmp_path)
    return TestClient(app)


def test_screens_get_the_page_without_cache(site):
    for path in ("/", "/negocios/123/caja", "/invitacion"):
        response = site.get(path)
        assert response.text == "<p>la app</p>"
        assert response.headers["cache-control"] == "no-cache"


def test_versioned_files_are_cached_for_good(site):
    response = site.get("/assets/app-123.js")
    assert response.text == "console.log(1)"
    assert "immutable" in response.headers["cache-control"]
    assert site.get("/favicon.ico").content == b"ico"


def test_api_is_not_hidden_by_the_page(site):
    assert site.get("/api/health").json() == {"status": "ok"}
    assert site.get("/api/no-existe").status_code == 404


def test_cannot_read_files_outside_the_folder(site):
    for path in ("/../secreto.txt", "/%2e%2e/secreto.txt", "/assets/../../secreto.txt"):
        assert "no" != site.get(path).text


def test_absurd_paths_get_the_page_instead_of_an_error(site):
    # Robots de internet mandan rutas así; antes provocaban un error 500.
    for path in ("/" + "a" * 5000, "/dev/%00x"):
        response = site.get(path)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-cache"


def test_neon_address_uses_the_app_driver():
    neon = "postgresql://ana:clave@ep-algo.us-east-1.aws.neon.tech/neondb?sslmode=require"
    assert Settings(database_url=neon).database_url.startswith("postgresql+psycopg://ana:")
    assert Settings(database_url="postgres://a@b/c").database_url == "postgresql+psycopg://a@b/c"


def test_login_limit_uses_the_real_address_behind_the_proxy(add_user, client, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "client_ip_header", "fly-client-ip")
    add_user("ana@test.com")
    bad = {"email": "ana@test.com", "password": "x"}
    for _ in range(10):
        client.post("/api/auth/login", json=bad, headers={"fly-client-ip": "1.1.1.1"})
    good = {"email": "ana@test.com", "password": PASSWORD}
    blocked = client.post("/api/auth/login", json=good, headers={"fly-client-ip": "1.1.1.1"})
    assert blocked.status_code == 429
    # Otra persona (otra dirección real) no queda bloqueada por la primera.
    other = client.post("/api/auth/login", json=good, headers={"fly-client-ip": "2.2.2.2"})
    assert other.status_code == 200


def test_only_one_password_check_runs_at_once(monkeypatch):
    """Muchas revisiones a la vez: nunca más de las permitidas, para no agotar la memoria."""
    import threading
    import time

    from app import security

    running, peak = 0, 0
    lock = threading.Lock()
    real_verify = security.password_hasher.verify

    def slow_verify(*args):
        nonlocal running, peak
        with lock:
            running += 1
            peak = max(peak, running)
        time.sleep(0.05)
        with lock:
            running -= 1
        return real_verify(*args)

    monkeypatch.setattr(security.password_hasher, "verify", slow_verify)
    threads = [
        threading.Thread(target=security.verify_password, args=("x", None)) for _ in range(8)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert peak == security.PASSWORD_CHECKS_AT_ONCE
