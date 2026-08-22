
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import redis.asyncio as redis

from src.config import settings, validate_runtime_settings
from src.middlewares import app_error_handler, rate_limiting_middleware, logging_middleware
from src.routers import asset_router, auth_router, product_router, user_router
from src.utils.errors import AppError


API_PREFIX = "/api/v1"

app = FastAPI(title="Titoflix API", version="1.0.0", redirect_slashes=False)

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


@app.on_event("startup")
def startup():
    validate_runtime_settings()


@app.get("/health")
def health():
    return {"status": "ok"}
