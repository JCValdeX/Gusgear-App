"""Tareas que se hacen desde la terminal.

uv run python -m app.cli create-admin correo@ejemplo.com "Nombre"
uv run python -m app.cli reset-password correo@ejemplo.com
"""

import argparse
import getpass
import sys

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import delete, select

from app.db import SessionLocal
from app.models import User, UserSession
from app.routers.auth import MIN_PASSWORD_LENGTH
from app.schemas import Email
from app.security import hash_password


def ask_password() -> str:
    password = getpass.getpass("Contraseña: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        sys.exit(f"La contraseña necesita al menos {MIN_PASSWORD_LENGTH} caracteres.")
    if password != getpass.getpass("Repite la contraseña: "):
        sys.exit("Las contraseñas no coinciden.")
    return password


def create_admin(email: str, name: str) -> None:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user:
            # Quien creó la cuenta pudo no ser el dueño del correo (por ejemplo, aceptando
            # una invitación ajena): contraseña nueva y fuera todas sus sesiones.
            print(
                f"{email} ya tiene cuenta. Ponle una contraseña nueva para hacerlo administrador."
            )
            user.password_hash = hash_password(ask_password())
            user.is_platform_admin = True
            db.execute(delete(UserSession).where(UserSession.user_id == user.id))
            print("Ahora es administrador. Se cerraron todas sus sesiones.")
        else:
            db.add(
                User(
                    email=email,
                    name=name,
                    password_hash=hash_password(ask_password()),
                    is_platform_admin=True,
                )
            )
            print(f"Administrador {email} creado.")
        db.commit()


def reset_password(email: str) -> None:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            sys.exit(f"No hay ninguna cuenta con {email}.")
        user.password_hash = hash_password(ask_password())
        db.execute(delete(UserSession).where(UserSession.user_id == user.id))
        db.commit()
        print("Contraseña cambiada. Se cerraron todas sus sesiones.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    admin = commands.add_parser("create-admin", help="Crea un administrador de la plataforma")
    admin.add_argument("email")
    admin.add_argument("name")
    reset = commands.add_parser("reset-password", help="Cambia la contraseña de una cuenta")
    reset.add_argument("email")
    args = parser.parse_args()

    try:
        email = TypeAdapter(Email).validate_python(args.email)
    except ValidationError:
        sys.exit("Ese correo no es válido.")
    if args.command == "create-admin":
        create_admin(email, args.name)
    else:
        reset_password(email)


if __name__ == "__main__":
    main()
