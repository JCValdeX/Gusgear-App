"""Lee una foto o PDF de un menú con IA y devuelve los productos que encontró.

Funciona con Gemini (Google) o con Claude (Anthropic); MENU_AI en .env elige cuál.
"""

import base64
import logging
from decimal import Decimal

import anthropic
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel

from app.config import settings
from app.schemas import DetectedProduct

log = logging.getLogger(__name__)

# El modelo chico y barato basta para pasar un menú a una lista.
CLAUDE_MODEL = "claude-haiku-5-5"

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
REQUEST = "Escribe los productos de este menú."

UNCLEAR = "No pudimos leer tu menú. Intenta con una foto más clara o con mejor luz."
BAD_FILE = "No pudimos abrir ese archivo. Prueba con una foto JPG o PNG."
BUSY = "Hay muchas personas subiendo menús en este momento. Espera un minuto y vuelve a intentar."
DOWN = "No pudimos leer tu menú en este momento. Intenta de nuevo en unos minutos."


class _Product(BaseModel):
    name: str
    category: str
    price: float | None
    description: str


class _Reading(BaseModel):
    products: list[_Product]


class MenuReadError(Exception):
    """El menú no se pudo leer; el mensaje es para la persona."""


def read_menu(content: bytes, media_type: str) -> list[DetectedProduct]:
    if settings.menu_ai == "claude":
        reading = _read_with_claude(content, media_type)
    else:
        reading = _read_with_gemini(content, media_type)
    products = [
        DetectedProduct(
            name=_tidy(p.name)[:100],
            category=_tidy(p.category)[:60],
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


def _tidy(text: str) -> str:
    """ "TACOS DE ASADA" → "Tacos de asada": los menús suelen venir en mayúsculas."""
    text = " ".join(text.split())
    return text.capitalize() if text.isupper() else text


def _to_cents(price: float | None) -> int | None:
    if price is None or price < 0 or price > 1_000_000:
        return None
    return int((Decimal(str(price)) * 100).quantize(Decimal(1)))


# Gemini


def _gemini_client() -> genai.Client:
    if not settings.gemini_api_key:
        log.error("Falta GEMINI_API_KEY en .env")
        raise MenuReadError(DOWN)
    return genai.Client(api_key=settings.gemini_api_key)


def _read_with_gemini(content: bytes, media_type: str) -> _Reading:
    # Hay que guardar el cliente: si se suelta, cierra la conexión a medio camino.
    client = _gemini_client()
    try:
        response = client.models.generate_content(
            model=settings.gemini_model,
            contents=[
                genai_types.Part.from_bytes(data=content, mime_type=media_type),
                REQUEST,
            ],
            config=genai_types.GenerateContentConfig(
                system_instruction=INSTRUCTIONS,
                response_mime_type="application/json",
                response_schema=_Reading,
            ),
        )
    except genai_errors.ClientError as error:
        log.warning("Gemini rechazó la petición: %s %s", error.code, error.message)
        raise MenuReadError(BUSY if error.code == 429 else BAD_FILE) from None
    except genai_errors.APIError:
        log.exception("Falló la lectura del menú con Gemini")
        raise MenuReadError(DOWN) from None

    reading = response.parsed
    if not isinstance(reading, _Reading):
        log.warning("Lectura del menú incompleta con Gemini: %s", response.candidates)
        raise MenuReadError(UNCLEAR)
    return reading


# Claude


def _claude_client() -> anthropic.Anthropic:
    # Sin clave en .env, el SDK busca ANTHROPIC_API_KEY o la sesión de `ant auth login`.
    return anthropic.Anthropic(api_key=settings.anthropic_api_key or None)


def _read_with_claude(content: bytes, media_type: str) -> _Reading:
    kind = "document" if media_type == "application/pdf" else "image"
    data = base64.standard_b64encode(content).decode()
    try:
        response = _claude_client().messages.parse(
            model=CLAUDE_MODEL,
            max_tokens=16000,
            output_config={"effort": "medium"},
            system=INSTRUCTIONS,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": kind,
                            "source": {"type": "base64", "media_type": media_type, "data": data},
                        },
                        {"type": "text", "text": REQUEST},
                    ],
                }
            ],
            output_format=_Reading,
        )
    except anthropic.RateLimitError:
        raise MenuReadError(BUSY) from None
    except anthropic.BadRequestError as error:
        log.warning("Claude rechazó el archivo: %s", error.message)
        raise MenuReadError(BAD_FILE) from None
    except anthropic.APIError:
        log.exception("Falló la lectura del menú con Claude")
        raise MenuReadError(DOWN) from None

    reading = response.parsed_output
    if response.stop_reason != "end_turn" or reading is None:
        log.warning("Lectura del menú incompleta con Claude: %s", response.stop_reason)
        raise MenuReadError(UNCLEAR)
    return reading
