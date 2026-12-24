from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.deps import SESSION_COOKIE
from app.models import UserSession
from tests.conftest import PASSWORD


def test_login_sets_protected_cookie_and_ignores_email_case(add_user, client):
    add_user("ana@test.com")
    response = client.post("/api/auth/login", json={"email": "Ana@Test.com", "password": PASSWORD})
    assert response.status_code == 200
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "secure" in cookie and "samesite=lax" in cookie
    assert client.get("/api/auth/me").json()["email"] == "ana@test.com"


def test_wrong_password_and_unknown_email_look_the_same(add_user, client):
    add_user("ana@test.com")
    wrong = client.post("/api/auth/login", json={"email": "ana@test.com", "password": "x"})
    unknown = client.post("/api/auth/login", json={"email": "nadie@test.com", "password": "x"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_login_is_blocked_after_ten_failures(add_user, client):
    add_user("ana@test.com")
    for _ in range(10):
        client.post("/api/auth/login", json={"email": "ana@test.com", "password": "x"})
    response = client.post("/api/auth/login", json={"email": "ana@test.com", "password": PASSWORD})
    assert response.status_code == 429


def test_logout_invalidates_the_session_on_the_server(add_user, login, new_client):
    add_user("ana@test.com")
    client = login("ana@test.com")
    stolen = client.cookies[SESSION_COOKIE]
    assert client.post("/api/auth/logout").status_code == 204

    other = new_client()
    other.cookies.set(SESSION_COOKIE, stolen)
    assert other.get("/api/auth/me").status_code == 401


def test_expired_session_is_rejected(add_user, login, db):
    add_user("ana@test.com")
    client = login("ana@test.com")
    db.scalar(select(UserSession)).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.get("/api/auth/me").status_code == 401


def test_changes_from_other_sites_are_rejected(add_user, client):
    add_user("ana@test.com")
    data = {"email": "ana@test.com", "password": PASSWORD}
    evil = client.post("/api/auth/login", json=data, headers={"origin": "https://malo.test"})
    own = client.post("/api/auth/login", json=data, headers={"origin": "http://app.test"})
    assert (evil.status_code, own.status_code) == (403, 200)


def test_many_computers_cannot_guess_one_account(add_user, client):
    """Cada computadora tiene 10 intentos, pero la cuenta tiene 50 en total."""
    from app.security import login_limiter

    add_user("ana@test.com")
    for _ in range(5):
        login_limiter.clear()  # como si llegara de otra computadora
        for _ in range(10):
            client.post("/api/auth/login", json={"email": "ana@test.com", "password": "x"})
    login_limiter.clear()
    response = client.post("/api/auth/login", json={"email": "ana@test.com", "password": PASSWORD})
    assert response.status_code == 429


def test_right_password_starts_the_count_again(add_user, client):
    add_user("ana@test.com")
    for _ in range(9):
        client.post("/api/auth/login", json={"email": "ana@test.com", "password": "x"})
    ok = client.post("/api/auth/login", json={"email": "ana@test.com", "password": PASSWORD})
    assert ok.status_code == 200
    for _ in range(9):
        client.post("/api/auth/login", json={"email": "ana@test.com", "password": "x"})
    again = client.post("/api/auth/login", json={"email": "ana@test.com", "password": PASSWORD})
    assert again.status_code == 200


def test_attempts_at_the_same_time_respect_the_limit():
    """Muchas peticiones a la vez: solo pasan tantas como permite el límite."""
    import threading

    from app.security import AttemptLimiter

    limiter = AttemptLimiter(max_attempts=10, window_seconds=60)
    allowed = []
    start = threading.Barrier(50)

    def attempt():
        start.wait()
        allowed.append(limiter.hit("1.2.3.4|ana@test.com"))

    threads = [threading.Thread(target=attempt) for _ in range(50)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert allowed.count(True) == 10
