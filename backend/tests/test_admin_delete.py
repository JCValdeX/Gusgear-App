from sqlalchemy import func, select

from app.models import Business, CashSession, Membership, Order, Product, Role, User


def test_admin_deletes_business_and_all_its_data(add_user, add_business, login, db):
    add_user("admin@test.com", admin=True)
    ana = add_user("ana@test.com")
    tacos = add_business("Tacos Ana", {ana: Role.owner})
    cafe = add_business("Café Beto", {add_user("beto@test.com"): Role.owner})
    owner = login("ana@test.com")
    url = f"/api/businesses/{tacos.id}"
    product = owner.post(f"{url}/products", json={"name": "Taco", "price_cents": 2500}).json()
    owner.post(f"{url}/register/open", json={"opening_cash_cents": 0})
    items = [{"product_id": product["id"], "quantity": 1}]
    owner.post(f"{url}/orders", json={"kind": "here", "items": items})
    owner.post(f"{url}/invitations", json={"email": "caja@test.com", "role": "cashier"})

    tacos_id, cafe_id = tacos.id, cafe.id
    admin = login("admin@test.com")
    assert admin.delete(f"/api/admin/businesses/{tacos_id}").status_code == 204

    db.expire_all()
    assert db.get(Business, tacos_id) is None
    for model in (Product, Order, CashSession, Membership):
        count = db.scalar(
            select(func.count()).select_from(model).where(model.business_id == tacos_id)
        )
        assert count == 0, model
    # La cuenta de Ana sigue y el otro negocio no se toca.
    assert db.scalar(select(User).where(User.email == "ana@test.com")) is not None
    assert db.get(Business, cafe_id) is not None
    assert owner.get(url).status_code == 404
    assert admin.delete(f"/api/admin/businesses/{tacos_id}").status_code == 404


def test_admin_cancels_owner_invitation(add_user, login):
    add_user("admin@test.com", admin=True)
    admin = login("admin@test.com")
    created = admin.post(
        "/api/admin/businesses", json={"name": "Café Eva", "owner_email": "eva@test.com"}
    ).json()
    business_id, invitation_id = created["business"]["id"], created["invitation"]["id"]
    url = f"/api/admin/businesses/{business_id}/invitations/{invitation_id}"
    assert admin.delete(url).status_code == 204
    assert admin.delete(url).status_code == 404
    [business] = admin.get("/api/admin/businesses").json()
    assert business["pending_owner_invitations"] == []


def test_only_admins_can_delete(add_user, add_business, login):
    ana = add_user("ana@test.com")
    tacos = add_business("Tacos Ana", {ana: Role.owner})
    owner = login("ana@test.com")
    assert owner.delete(f"/api/admin/businesses/{tacos.id}").status_code == 403
