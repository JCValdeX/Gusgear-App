"""encargado y datos del negocio"""

import sqlalchemy as sa

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

ROLE_TABLES = ("memberships", "invitations")


def set_roles(*roles: str) -> None:
    allowed = ", ".join(f"'{role}'" for role in roles)
    for table in ROLE_TABLES:
        op.drop_constraint(op.f(f"ck_{table}_role"), table, type_="check")
        op.create_check_constraint(op.f(f"ck_{table}_role"), table, f"role IN ({allowed})")


def upgrade() -> None:
    op.add_column(
        "businesses",
        sa.Column("business_type", sa.String(length=40), server_default="", nullable=False),
    )
    op.add_column(
        "businesses", sa.Column("phone", sa.String(length=30), server_default="", nullable=False)
    )
    op.add_column(
        "businesses",
        sa.Column("address", sa.String(length=200), server_default="", nullable=False),
    )
    op.add_column(
        "invitations", sa.Column("name", sa.String(length=100), server_default="", nullable=False)
    )
    set_roles("owner", "manager", "cashier")


def downgrade() -> None:
    # Los encargados pasan a cajeros para que la regla anterior se pueda volver a poner.
    for table in ROLE_TABLES:
        op.execute(f"UPDATE {table} SET role = 'cashier' WHERE role = 'manager'")
    set_roles("owner", "cashier")
    op.drop_column("invitations", "name")
    op.drop_column("businesses", "address")
    op.drop_column("businesses", "phone")
    op.drop_column("businesses", "business_type")
