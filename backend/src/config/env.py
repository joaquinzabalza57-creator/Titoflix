from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict  # Herramientas para manejar variables de entorno


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    APP_NAME: str = "Titoflix API"              # Nombre de la aplicación
    APP_URL: str = "http://localhost:3000"      # URL pública de la app (para links en emails)
    ENVIRONMENT: str = "development"

    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/titoflix"  # URL de conexión

    HOST: str = "127.0.0.1"                  # Host local donde escucha Uvicorn
    PORT: int = 8000                         # Puerto donde corre la app

    JWT_SECRET: str = ""
    JWT_ALGORITHM: str = "HS256"                # Algoritmo de encriptación para JWT
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    REFRESH_COOKIE_NAME: str = "titoflix_refresh"
    COOKIE_SECURE: bool = False
    REDIS_URL: str = "redis://redis:6379/0"
    SMTP_HOST: str = "mailpit"
    SMTP_PORT: int = 1025
    MAIL_FROM: str = "Titoflix <noreply@localhost>"
    S3_ENDPOINT_URL: str = "http://localhost:9000"
    S3_PUBLIC_ENDPOINT_URL: str = "http://localhost:9000"
    S3_ACCESS_KEY: str = "titoflix"
    S3_SECRET_KEY: str = "titoflix-secret"
    S3_BUCKET_NAME: str = "titoflix-media"
    S3_REGION: str = "us-east-1"
    S3_MEDIA_PREFIX: str = "media"
    S3_ASSETS_PREFIX: str = "assets"
    MEDIA_ENABLE_4K: bool = False                 # Genera 4K solo si el origen lo permite y esto esta activo (experimental)
    MEDIA_ORIGINAL_RETENTION_DAYS: int = 30      # Dias que se conserva el original en MinIO antes de poder limpiarse
    MEDIA_HLS_TOKEN_MINUTES: int = 720           # Validez del token de media para HLS (12h: aguanta cualquier pelicula)
    HLS_USE_X_ACCEL_REDIRECT: bool = True        # Entrega segmentos HLS por el gateway con X-Accel-Redirect (Plan V3 Fase C)
    HLS_CACHE_MAX_AGE: int = 300                 # Cache-Control max-age para respuestas HLS (segundos)
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",                         # Ignora variables extra no definidas en la clase
    )

#JWT significa JSON Web Token. Es una forma de identificar usuarios de manera segura en aplicaciones

settings = Settings()                           # Crea una instancia con todas las configuraciones cargadas

def validate_runtime_settings() -> None:
    if settings.ENVIRONMENT != "development" and settings.JWT_SECRET in {"", "cambiame-en-produccion", "change-me"}:
        raise RuntimeError("JWT_SECRET debe configurarse fuera de development")
    if settings.ENVIRONMENT != "development" and not settings.COOKIE_SECURE:
        raise RuntimeError("COOKIE_SECURE debe ser true fuera de development")
    if settings.ENVIRONMENT != "development":
        origins = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
        if not origins or any("localhost" in o or "127.0.0.1" in o for o in origins):
            raise RuntimeError(
                "CORS_ORIGINS no puede estar vacio ni contener localhost/127.0.0.1 fuera de development"
            )
