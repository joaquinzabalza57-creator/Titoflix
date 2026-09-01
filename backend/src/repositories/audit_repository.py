from typing import Any

from sqlalchemy.orm import Session

from src.db.models.audit_model import AuditLog


class AuditLogRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def record(
        self,
        action: str,
        target_type: str,
        cuenta_id: int | None = None,
        target_id: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> AuditLog:
        entry = AuditLog(
            cuenta_id=cuenta_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            metadata_json=metadata,
        )
        self.db.add(entry)
        # commit independiente: el endpoint que llamo a record() puede
        # haber hecho o no su propio commit (p.ej. en un DELETE que
        # devuelve 204 el handler no llama a db.commit() y la sesion
        # cierra sin flushear). Para garantizar que la fila quede
        # persistida hacemos commit explicito aca.
        self.db.commit()
        return entry