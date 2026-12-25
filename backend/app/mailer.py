"""Envío de correos. Por ahora con un Gmail; con dominio propio solo cambian los datos de .env."""

import logging
import smtplib
from email.message import EmailMessage
from email.utils import formataddr
from html import escape
from pathlib import Path

from app.config import settings
from app.models import Role
from app.schemas import InvitationCreated

log = logging.getLogger(__name__)

# El logo va pegado dentro del correo (no como enlace), así se ve aunque la app no esté publicada.
LOGO = (Path(__file__).parent / "assets" / "logo.png").read_bytes()
LOGO_ID = "logo-gusgear@gusgear"

ROLE_NAMES = {Role.owner: "dueño", Role.manager: "encargado", Role.cashier: "cajero"}


def send_email(to: str, subject: str, text: str, html: str) -> bool:
    """Manda el correo. Devuelve False si no se pudo, sin romper lo que se estaba haciendo."""
    if not (settings.smtp_user and settings.smtp_password):
        return False
    message = EmailMessage()
    message["From"] = formataddr((settings.mail_from_name, settings.smtp_user))
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    message.add_alternative(html, subtype="html")
    html_part = message.get_payload()[1]
    html_part.add_related(LOGO, "image", "png", cid=f"<{LOGO_ID}>", filename="gusgear.png")
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    except (smtplib.SMTPException, OSError):
        # Sin la clave en el registro: solo el tipo de error y a quién iba.
        log.exception("No se pudo mandar el correo a %s", to)
        return False
    return True


def layout(body: str) -> str:
    """El marco de todos los correos: fondo, tarjeta y logo. body va dentro de la tarjeta."""
    return f"""\
<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f7f3ea;
             font-family:Arial,Helvetica,sans-serif;color:#2b2118">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
             style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px">
        <tr><td>
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px">
            <tr>
              <td style="padding-right:12px">
                <img src="cid:{LOGO_ID}" width="44" height="44" alt=""
                     style="display:block;border-radius:10px">
              </td>
              <td style="font-size:22px;font-weight:bold;color:#1e4a28">Gusgear</td>
            </tr>
          </table>
{body}        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
"""


def send_invitation(
    invitation: InvitationCreated, business_name: str, invited_by: str | None
) -> InvitationCreated:
    """Manda la invitación por correo y dice si llegó al servidor de correo."""
    role = ROLE_NAMES[invitation.role]
    greeting = f"Hola, {invitation.name.split()[0]}:" if invitation.name else "Hola:"
    who = f"{invited_by} te invitó" if invited_by else "Te invitaron"
    days = settings.invitation_days
    subject = f"Te invitaron a {business_name} en Gusgear"
    text = (
        f"{greeting}\n\n"
        f"{who} a entrar a {business_name} en Gusgear como {role}.\n\n"
        f"Abre este enlace para aceptar:\n{invitation.invite_url}\n\n"
        f"El enlace sirve una sola vez y vence en {days} días.\n"
        "Si no esperabas este correo, puedes ignorarlo."
    )
    html = layout(f"""\
          <p style="margin:0 0 12px;font-size:16px">{escape(greeting)}</p>
          <p style="margin:0 0 24px;font-size:16px;line-height:1.5">
            {escape(who)} a entrar a <strong>{escape(business_name)}</strong> como
            <strong>{role}</strong>.
          </p>
          <p style="margin:0 0 24px">
            <a href="{escape(invitation.invite_url)}"
               style="display:inline-block;background:#1e4a28;color:#ffffff;text-decoration:none;
                      font-weight:bold;font-size:16px;padding:14px 28px;border-radius:12px">
              Aceptar invitación
            </a>
          </p>
          <p style="margin:0 0 8px;font-size:14px;color:#6b5e52">
            El enlace sirve una sola vez y vence en {days} días.
          </p>
          <p style="margin:0;font-size:14px;color:#6b5e52">
            Si no esperabas este correo, puedes ignorarlo.
          </p>
""")
    sent = send_email(invitation.email, subject, text, html)
    return invitation.model_copy(update={"email_sent": sent})


