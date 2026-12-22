"""A loan's plan keeps the day it was set and what was already paid then.

Existing loans with a due date take the day they were made, and what was paid before it.

Revision ID: 0009
Revises: 0008
"""

from datetime import datetime
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from alembic import context, op

from app.config import Settings

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

loans = sa.table(
    "loans",
    sa.column("id", sa.Integer),
    sa.column("due_on", sa.Date),
    sa.column("created_at", sa.DateTime(timezone=True)),
    sa.column("plan_from", sa.Date),
    sa.column("plan_paid", sa.BigInteger),
)
payments = sa.table(
    "loan_payments",
    sa.column("loan_id", sa.Integer),
    sa.column("amount", sa.BigInteger),
    sa.column("paid_on", sa.Date),
)


def _day(moment: datetime):
    zone = context.config.get_main_option("app_timezone") or Settings().timezone
    return moment.astimezone(ZoneInfo(zone)).date()


def upgrade() -> None:
    op.add_column("loans", sa.Column("plan_from", sa.Date(), nullable=True))
    op.add_column(
        "loans", sa.Column("plan_paid", sa.BigInteger(), nullable=False, server_default="0")
    )
    bind = op.get_bind()
    rows = bind.execute(
        sa.select(loans.c.id, loans.c.created_at).where(loans.c.due_on.is_not(None))
    ).all()
    for loan_id, created_at in rows:
        start = _day(created_at)
        before = bind.scalar(
            sa.select(sa.func.coalesce(sa.func.sum(payments.c.amount), 0)).where(
                payments.c.loan_id == loan_id, payments.c.paid_on < start
            )
        )
        bind.execute(
            loans.update().where(loans.c.id == loan_id).values(plan_from=start, plan_paid=before)
        )


def downgrade() -> None:
    op.drop_column("loans", "plan_paid")
    op.drop_column("loans", "plan_from")
