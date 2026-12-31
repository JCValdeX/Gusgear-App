"""comisión de la terminal por pago con tarjeta"""

import sqlalchemy as sa

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "businesses",
        sa.Column("card_fee_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "businesses", sa.Column("card_fee_bp", sa.Integer(), server_default="0", nullable=False)
    )
    op.add_column(
        "businesses",
        sa.Column("card_fee_to_customer", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "orders",
        sa.Column("card_surcharge_cents", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "orders", sa.Column("card_fee_cents", sa.Integer(), server_default="0", nullable=False)
    )


def downgrade() -> None:
    op.drop_column("orders", "card_fee_cents")
    op.drop_column("orders", "card_surcharge_cents")
    op.drop_column("businesses", "card_fee_to_customer")
    op.drop_column("businesses", "card_fee_bp")
    op.drop_column("businesses", "card_fee_enabled")
