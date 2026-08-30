
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import redis.asyncio as redis
from sqlalchemy import text

from src.config import settings, validate_runtime_settings
from src.db.connection import SessionLocal
from src.middlewares import app_error_handler, rate_limiting_middleware, logging_middleware
from src.routers import asset_router, auth_router, product_router, user_router
from src.utils.errors import AppError


logger = logging.getLogger(__name__)
API_PREFIX = "/api/v1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup/shutdown de la API. Reemplaza @app.on_event('startup')."""
    validate_runtime_settings()
    # Recuperar jobs huerfanos: PROCESSING -> QUEUED + reencolar,
    # UPLOADING -> FAILED (subida interrumpida por crash).
    try:
        from src.workers import reset_stale_processing_jobs
        reset_stale_processing_jobs()
    except Exception:
        # No es fatal: si la API arranca pero la BD tiene problemas,
        # los jobs quedaran para la proxima corrida.
        logger.exception("reset_stale_processing_jobs fallo en startup")
    yield


app = FastAPI(title="Titoflix API", version="1.0.0", redirect_slashes=False, lifespan=lifespan)

# Initialize Redis connection
redis_client = redis.from_url(settings.REDIS_URL, decode_responses=True)

# For development, allow all origins; for production, restrict to specific origins
if settings.ENVIRONMENT == "development":
    allowed_origins = ["*"]
else:
    allowed_origins = [
        origin.strip()
        for origin in settings.CORS_ORIGINS.split(",")
        if origin.strip()
    ]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID"]
)

# Add rate limiting middleware
app.add_middleware(rate_limiting_middleware.RateLimitingMiddleware, redis_client=redis_client)

# Add logging middleware
app.add_middleware(logging_middleware.LoggingMiddleware)

app.add_exception_handler(AppError, app_error_handler)

app.include_router(auth_router.router, prefix=API_PREFIX)
app.include_router(asset_router.router, prefix=API_PREFIX)
app.include_router(user_router.router, prefix=API_PREFIX)
app.include_router(product_router.router, prefix=API_PREFIX)


@app.get("/health")
async def health():
    checks = {}
    healthy = True

    # Check PostgreSQL
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        db.close()
        checks["postgres"] = "ok"
    except Exception as e:
        checks["postgres"] = f"error: {type(e).__name__}"
        healthy = False

    # Check Redis
    try:
        await redis_client.ping()
        checks["redis"] = "ok"
    except Exception as e:
        checks["redis"] = f"error: {type(e).__name__}"
        healthy = False

    # Check MinIO (via S3-compatible endpoint)
    try:
        import boto3
        from botocore.config import Config as BotoConfig

        s3 = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT_URL,
            aws_access_key_id=settings.S3_ACCESS_KEY,
            aws_secret_access_key=settings.S3_SECRET_KEY,
            config=BotoConfig(signature_version="s3v4"),
            region_name=settings.S3_REGION,
        )
        s3.head_bucket(Bucket=settings.S3_BUCKET_NAME)
        checks["minio"] = "ok"
    except Exception as e:
        checks["minio"] = f"error: {type(e).__name__}"
        healthy = False

    status_code = 200 if healthy else 503
    return JSONResponse(
        content={"status": "ok" if healthy else "degraded", "checks": checks},
        status_code=status_code,
    )
