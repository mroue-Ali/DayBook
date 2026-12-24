"""Habits to gain or stop, and the days marked on them.

Revision ID: 0014
Revises: 0013
"""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "aims",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("plan", sa.Text(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("started_on", sa.Date(), nullable=True),
        sa.Column("kept_on", sa.Date(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("kind IN ('gain', 'stop')", name=op.f("ck_aims_kind")),
        sa.CheckConstraint(
            "kept_on IS NULL OR started_on IS NOT NULL", name=op.f("ck_aims_kept_was_started")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_aims")),
    )
    op.create_table(
        "aim_marks",
        sa.Column("aim_id", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["aim_id"], ["aims.id"], name=op.f("fk_aim_marks_aim_id_aims"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("aim_id", "day", name=op.f("pk_aim_marks")),
    )


def downgrade() -> None:
    op.drop_table("aim_marks")
    op.drop_table("aims")
