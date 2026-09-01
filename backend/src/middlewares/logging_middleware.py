import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from src.config import settings


class JsonFormatter(logging.Formatter):
    """Renderiza cada LogRecord como una linea JSON con timestamp ISO-8601."""

    def format(self, record: logging.LogRecord) -> str:
        payload: Dict[str, Any] = {
            "ts": datetime.utcfromtimestamp(record.created).isoformat() + "Z",
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        extras = getattr(record, "extras", None)
        if isinstance(extras, dict):
            payload.update(extras)
        if record.exc_info:
            payload["exc"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False, default=str)


def _install_json_handler() -> None:
    """Reemplaza el handler por defecto de root con JsonFormatter.

    Idempotente: si ya hay un handler con JsonFormatter, no agrega otro.
    """
    root = logging.getLogger()
    for handler in root.handlers:
        if isinstance(getattr(handler, "formatter", None), JsonFormatter):
            return
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root.handlers = [handler]
    root.setLevel(logging.INFO)


_install_json_handler()
logger = logging.getLogger("titoflix")


def _log(event: str, request: Request, **fields: Any) -> None:
    payload = {
        "event": event,
        "method": request.method,
        "path": request.url.path,
        "client_ip": _client_ip(request),
        "request_id": getattr(request.state, "request_id", None),
    }
    payload.update(fields)
    logger.info(payload["msg"] if "msg" in payload else event, extra={"extras": payload})


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


class LoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id

        request.headers._list.append((b"x-request-id", request_id.encode()))

        _log("request.start", request)

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id

        _log("request.end", request, status=response.status_code)

        return response