from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    public_url: str = "http://localhost:5173"
    cookie_secure: bool = True
    session_days: int = 30
    invitation_days: int = 7
    # Para leer menús con IA. Vacío en tu computadora: se usa la sesión de `ant auth login`.
    anthropic_api_key: str = ""

    @field_validator("public_url")
    @classmethod
    def strip_trailing_slash(cls, value: str) -> str:
        return value.rstrip("/")


settings = Settings()
