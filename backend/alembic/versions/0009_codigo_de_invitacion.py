"""código por correo para crear cuenta desde una invitación"""

import sqlalchemy as sa

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("invitations", sa.Column("code_hash", sa.String(64), nullable=True))
    op.add_column(
        "invitations", sa.Column("code_expires_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "invitations", sa.Column("codes_sent", sa.Integer(), server_default="0", nullable=False)
    )
    op.add_column(
        "invitations", sa.Column("code_failures", sa.Integer(), server_default="0", nullable=False)
    )


def downgrade() -> None:
    for column in ("code_failures", "codes_sent", "code_expires_at", "code_hash"):
        op.drop_column("invitations", column)
