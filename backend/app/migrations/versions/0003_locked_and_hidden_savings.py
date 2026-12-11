"""Savings can be locked (money only goes in) and hidden (the total isn't shown).

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "savings", sa.Column("locked", sa.Boolean(), server_default=sa.false(), nullable=False)
    )
    op.add_column(
        "savings", sa.Column("hidden", sa.Boolean(), server_default=sa.false(), nullable=False)
    )


def downgrade() -> None:
    op.drop_column("savings", "hidden")
    op.drop_column("savings", "locked")
