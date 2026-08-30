from pydantic import BaseModel


class LoginDTO(BaseModel):
    email: str
    password: str


class AdminLoginDTO(BaseModel):
    username: str | None = None
    password: str


class TokenDTO(BaseModel):
    access_token: str
    token_type: str = "bearer"
    id: int | None = None
    role: str = "user"
    email: str | None = None
    plan: str | None = None


class AuthAccountDTO(BaseModel):
    id: int
    email: str
    plan: str
    role: str = "user"


class PinDTO(BaseModel):
    pin: str


class PerfilAuthDTO(BaseModel):
    pin: str | None = None


class PerfilAuthResponseDTO(BaseModel):
    message: str
    perfil_id: int
    cuenta_id: int
