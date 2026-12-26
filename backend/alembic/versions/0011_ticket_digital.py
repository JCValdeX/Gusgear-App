"""ticket digital: clave secreta del enlace de cada ticket"""

import sqlalchemy as sa

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("ticket_token", sa.String(32), nullable=True))
    op.create_unique_constraint("uq_orders_ticket_token", "orders", ["ticket_token"])


def downgrade() -> None:
    op.drop_constraint("uq_orders_ticket_token", "orders", type_="unique")
    op.drop_column("orders", "ticket_token")