def send_invitation_code(email: str, business_name: str, code: str, minutes: int) -> bool:
    """Manda el código para crear la cuenta. Devuelve si llegó al servidor de correo."""
    subject = f"Tu código para entrar a {business_name}: {code}"
    text = (
        f"Tu código para crear tu cuenta en Gusgear es:\n\n{code}\n\n"
        f"Vence en {minutes} minutos.\n"
        "Si no estás creando una cuenta, ignora este correo: nadie puede entrar sin este código."
    )
    html = layout(f"""\
          <p style="margin:0 0 16px;font-size:16px;line-height:1.5">
            Tu código para crear tu cuenta y entrar a <strong>{escape(business_name)}</strong>:
          </p>
          <p style="margin:0 0 24px;font-size:32px;font-weight:bold;letter-spacing:8px;
                    color:#1e4a28">{code}</p>
          <p style="margin:0 0 8px;font-size:14px;color:#6b5e52">Vence en {minutes} minutos.</p>
          <p style="margin:0;font-size:14px;color:#6b5e52">
            Si no estás creando una cuenta, ignora este correo: nadie puede entrar sin este código.
          </p>
""")
    return send_email(email, subject, text, html)


def send_password_code(email: str, name: str, code: str, minutes: int) -> bool:
    """Manda el código para poner una contraseña nueva. Devuelve si llegó al servidor de correo."""
    greeting = f"Hola, {name.split()[0]}:" if name.strip() else "Hola:"
    subject = f"Tu código para cambiar tu contraseña de Gusgear: {code}"
    text = (
        f"{greeting}\n\n"
        f"Tu código para poner una contraseña nueva en Gusgear es:\n\n{code}\n\n"
        f"Vence en {minutes} minutos.\n"
        "Si no lo pediste, ignora este correo: tu contraseña no cambia sin este código."
    )
    html = layout(f"""\
          <p style="margin:0 0 12px;font-size:16px">{escape(greeting)}</p>
          <p style="margin:0 0 16px;font-size:16px;line-height:1.5">
            Tu código para poner una contraseña nueva:
          </p>
          <p style="margin:0 0 24px;font-size:32px;font-weight:bold;letter-spacing:8px;
                    color:#1e4a28">{code}</p>
          <p style="margin:0 0 8px;font-size:14px;color:#6b5e52">Vence en {minutes} minutos.</p>
          <p style="margin:0;font-size:14px;color:#6b5e52">
            Si no lo pediste, ignora este correo: tu contraseña no cambia sin este código.
          </p>
""")
    return send_email(email, subject, text, html)


def send_password_changed(email: str, name: str) -> bool:
    """Avisa que la contraseña cambió, por si no fue la persona."""
    greeting = f"Hola, {name.split()[0]}:" if name.strip() else "Hola:"
    subject = "Tu contraseña de Gusgear cambió"
    text = (
        f"{greeting}\n\n"
        "Tu contraseña de Gusgear se acaba de cambiar y se cerraron tus sesiones en los "
        "demás aparatos.\n\n"
        'Si no fuiste tú, entra a Gusgear, elige "¿Olvidaste tu contraseña?" para poner '
        "una nueva, y avisa al dueño de tu negocio."
    )
    html = layout(f"""\
          <p style="margin:0 0 12px;font-size:16px">{escape(greeting)}</p>
          <p style="margin:0 0 16px;font-size:16px;line-height:1.5">
            Tu contraseña de Gusgear se acaba de cambiar y se cerraron tus sesiones en los
            demás aparatos.
          </p>
          <p style="margin:0;font-size:14px;color:#6b5e52">
            Si no fuiste tú, entra a Gusgear, elige <strong>¿Olvidaste tu contraseña?</strong>
            para poner una nueva, y avisa al dueño de tu negocio.
          </p>
""")
    return send_email(email, subject, text, html)
