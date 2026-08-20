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
