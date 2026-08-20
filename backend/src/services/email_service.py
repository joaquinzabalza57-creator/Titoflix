from email.message import EmailMessage
import smtplib
from src.config import settings

class EmailService:
    """SMTP adapter; development uses the Mailpit service from Compose."""
    def send(self, recipient: str, subject: str, body: str) -> None:
        message = EmailMessage()
        message["From"] = settings.MAIL_FROM
        message["To"] = recipient
        message["Subject"] = subject
        message.set_content(body)
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as client:
            client.send_message(message)

    def send_verification(self, recipient: str, token: str) -> None:
        url = f"{settings.APP_URL.rstrip('/')}/verificar?token={token}"
        self.send(
            recipient,
            "Verifica tu cuenta Titoflix",
            f"Hola! Para verificar tu cuenta entra en {url}\n\nSi el enlace no funciona, copia este token en /verificar: {token}",
        )

    def send_reset(self, recipient: str, token: str) -> None:
        url = f"{settings.APP_URL.rstrip('/')}/restablecer?token={token}"
        self.send(
            recipient,
            "Restablece tu contrasena Titoflix",
            f"Hola! Para restablecer tu contrasena entra en {url}\n\nSi el enlace no funciona, copia este token en /restablecer: {token}",
        )
