"""Consolidate admin authorization on `role` and drop `is_admin`.

- Sincroniza `role` con `is_admin` cuando alguno de los dos falta.
- Backfill defensivo: si `is_admin` existe y `role` no esta en {admin, user},
  se reescribe a partir de `is_admin`.
- Reemplaza cualquier valor de `role` que no sea 'admin' o 'user' por 'user'
  para alinearlo con el contrato de la aplicacion.
- Solo despues de garantizar la sincronizacion se elimina la columna `is_admin`.

La migracion es defensiva porque el esquema real puede provenir de:

  1) una corrida limpia de `20260819_01` (existen `is_admin` y `role`);
  2) un restore desde `database.sql` (existe solo `is_admin`);
  3) una BD previa a `20260819_01` que no tenga ninguna de las dos columnas.
"""
from alembic import op
import sqlalchemy as sa

revision = "20260828_01"
down_revision = "20260822_01"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("cuentas"):
        return

    existing = {col["name"] for col in inspector.get_columns("cuentas")}

    # 1) Garantizar que `role` exista antes de tocar nada.
    if "role" not in existing:
        op.add_column(
            "cuentas",
            sa.Column("role", sa.String(), nullable=False, server_default="user"),
        )
        existing.add("role")

    # 2) Si `is_admin` existe, sincronizar `role` desde ahi. Esto cubre:
    #    - restore desde database.sql (solo is_admin);
    #    - cualquier inconsistencia previa entre ambas columnas.
    if "is_admin" in existing:
        op.execute(
            "UPDATE cuentas SET role = 'admin' "
            "WHERE is_admin IS TRUE AND role IS DISTINCT FROM 'admin'"
        )
        op.execute(
            "UPDATE cuentas SET role = 'user' "
            "WHERE (is_admin IS FALSE OR is_admin IS NULL) "
            "AND role IS DISTINCT FROM 'user'"
        )

    # 3) Cualquier valor fuera del conjunto contrato se normaliza a 'user'.
    op.execute(
        "UPDATE cuentas SET role = 'user' "
        "WHERE role IS NULL OR role NOT IN ('admin', 'user')"
    )

    # 4) Ahora que `role` es la unica fuente de verdad, eliminar `is_admin`.
    if "is_admin" in existing:
        op.drop_column("cuentas", "is_admin")


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("cuentas"):
        return

    existing = {col["name"] for col in inspector.get_columns("cuentas")}

    if "is_admin" not in existing:
        op.add_column(
            "cuentas",
            sa.Column("is_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    op.execute(
        "UPDATE cuentas SET is_admin = TRUE WHERE role = 'admin' AND is_admin IS DISTINCT FROM TRUE"
    )
    op.execute(
        "UPDATE cuentas SET is_admin = FALSE WHERE role <> 'admin' AND is_admin IS DISTINCT FROM FALSE"
    )
