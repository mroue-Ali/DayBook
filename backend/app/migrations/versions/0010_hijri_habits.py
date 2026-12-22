"""Habits by the Hijri calendar, parts of the day, and fasts.

Revision ID: 0010
Revises: 0009
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("habits", sa.Column("part", sa.String(length=10), nullable=True))
    op.add_column(
        "habits", sa.Column("fast", sa.Boolean(), server_default=sa.text("false"), nullable=False)
    )
    op.add_column("habits", sa.Column("hijri_days", sa.ARRAY(sa.SmallInteger()), nullable=True))
    op.add_column("habits", sa.Column("hijri_month", sa.SmallInteger(), nullable=True))
    op.add_column(
        "habits",
        sa.Column("hijri_eve", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_habits_part"), "habits", "part IN ('morning', 'noon', 'night')"
    )
    op.create_check_constraint(
        op.f("ck_habits_hijri_days_not_empty"),
        "habits",
        "hijri_days IS NULL OR cardinality(hijri_days) > 0",
    )
    op.create_check_constraint(
        op.f("ck_habits_hijri_needs_days"),
        "habits",
        "hijri_days IS NOT NULL OR (hijri_month IS NULL AND NOT hijri_eve)",
    )
    op.create_check_constraint(
        op.f("ck_habits_hijri_month"), "habits", "hijri_month BETWEEN 1 AND 12"
    )
    op.create_table(
        "hijri_shifts",
        sa.Column("from_day", sa.Date(), nullable=False),
        sa.Column("shift", sa.SmallInteger(), nullable=False),
        sa.PrimaryKeyConstraint("from_day", name=op.f("pk_hijri_shifts")),
    )


def downgrade() -> None:
    """Hijri habits can't be kept without their days."""
    op.drop_table("hijri_shifts")
    op.execute("DELETE FROM habits WHERE hijri_days IS NOT NULL")
    for name in ("hijri_month", "hijri_needs_days", "hijri_days_not_empty", "part"):
        op.drop_constraint(op.f(f"ck_habits_{name}"), "habits", type_="check")
    for name in ("hijri_eve", "hijri_month", "hijri_days", "fast", "part"):
        op.drop_column("habits", name)
