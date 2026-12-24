"""Menú del negocio: categorías, productos y sus fotos."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import Db
from app.deps import BusinessAccess, ManagerAccess, StaffAccess, within_daily_limit
from app.menu_reader import MenuReadError, read_menu
from app.models import Category, Product, ProductPhoto
from app.schemas import (
    CategoryIn,
    CategoryOrderIn,
    CategoryOut,
    DetectedProduct,
    MenuImportIn,
    MenuImportOut,
    ProductIn,
    ProductOut,
)
from app.security import menu_read_limiter

router = APIRouter(prefix="/api/businesses/{business_id}", tags=["menú"])

MAX_PHOTO_BYTES = 2 * 1024 * 1024
# Se revisan los primeros bytes: el tipo que manda el navegador puede mentir.
PHOTO_SIGNATURES = {
    "image/jpeg": lambda data: data.startswith(b"\xff\xd8\xff"),
    "image/png": lambda data: data.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda data: data[:4] == b"RIFF" and data[8:12] == b"WEBP",
}
MAX_MENU_BYTES = 10 * 1024 * 1024
MENU_SIGNATURES = PHOTO_SIGNATURES | {"application/pdf": lambda data: data.startswith(b"%PDF-")}


def find_category(db: Session, access: BusinessAccess, category_id: uuid.UUID) -> Category:
    category = db.scalar(
        select(Category).where(
            Category.id == category_id, Category.business_id == access.business.id
        )
    )
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Categoría no encontrada")
    return category


def find_product(db: Session, access: BusinessAccess, product_id: uuid.UUID) -> Product:
    product = db.scalar(
        select(Product).where(Product.id == product_id, Product.business_id == access.business.id)
    )
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Producto no encontrado")
    return product


def save_category(db: Session, category: Category) -> CategoryOut:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Ya tienes una categoría con ese nombre"
        ) from None
    return CategoryOut.model_validate(category)


# Categorías


@router.get("/categories")
def list_categories(access: StaffAccess, db: Db) -> list[CategoryOut]:
    categories = db.scalars(
        select(Category)
        .where(Category.business_id == access.business.id)
        .order_by(Category.position, Category.name)
    )
    return [CategoryOut.model_validate(c) for c in categories]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(data: CategoryIn, access: ManagerAccess, db: Db) -> CategoryOut:
    last = db.scalar(
        select(Category.position)
        .where(Category.business_id == access.business.id)
        .order_by(Category.position.desc())
        .limit(1)
    )
    category = Category(business_id=access.business.id, name=data.name, position=(last or 0) + 1)
    db.add(category)
    return save_category(db, category)


@router.put("/categories/{category_id}")
def rename_category(
    category_id: uuid.UUID, data: CategoryIn, access: ManagerAccess, db: Db
) -> CategoryOut:
    category = find_category(db, access, category_id)
    category.name = data.name
    return save_category(db, category)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: uuid.UUID, access: ManagerAccess, db: Db) -> None:
    db.delete(find_category(db, access, category_id))
    db.commit()


@router.put("/category-order")
def reorder_categories(data: CategoryOrderIn, access: ManagerAccess, db: Db) -> list[CategoryOut]:
    categories = {
        c.id: c
        for c in db.scalars(select(Category).where(Category.business_id == access.business.id))
    }
    if len(data.ids) != len(categories) or set(data.ids) != set(categories):
        raise HTTPException(status.HTTP_409_CONFLICT, "Las categorías cambiaron. Recarga la página")
    for position, category_id in enumerate(data.ids):
        categories[category_id].position = position
    db.commit()
    return [CategoryOut.model_validate(categories[i]) for i in data.ids]


# Productos


def apply_product(db: Session, access: BusinessAccess, product: Product, data: ProductIn) -> None:
    if data.category_id is not None:
        find_category(db, access, data.category_id)
    product.name = data.name
    product.description = data.description
    product.price_cents = data.price_cents
    product.category_id = data.category_id
    product.is_available = data.is_available


@router.get("/products")
def list_products(access: StaffAccess, db: Db) -> list[ProductOut]:
    products = db.scalars(
        select(Product).where(Product.business_id == access.business.id).order_by(Product.name)
    )
    return [ProductOut.model_validate(p) for p in products]


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(data: ProductIn, access: ManagerAccess, db: Db) -> ProductOut:
    product = Product(business_id=access.business.id)
    apply_product(db, access, product, data)
    db.add(product)
    db.commit()
    return ProductOut.model_validate(product)


@router.put("/products/{product_id}")
def update_product(
    product_id: uuid.UUID, data: ProductIn, access: ManagerAccess, db: Db
) -> ProductOut:
    product = find_product(db, access, product_id)
    apply_product(db, access, product, data)
    db.commit()
    return ProductOut.model_validate(product)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: uuid.UUID, access: ManagerAccess, db: Db) -> None:
    product = find_product(db, access, product_id)
    photo_id = product.photo_id
    db.delete(product)
    if photo_id:
        db.delete(db.get(ProductPhoto, photo_id))
    db.commit()


# Fotos


async def read_upload(
    request: Request, signatures: dict, max_bytes: int, wrong_type: str, too_big: str
) -> tuple[bytes, str]:
    content_type = request.headers.get("content-type", "").split(";")[0].strip()
    if content_type not in signatures:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, wrong_type)
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > max_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, too_big)
    if not signatures[content_type](bytes(data)):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, wrong_type)
    return bytes(data), content_type


async def read_photo(request: Request) -> tuple[bytes, str]:
    return await read_upload(
        request,
        PHOTO_SIGNATURES,
        MAX_PHOTO_BYTES,
        "La foto debe ser JPG, PNG o WEBP",
        "La foto pesa demasiado: máximo 2 MB",
    )


async def read_menu_file(request: Request) -> tuple[bytes, str]:
    return await read_upload(
        request,
        MENU_SIGNATURES,
        MAX_MENU_BYTES,
        "El archivo debe ser una foto JPG, PNG o WEBP, o un PDF",
        "El archivo pesa demasiado: máximo 10 MB",
    )


def replace_photo(db: Session, product: Product, photo: ProductPhoto | None) -> None:
    old_id = product.photo_id
    product.photo_id = photo.id if photo else None
    db.flush()
    if old_id:
        db.delete(db.get(ProductPhoto, old_id))


@router.put("/products/{product_id}/photo")
def upload_photo(
    product_id: uuid.UUID,
    access: ManagerAccess,
    db: Db,
    # Después del permiso: quien no pertenece al negocio no debe poder subir nada.
    photo: Annotated[tuple[bytes, str], Depends(read_photo)],
) -> ProductOut:
    product = find_product(db, access, product_id)
    content, content_type = photo
    new_photo = ProductPhoto(
        business_id=access.business.id, content=content, content_type=content_type
    )
    db.add(new_photo)
    db.flush()
    replace_photo(db, product, new_photo)
    db.commit()
    return ProductOut.model_validate(product)


@router.delete("/products/{product_id}/photo")
def delete_photo(product_id: uuid.UUID, access: ManagerAccess, db: Db) -> ProductOut:
    product = find_product(db, access, product_id)
    replace_photo(db, product, None)
    db.commit()
    return ProductOut.model_validate(product)


@router.get("/photos/{photo_id}", response_class=Response)
def get_photo(photo_id: uuid.UUID, access: StaffAccess, db: Db) -> Response:
    photo = db.scalar(
        select(ProductPhoto).where(
            ProductPhoto.id == photo_id, ProductPhoto.business_id == access.business.id
        )
    )
    if photo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Foto no encontrada")
    # Cada foto nueva tiene otro id, así que el navegador puede guardarla sin volver a pedirla.
    return Response(
        photo.content,
        media_type=photo.content_type,
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


# Subir menú con foto o PDF


@router.post("/menu-import/read")
async def read_menu_upload(
    access: ManagerAccess,
    # Después del permiso, igual que las fotos.
    upload: Annotated[tuple[bytes, str], Depends(read_menu_file)],
) -> list[DetectedProduct]:
    within_daily_limit(
        menu_read_limiter,
        access,
        "Ya se leyeron muchos menús hoy. Vuelve a intentar mañana o agrega los productos a mano",
    )
    try:
        return await run_in_threadpool(read_menu, *upload)
    except MenuReadError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)) from None


@router.post("/menu-import", status_code=status.HTTP_201_CREATED)
def import_menu(data: MenuImportIn, access: ManagerAccess, db: Db) -> MenuImportOut:
    """Guarda de una vez lo que la persona revisó; crea las categorías que falten."""
    categories = {
        c.name.casefold(): c
        for c in db.scalars(select(Category).where(Category.business_id == access.business.id))
    }
    position = max((c.position for c in categories.values()), default=0)
    for item in data.products:
        category = None
        if item.category:
            category = categories.get(item.category.casefold())
            if category is None:
                position += 1
                category = Category(
                    id=uuid.uuid4(),
                    business_id=access.business.id,
                    name=item.category,
                    position=position,
                )
                db.add(category)
                categories[item.category.casefold()] = category
        db.add(
            Product(
                business_id=access.business.id,
                category_id=category.id if category else None,
                name=item.name,
                description=item.description,
                price_cents=item.price_cents,
            )
        )
    db.commit()
    return MenuImportOut(created=len(data.products))
