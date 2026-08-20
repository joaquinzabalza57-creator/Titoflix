from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

from src.config.env import settings


engine = create_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
Base = declarative_base()


def get_db():
    """Dependency de FastAPI: abre una sesion por request y la cierra al final."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_tables():
    """Compatibility helper for local test fixtures only; Alembic owns runtime schema."""
    Base.metadata.create_all(bind=engine)


def ensure_account_admin_column():
    """Agrega is_admin a cuentas si la tabla ya existia antes de este cambio."""
    inspector = inspect(engine)
    if not inspector.has_table("cuentas"):
        return

    column_names = {column["name"] for column in inspector.get_columns("cuentas")}
    if "is_admin" in column_names:
        return

    with engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE cuentas ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT FALSE")
        )


def ensure_profile_pin_lock_columns():
    """Agrega columnas para limitar intentos de PIN en perfiles existentes."""
    inspector = inspect(engine)
    if not inspector.has_table("perfiles"):
        return

    column_names = {column["name"] for column in inspector.get_columns("perfiles")}
    statements = []
    if "pin_intentos_fallidos" not in column_names:
        statements.append("ALTER TABLE perfiles ADD COLUMN pin_intentos_fallidos INTEGER NOT NULL DEFAULT 0")
    if "pin_bloqueado_hasta" not in column_names:
        statements.append("ALTER TABLE perfiles ADD COLUMN pin_bloqueado_hasta TIMESTAMP")

    if not statements:
        return

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))


def ensure_storage_media_columns():
    """Agrega columnas de storage si las tablas ya existian."""
    inspector = inspect(engine)
    table_columns = {
        table_name: {column["name"] for column in inspector.get_columns(table_name)}
        for table_name in ("contenidos", "temporadas", "episodios")
        if inspector.has_table(table_name)
    }

    statements = []
    if "contenidos" in table_columns:
        columns = table_columns["contenidos"]
        if "storage_folder_id" not in columns:
            statements.append("ALTER TABLE contenidos ADD COLUMN storage_folder_id VARCHAR")
        if "video_storage_key" not in columns:
            statements.append("ALTER TABLE contenidos ADD COLUMN video_storage_key VARCHAR")
        if "video_mime" not in columns:
            statements.append("ALTER TABLE contenidos ADD COLUMN video_mime VARCHAR")
        if "video_size" not in columns:
            statements.append("ALTER TABLE contenidos ADD COLUMN video_size BIGINT")

    if "temporadas" in table_columns:
        columns = table_columns["temporadas"]
        if "storage_folder_id" not in columns:
            statements.append("ALTER TABLE temporadas ADD COLUMN storage_folder_id VARCHAR")

    if "episodios" in table_columns:
        columns = table_columns["episodios"]
        if "storage_folder_id" not in columns:
            statements.append("ALTER TABLE episodios ADD COLUMN storage_folder_id VARCHAR")
        if "video_storage_key" not in columns:
            statements.append("ALTER TABLE episodios ADD COLUMN video_storage_key VARCHAR")
        if "video_mime" not in columns:
            statements.append("ALTER TABLE episodios ADD COLUMN video_mime VARCHAR")
        if "video_size" not in columns:
            statements.append("ALTER TABLE episodios ADD COLUMN video_size BIGINT")

    if not statements:
        return

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))


def ensure_duration_columns_are_float():
    """Permite guardar duraciones autodetectadas con decimales de minuto."""
    if engine.dialect.name != "postgresql":
        return

    inspector = inspect(engine)
    statements = []
    for table_name in ("contenidos", "episodios"):
        if not inspector.has_table(table_name):
            continue

        columns = {
            column["name"]: str(column["type"]).lower()
            for column in inspector.get_columns(table_name)
        }
        column_type = columns.get("duracion_min", "")
        if column_type and "double" not in column_type and "float" not in column_type:
            statements.append(
                f"ALTER TABLE {table_name} "
                "ALTER COLUMN duracion_min TYPE DOUBLE PRECISION "
                "USING duracion_min::double precision"
            )

    if not statements:
        return

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))


def ensure_asset_media_columns():
    """Agrega columnas para imagenes de catalogo si la BD ya existia."""
    inspector = inspect(engine)
    statements = []

    if inspector.has_table("contenidos"):
        columns = {column["name"] for column in inspector.get_columns("contenidos")}
        if "portada_url" not in columns:
            statements.append("ALTER TABLE contenidos ADD COLUMN portada_url VARCHAR")

    if inspector.has_table("episodios"):
        columns = {column["name"] for column in inspector.get_columns("episodios")}
        if "thumbnail_url" not in columns:
            statements.append("ALTER TABLE episodios ADD COLUMN thumbnail_url VARCHAR")

    if not statements:
        return

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))


def ensure_video_variant_quality_values():
    """Alinea las calidades guardadas con las variantes generadas por FFmpeg."""
    inspector = inspect(engine)
    if not inspector.has_table("video_variants"):
        return

    with engine.begin() as connection:
        connection.execute(text("UPDATE video_variants SET quality = 'FHD' WHERE quality = 'HD'"))
        connection.execute(text("UPDATE video_variants SET quality = 'QHD' WHERE quality = '1440p'"))
        if engine.dialect.name != "postgresql":
            return

        connection.execute(text("ALTER TABLE video_variants DROP CONSTRAINT IF EXISTS ck_video_variant_quality"))
        connection.execute(
            text(
                "ALTER TABLE video_variants "
                "ADD CONSTRAINT ck_video_variant_quality "
                "CHECK (quality IN ('FHD', 'QHD', '4K'))"
            )
        )


def drop_tables():
    """Elimina todas las tablas. Peligroso: borra datos."""
    Base.metadata.drop_all(bind=engine)
    print("Todas las tablas eliminadas")


def reset_database():
    """Reinicia la BD: elimina y recrea todas las tablas."""
    drop_tables()
    create_tables()
