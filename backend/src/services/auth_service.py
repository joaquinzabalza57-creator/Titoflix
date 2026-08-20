from datetime import datetime, timedelta, timezone
from hashlib import sha256
from secrets import token_urlsafe
from uuid import uuid4
from sqlalchemy.orm import Session

from src.config import settings
from src.db.models import Cuenta, EmailToken, UserSession
from src.dtos import PerfilAuthDTO, PerfilAuthResponseDTO
from src.repositories import CuentaRepository, PerfilRepository
from src.services.email_service import EmailService
from src.utils import ConflictError, LockedError, UnauthorizedError, create_access_token, hash_password, verify_password

def now() -> datetime: return datetime.now(timezone.utc).replace(tzinfo=None)
def digest(value: str) -> str: return sha256(value.encode()).hexdigest()

MAX_PIN_ATTEMPTS = 3
PIN_LOCK_MINUTES = 15

class AuthService:
    def __init__(self, db: Session):
        self.db, self.cuenta_repo, self.perfil_repo = db, CuentaRepository(db), PerfilRepository(db)

    def register(self, email: str, password: str, plan: str) -> Cuenta:
        email = email.lower().strip()
        if self.cuenta_repo.find_by_email(email): raise ConflictError("Ya existe una cuenta con ese email")
        account = Cuenta(email=email, password_hash=hash_password(password), plan=plan, role="user", email_verified=False)
        self.db.add(account); self.db.flush()
        raw = self._email_token(account.id, "verify", timedelta(hours=24)); self.db.commit()
        EmailService().send_verification(email, raw)
        return account

    def login(self, email: str, password: str, device: str) -> tuple[Cuenta, str, str]:
        account = self.cuenta_repo.find_by_email(email.lower().strip())
        if not account or not verify_password(password, account.password_hash): raise UnauthorizedError("Credenciales invalidas")
        if not account.email_verified: raise UnauthorizedError("Verifica tu email antes de iniciar sesion")
        access, refresh = self._access(account), self._session(account, device)
        self.db.commit(); return account, access, refresh

    def admin_login(self, password: str, device: str, email: str | None = None) -> tuple[Cuenta, str, str]:
        query = self.db.query(Cuenta).filter(Cuenta.role == "admin")
        if email: query = query.filter(Cuenta.email == email.lower().strip())
        for account in query.all():
            if account.email_verified and verify_password(password, account.password_hash):
                access, refresh = self._access(account), self._session(account, device); self.db.commit()
                return account, access, refresh
        raise UnauthorizedError("Credenciales admin invalidas")

    def refresh(self, raw: str) -> tuple[Cuenta, str, str]:
        session = self.db.query(UserSession).filter(UserSession.refresh_token_hash == digest(raw)).first()
        if not session or session.revoked_at or session.expires_at <= now() or not session.cuenta.email_verified:
            raise UnauthorizedError("Sesion invalida o expirada")
        session.revoked_at = now(); account = session.cuenta
        access, replacement = self._access(account), self._session(account, session.device_name)
        self.db.commit(); return account, access, replacement

    def logout(self, raw: str | None) -> None:
        if raw:
            session = self.db.query(UserSession).filter(UserSession.refresh_token_hash == digest(raw)).first()
            if session: session.revoked_at = now(); self.db.commit()

    def revoke_all(self, account_id: int) -> None:
        self.db.query(UserSession).filter(UserSession.cuenta_id == account_id, UserSession.revoked_at.is_(None)).update({"revoked_at": now()}); self.db.commit()

    def revoke_session(self, account_id: int, session_id: str) -> None:
        session = self.db.query(UserSession).filter(UserSession.id == session_id, UserSession.cuenta_id == account_id, UserSession.revoked_at.is_(None)).first()
        if not session: raise UnauthorizedError("Sesion no encontrada")
        session.revoked_at = now(); self.db.commit()

    def sessions(self, account_id: int, current_raw: str | None) -> list[UserSession]:
        current = digest(current_raw) if current_raw else ""
        items = self.db.query(UserSession).filter(UserSession.cuenta_id == account_id, UserSession.revoked_at.is_(None)).all()
        for item in items: item.current = item.refresh_token_hash == current
        return items

    def verify_email(self, raw: str) -> None:
        token = self._consume(raw, "verify"); token.cuenta.email_verified = True; self.db.commit()

    def resend(self, email: str) -> None:
        account = self.cuenta_repo.find_by_email(email.lower().strip())
        if account and not account.email_verified:
            raw = self._email_token(account.id, "verify", timedelta(hours=24)); self.db.commit()
            EmailService().send_verification(account.email, raw)

    def forgot(self, email: str) -> None:
        account = self.cuenta_repo.find_by_email(email.lower().strip())
        if account:
            raw = self._email_token(account.id, "reset", timedelta(hours=1)); self.db.commit()
            EmailService().send_reset(account.email, raw)

    def reset(self, raw: str, password: str) -> None:
        token = self._consume(raw, "reset"); token.cuenta.password_hash = hash_password(password)
        self.db.query(UserSession).filter(UserSession.cuenta_id == token.cuenta_id).update({"revoked_at": now()}); self.db.commit()

    def _access(self, account: Cuenta) -> str:
        return create_access_token({"sub": str(account.id), "email": account.email, "role": account.role, "typ": "access"})
    def _session(self, account: Cuenta, device: str) -> str:
        raw = token_urlsafe(48); instant = now()
        self.db.add(UserSession(id=str(uuid4()), cuenta_id=account.id, refresh_token_hash=digest(raw), device_name=(device or "Unknown device")[:160], created_at=instant, last_used_at=instant, expires_at=instant + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)))
        return raw
    def _email_token(self, account_id: int, purpose: str, ttl: timedelta) -> str:
        raw = token_urlsafe(32); self.db.add(EmailToken(id=str(uuid4()), cuenta_id=account_id, token_hash=digest(raw), purpose=purpose, expires_at=now() + ttl)); return raw
    def _consume(self, raw: str, purpose: str) -> EmailToken:
        token = self.db.query(EmailToken).filter(EmailToken.token_hash == digest(raw), EmailToken.purpose == purpose).first()
        if not token or token.used_at or token.expires_at <= now(): raise UnauthorizedError("Token invalido o expirado")
        token.used_at = now(); return token
    def auth_perfil(self, cuenta_id: int, perfil_id: int, dto: PerfilAuthDTO) -> PerfilAuthResponseDTO:
        perfil = self.perfil_repo.find_by_id(perfil_id)
        if not perfil or perfil.cuenta_id != cuenta_id: raise UnauthorizedError("Perfil no autorizado")
        if perfil.pin:
            instant = now()
            if perfil.pin_bloqueado_hasta and perfil.pin_bloqueado_hasta > instant:
                raise LockedError("Perfil bloqueado por demasiados intentos fallidos", bloqueado_hasta=perfil.pin_bloqueado_hasta.isoformat() + "Z")
            if perfil.pin_bloqueado_hasta and perfil.pin_bloqueado_hasta <= instant:
                perfil = self.perfil_repo.update(perfil.id, pin_intentos_fallidos=0, pin_bloqueado_hasta=None) or perfil
            if dto.pin is None or not verify_password(dto.pin, perfil.pin):
                failed_attempts = int(perfil.pin_intentos_fallidos or 0) + 1
                fields: dict[str, object] = {"pin_intentos_fallidos": failed_attempts}
                if failed_attempts >= MAX_PIN_ATTEMPTS:
                    blocked_until = instant + timedelta(minutes=PIN_LOCK_MINUTES)
                    fields["pin_bloqueado_hasta"] = blocked_until
                    self.perfil_repo.update(perfil.id, **fields)
                    raise LockedError("Perfil bloqueado por demasiados intentos fallidos", bloqueado_hasta=blocked_until.isoformat() + "Z")
                self.perfil_repo.update(perfil.id, **fields)
                raise UnauthorizedError(f"PIN invalido. Intentos restantes: {MAX_PIN_ATTEMPTS - failed_attempts}")
            if perfil.pin_intentos_fallidos or perfil.pin_bloqueado_hasta:
                self.perfil_repo.update(perfil.id, pin_intentos_fallidos=0, pin_bloqueado_hasta=None)
        return PerfilAuthResponseDTO(message="Perfil autorizado", perfil_id=perfil.id, cuenta_id=perfil.cuenta_id)
