"""Which habits are the five daily prayers.

Revision ID: 0013
Revises: 0012
"""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

PRAYERS = ("fajr", "dhuhr", "asr", "maghrib", "isha")


def upgrade() -> None:
    op.add_column("habits", sa.Column("prayer", sa.String(length=10), nullable=True))
    op.create_check_constraint(
        op.f("ck_habits_prayer"),
        "habits",
        "prayer IN ('fajr', 'dhuhr', 'asr', 'maghrib', 'isha')",
    )
    habits = sa.table("habits", sa.column("title", sa.String), sa.column("prayer", sa.String))
    for prayer in PRAYERS:
        op.execute(
            habits.update()
            .where(sa.func.lower(habits.c.title) == f"{prayer} prayer")
            .values(prayer=prayer)
        )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_habits_prayer"), "habits", type_="check")
    op.drop_column("habits", "prayer")
