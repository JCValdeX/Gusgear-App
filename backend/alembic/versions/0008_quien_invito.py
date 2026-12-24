"""quién mandó cada invitación"""

import sqlalchemy as sa

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Vacío en las invitaciones del administrador de la plataforma y en las de antes.
    op.add_column("invitations", sa.Column("created_by_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_invitations_created_by_id_users"),
        "invitations",
        "users",
        ["created_by_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_invitations_created_by_id_users"), "invitations", type_="foreignkey"
    )
    op.drop_column("invitations", "created_by_id")
