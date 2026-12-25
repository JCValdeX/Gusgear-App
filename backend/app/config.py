from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    public_url: str = "http://localhost:5173"
    cookie_secure: bool = True
    session_days: int = 30
    invitation_days: int = 7
    # Leer menús con IA: "gemini" (gratis para empezar) o "claude" (Haiku, de pago).
    menu_ai: Literal["gemini", "claude"] = "gemini"
    gemini_api_key: str = ""
    # El "lite" tarda 1-2 segundos; el Flash normal tardaba más de 30.
    gemini_model: str = "gemini-flash-lite-latest"
    # Vacío en tu computadora: se usa la sesión de `ant auth login`.
    anthropic_api_key: str = ""
    # Correos (invitaciones). Vacíos: no se manda nada y se comparte el enlace a mano.
    smtp_host: str = "smtp.gmail.com"
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    mail_from_name: str = "Gusgear"
    # Producción: carpeta con la página ya compilada; el servidor la entrega junto con la API.
    # Vacío en tu computadora, donde la página la sirve Vite.
    frontend_dir: str = ""
    # Encabezado donde el intermediario (Fly, Cloudflare) pone la dirección real de quien se
    # conecta: "fly-client-ip" o "cf-connecting-ip". Vacío: se usa la conexión directa.
    # Solo se confía en él si la app NO es accesible sin pasar por ese intermediario.
    client_ip_header: str = ""

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, value: str) -> str:
        """Neon y otros dan "postgresql://...": se indica el controlador que usa la app."""
        for prefix in ("postgresql://", "postgres://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value.removeprefix(prefix)
        return value

    @field_validator("public_url")
    @classmethod
    def strip_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")


settings = Settings()
