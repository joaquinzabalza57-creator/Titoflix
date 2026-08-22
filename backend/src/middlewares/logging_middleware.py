import uuid
import logging
from datetime import datetime
from fastapi import Request, Response
from src.config import settings
from typing import Dict, Any

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)

logger = logging.getLogger("titoflix")

class LoggingMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, request: Request, call_next):
        # Generate request ID
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id
        
        # Add request ID to headers for tracking
        request.headers.mutable = True
        request.headers._list.append((b"x-request-id", request_id.encode()))
        
        # Log request
        logger.info(
            f"Request started - Method: {request.method}, "
            f"Path: {request.url.path}, "
            f"Client: {self.get_client_ip(request)}, "
            f"Request-ID: {request_id}"
        )
        
        # Add request ID to response headers
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        
        # Log response
        logger.info(
            f"Request completed - Method: {request.method}, "
            f"Path: {request.url.path}, "
            f"Status: {response.status_code}, "
            f"Request-ID: {request_id}"
        )
        
        return response

    def get_client_ip(self, request: Request) -> str:
        # Get the real IP address if behind a proxy
        forwarded = request.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        return request.client.host if request.client else "unknown"