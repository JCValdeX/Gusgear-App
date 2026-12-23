"""Lee una foto o PDF de un menú con Claude y devuelve los productos que encontró."""

import base64
import logging
from decimal import Decimal

import anthropic
from pydantic import BaseModel

from app.config import settings
from app.schemas import DetectedProduct

log = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"

INSTRUCTIONS = """\
Eres parte de una app para negocios de comida en México. Te dan la foto o el PDF \
del menú de un negocio. Escribe cada platillo o bebida que se vende, tal como \
aparece en el menú:

- name: el nombre del producto, con mayúscula inicial (no todo en mayúsculas).
- category: la sección del menú donde aparece (por ejemplo "Tacos", "Bebidas"). \
Si el menú no tiene secciones, elige una categoría corta y obvia.
- price: el precio en pesos, como número (25.50). Si no se lee bien o no aparece, null.
- description: la descripción que trae el menú, o "" si no trae.

Si un producto tiene varios tamaños o variantes con precio distinto, escribe uno por \
cada variante, por ejemplo "Agua de horchata (chica)" y "Agua de horchata (grande)". \
No inventes productos ni precios. Si la imagen no es un menú, devuelve la lista vacía."""


class _Product(BaseModel):
    name: str
    category: str
    price: float | None
    description: str


class _Reading(BaseModel):
    products: list[_Product]


class MenuReadError(Exception):
    """El menú no se pudo leer; el mensaje es para la persona."""


def _client() -> anthropic.Anthropic:
    # Sin clave en .env, el SDK busca ANTHROPIC_API_KEY o la sesión de `ant auth login`.
    return anthropic.Anthropic(api_key=settings.anthropic_api_key or None)


def _to_cents(price: float | None) -> int | None:
    if price is None or price < 0 or price > 1_000_000:
        return None
    return int((Decimal(str(price)) * 100).quantize(Decimal(1)))


def read_menu(content: bytes, media_type: str) -> list[DetectedProduct]:
    data = base64.standard_b64encode(content).decode()
    kind = "document" if media_type == "application/pdf" else "image"
    try:
        response = _client().beta.messages.parse(
            model=MODEL,
            max_tokens=16000,
            output_config={"effort": "medium"},
            # Si el modelo se niega por error, otro modelo vuelve a intentarlo.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            system=INSTRUCTIONS,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": kind,
                            "source": {"type": "base64", "media_type": media_type, "data": data},
                        },
                        {"type": "text", "text": "Escribe los productos de este menú."},
                    ],
                }
            ],
            output_format=_Reading,
        )
    except anthropic.BadRequestError as error:
        log.warning("Claude rechazó el archivo: %s", error.message)
        raise MenuReadError(
            "No pudimos abrir ese archivo. Prueba con una foto JPG o PNG."
        ) from None
    except anthropic.APIError:
        log.exception("Falló la lectura del menú")
        raise MenuReadError(
            "No pudimos leer tu menú en este momento. Intenta de nuevo en unos minutos."
        ) from None

    reading = response.parsed_output
    if response.stop_reason != "end_turn" or reading is None:
        log.warning("Lectura del menú incompleta: %s", response.stop_reason)
        raise MenuReadError(
            "No pudimos leer tu menú. Intenta con una foto más clara o con mejor luz."
        )

    products = [
        DetectedProduct(
            name=p.name.strip()[:100],
            category=p.category.strip()[:60],
            price_cents=_to_cents(p.price),
            description=p.description.strip()[:300],
        )
        for p in reading.products
        if p.name.strip()
    ]
    if not products:
        raise MenuReadError(
            "No encontramos productos. Intenta con una foto más clara o con mejor luz."
        )
    return products
