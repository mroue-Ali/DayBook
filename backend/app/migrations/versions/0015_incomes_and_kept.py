"""Expected income, and what is kept for a payment, a loan or a saving.

Revision ID: 0015
Revises: 0014
"""

import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

POTS = ("bills", "loans", "savings")


def upgrade() -> None:
    op.create_table(
        "incomes",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("repeat", sa.String(length=20), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("anchor_on", sa.Date(), nullable=False),
        sa.Column("account_id", sa.Integer(), nullable=True),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_incomes_amount_positive")),
        sa.CheckConstraint("repeat <> 'none'", name=op.f("ck_incomes_repeats")),
        sa.CheckConstraint(
            "repeat IN ('none', 'daily', 'weekly', 'monthly', 'yearly')",
            name=op.f("ck_incomes_repeat"),
        ),
        sa.ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            name=op.f("fk_incomes_account_id"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            name=op.f("fk_incomes_category_id"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_incomes")),
    )
    op.create_index(op.f("ix_incomes_account_id"), "incomes", ["account_id"])
    op.create_index(op.f("ix_incomes_category_id"), "incomes", ["category_id"])
    for table in POTS:
        op.add_column(table, sa.Column("kept", sa.BigInteger(), nullable=False, server_default="0"))
        op.create_check_constraint(op.f(f"ck_{table}_kept_not_negative"), table, "kept >= 0")


def downgrade() -> None:
    for table in POTS:
        op.drop_constraint(op.f(f"ck_{table}_kept_not_negative"), table, type_="check")
        op.drop_column(table, "kept")
    op.drop_index(op.f("ix_incomes_category_id"), table_name="incomes")
    op.drop_index(op.f("ix_incomes_account_id"), table_name="incomes")
    op.drop_table("incomes")
