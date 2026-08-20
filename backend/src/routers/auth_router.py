from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session
from src.config import settings
from src.db import get_db
from src.db.models import Cuenta
from src.middlewares import get_current_user_from_swagger
from src.schemas.auth_schema import AdminLoginSchema, ForgotPasswordSchema, LoginSchema, RegisterSchema, ResetPasswordSchema, SessionSchema, TokenSchema, TokenValueSchema, AuthAccountSchema
from src.services import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])

def cookie(response: Response, token: str) -> None:
    response.set_cookie(settings.REFRESH_COOKIE_NAME, token, httponly=True, secure=settings.COOKIE_SECURE, samesite="lax", max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400, path="/api/v1/auth")
def payload(account: Cuenta, access: str) -> TokenSchema:
    return TokenSchema(access_token=access, id=account.id, is_admin=account.role == "admin", role=account.role, email=account.email, plan=account.plan)

@router.post("/register", status_code=202)
def register(data: RegisterSchema, db: Session = Depends(get_db)):
    account = AuthService(db).register(data.email, data.password, data.plan)
    return {"id": account.id, "message": "Revisa tu email para verificar la cuenta"}
@router.post("/login", response_model=TokenSchema)
def login(data: LoginSchema, response: Response, request: Request, db: Session = Depends(get_db)):
    account, access, refresh = AuthService(db).login(data.email, data.password, request.headers.get("user-agent", "Unknown device")); cookie(response, refresh); return payload(account, access)
@router.post("/admin-login", response_model=TokenSchema)
def admin_login(data: AdminLoginSchema, response: Response, request: Request, db: Session = Depends(get_db)):
    account, access, refresh = AuthService(db).admin_login(data.password, request.headers.get("user-agent", "Unknown device"), data.username); cookie(response, refresh); return payload(account, access)
@router.post("/refresh", response_model=TokenSchema)
def refresh(response: Response, request: Request, db: Session = Depends(get_db)):
    account, access, replacement = AuthService(db).refresh(request.cookies.get(settings.REFRESH_COOKIE_NAME, "")); cookie(response, replacement); return payload(account, access)
@router.post("/logout", status_code=204)
def logout(response: Response, request: Request, db: Session = Depends(get_db)):
    AuthService(db).logout(request.cookies.get(settings.REFRESH_COOKIE_NAME)); response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/v1/auth")
@router.post("/logout-all", status_code=204)
def logout_all(response: Response, current: Cuenta = Depends(get_current_user_from_swagger), db: Session = Depends(get_db)):
    AuthService(db).revoke_all(current.id); response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/v1/auth")
@router.post("/sessions/{session_id}/revoke", status_code=204)
def revoke_session(session_id: str, current: Cuenta = Depends(get_current_user_from_swagger), db: Session = Depends(get_db)):
    AuthService(db).revoke_session(current.id, session_id)
@router.get("/sessions", response_model=list[SessionSchema])
def sessions(request: Request, current: Cuenta = Depends(get_current_user_from_swagger), db: Session = Depends(get_db)):
    return AuthService(db).sessions(current.id, request.cookies.get(settings.REFRESH_COOKIE_NAME))
@router.post("/verify-email", status_code=204)
def verify(data: TokenValueSchema, db: Session = Depends(get_db)): AuthService(db).verify_email(data.token)
@router.post("/resend-verification", status_code=202)
def resend(data: ForgotPasswordSchema, db: Session = Depends(get_db)): AuthService(db).resend(data.email)
@router.post("/forgot-password", status_code=202)
def forgot(data: ForgotPasswordSchema, db: Session = Depends(get_db)): AuthService(db).forgot(data.email)
@router.post("/reset-password", status_code=204)
def reset(data: ResetPasswordSchema, db: Session = Depends(get_db)): AuthService(db).reset(data.token, data.password)
@router.get("/me", response_model=AuthAccountSchema)
def me(current: Cuenta = Depends(get_current_user_from_swagger)):
    return AuthAccountSchema(id=current.id, email=current.email, plan=current.plan, role=current.role, is_admin=current.role == "admin", email_verified=current.email_verified)
