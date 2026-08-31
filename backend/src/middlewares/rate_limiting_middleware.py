from typing import Optional
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from redis.asyncio import Redis
from src.config import settings
import time
import hashlib
import json

class RateLimitingMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, redis_client: Redis):
        super().__init__(app)
        self.redis = redis_client
        self.limits = {
            "login": {"max_requests": 5, "window": 300},  # 5 requests per 5 minutes
            "register": {"max_requests": 3, "window": 3600},  # 3 requests per hour
            "reset_password": {"max_requests": 3, "window": 3600},  # 3 requests per hour
            "pin": {"max_requests": 5, "window": 300},  # 5 requests per 5 minutes
            "media": {"max_requests": 100, "window": 3600},  # 100 requests per hour
            "upload": {"max_requests": 10, "window": 3600},  # 10 uploads per hour
            "playback": {"max_requests": 60, "window": 300},  # 60 tokens / 5 min por IP
        }

    async def dispatch(self, request: Request, call_next):
        # Skip rate limiting for health check and static files
        if request.url.path.startswith("/health") or request.url.path.startswith("/static"):
            return await call_next(request)

        # Generate a unique key for rate limiting
        client_ip = self.get_client_ip(request)
        endpoint = request.url.path
        method = request.method

        # Create a unique key based on IP, endpoint, and method
        key = f"rate_limit:{method}:{endpoint}:{client_ip}"

        # Check if this endpoint has rate limiting configured
        if endpoint in self.limits:
            limit_config = self.limits[endpoint]
            current_requests = await self.redis.incr(key)

            if current_requests == 1:
                await self.redis.expire(key, limit_config["window"])

            if current_requests > limit_config["max_requests"]:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too Many Requests"}
                )

        # Check for common endpoints with general rate limiting
        if endpoint.startswith("/api/v1/auth/"):
            # Rate limit authentication endpoints
            auth_key = f"rate_limit:auth:{client_ip}"
            current_requests = await self.redis.incr(auth_key)

            if current_requests == 1:
                await self.redis.expire(auth_key, 300)  # 5 minutes window

            if current_requests > 5:  # Max 5 auth attempts per 5 minutes
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too Many Requests"}
                )
        elif endpoint.startswith("/api/v1/media/") or endpoint.startswith("/api/v1/assets/"):
            # Rate limit media access
            media_key = f"rate_limit:media:{client_ip}"
            current_requests = await self.redis.incr(media_key)

            if current_requests == 1:
                await self.redis.expire(media_key, 3600)  # 1 hour window

            if current_requests > 100:  # Max 100 media requests per hour
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too Many Requests"}
                )
        elif endpoint.startswith("/api/v1/upload"):
            # Rate limit uploads
            upload_key = f"rate_limit:upload:{client_ip}"
            current_requests = await self.redis.incr(upload_key)

            if current_requests == 1:
                await self.redis.expire(upload_key, 3600)  # 1 hour window

            if current_requests > 10:  # Max 10 uploads per hour
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too Many Requests"}
                )
        elif endpoint.endswith("/playback"):
            # Rate limit per-IP para emision de tokens HLS. Suficiente
            # para 60 cambios de calidad / recargas por hora por
            # dispositivo. Multiples dispositivos en la misma red
            # comparten limite, pero un atacante desde una IP no
            # puede saturar /playback.
            playback_key = f"rate_limit:playback:{client_ip}"
            current_requests = await self.redis.incr(playback_key)

            if current_requests == 1:
                await self.redis.expire(playback_key, 300)  # 5 min window

            if current_requests > 60:  # Max 60 playback / 5 min
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too Many Requests"}
                )

        # Continue with the request
        return await call_next(request)

    def get_client_ip(self, request: Request) -> str:
        # Get the real IP address if behind a proxy
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "unknown"