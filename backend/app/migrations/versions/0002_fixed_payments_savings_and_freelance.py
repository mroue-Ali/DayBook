"""Fixed payments, savings, and freelance projects with their time and payments."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Autogenerate does not see CHECK constraints, so the list of entry kinds is changed by hand.
OLD_KINDS = ("income", "expense", "transfer", "loan_in", "loan_out")
SAVING_KINDS = ("saving_in", "saving_out")


def _set_kinds(kinds: tuple[str, ...]) -> None:
    op.drop_constraint(op.f("ck_transactions_kind"), "transactions", type_="check")
    values = ", ".join(f"'{kind}'" for kind in kinds)
    op.create_check_constraint(op.f("ck_transactions_kind"), "transactions", f"kind IN ({values})")


def upgrade() -> None:
    op.create_table(
        "projects",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("hourly_rate", sa.BigInteger(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("archived", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("hourly_rate > 0", name=op.f("ck_projects_rate_positive")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_projects")),
    )
    op.create_table(
        "savings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("plan_amount", sa.BigInteger(), nullable=True),
        sa.Column(
            "repeat",
            sa.Enum(
                "none",
                "daily",
                "weekly",
                "monthly",
                "yearly",
                name="repeat",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            server_default="none",
            nullable=False,
        ),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("anchor_on", sa.Date(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(repeat = 'none' AND plan_amount IS NULL AND due_on IS NULL)"
            " OR (repeat <> 'none' AND plan_amount > 0"
            " AND due_on IS NOT NULL AND anchor_on IS NOT NULL)",
            name=op.f("ck_savings_plan_is_whole"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_savings")),
    )
    op.create_table(
        "bills",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "area",
            sa.Enum(
                "personal",
                "business",
                name="area",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column(
            "repeat",
            sa.Enum(
                "none",
                "daily",
                "weekly",
                "monthly",
                "yearly",
                name="repeat",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("anchor_on", sa.Date(), nullable=False),
        sa.Column("account_id", sa.Integer(), nullable=True),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("repeat <> 'none'", name=op.f("ck_bills_repeats")),
        sa.CheckConstraint("amount > 0", name=op.f("ck_bills_amount_positive")),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name=op.f("fk_bills_account_id"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            name=op.f("fk_bills_category_id"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bills")),
    )
    op.create_index(op.f("ix_bills_account_id"), "bills", ["account_id"], unique=False)
    op.create_index(op.f("ix_bills_category_id"), "bills", ["category_id"], unique=False)
    op.create_table(
        "project_payments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_project_payments_amount_positive")),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_project_payments_project_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_project_payments")),
    )
    op.create_index(
        op.f("ix_project_payments_project_id"), "project_payments", ["project_id"], unique=False
    )
    op.create_table(
        "saving_moves",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("saving_id", sa.Integer(), nullable=False),
        sa.Column(
            "kind",
            sa.Enum(
                "deposit",
                "withdrawal",
                name="kind",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("moved_on", sa.Date(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_saving_moves_amount_positive")),
        sa.ForeignKeyConstraint(
            ["saving_id"],
            ["savings.id"],
            name=op.f("fk_saving_moves_saving_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_saving_moves")),
    )
    op.create_index(op.f("ix_saving_moves_saving_id"), "saving_moves", ["saving_id"], unique=False)
    op.create_table(
        "work_sessions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("worked_on", sa.Date(), nullable=False),
        sa.Column("seconds", sa.Integer(), server_default="0", nullable=False),
        sa.Column("rate", sa.BigInteger(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("rate > 0", name=op.f("ck_work_sessions_rate_positive")),
        sa.CheckConstraint("seconds >= 0", name=op.f("ck_work_sessions_seconds_not_negative")),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name=op.f("fk_work_sessions_project_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_work_sessions")),
    )
    op.create_index(
        "ix_work_sessions_project_id_worked_on",
        "work_sessions",
        ["project_id", "worked_on"],
        unique=False,
    )
    op.add_column("transactions", sa.Column("saving_move_id", sa.Integer(), nullable=True))
    op.add_column("transactions", sa.Column("project_payment_id", sa.Integer(), nullable=True))
    op.create_unique_constraint(
        op.f("uq_transactions_project_payment_id"), "transactions", ["project_payment_id"]
    )
    op.create_unique_constraint(
        op.f("uq_transactions_saving_move_id"), "transactions", ["saving_move_id"]
    )
    op.create_foreign_key(
        op.f("fk_transactions_project_payment_id"),
        "transactions",
        "project_payments",
        ["project_payment_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        op.f("fk_transactions_saving_move_id"),
        "transactions",
        "saving_moves",
        ["saving_move_id"],
        ["id"],
        ondelete="CASCADE",
    )
    _set_kinds(OLD_KINDS + SAVING_KINDS)
    op.create_check_constraint(
        op.f("ck_transactions_saving_kinds"),
        "transactions",
        "kind NOT IN ('saving_in', 'saving_out') OR saving_move_id IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_transactions_saving_kinds"), "transactions", type_="check")
    op.execute("DELETE FROM transactions WHERE kind IN ('saving_in', 'saving_out')")
    _set_kinds(OLD_KINDS)
    op.drop_constraint(op.f("fk_transactions_saving_move_id"), "transactions", type_="foreignkey")
    op.drop_constraint(
        op.f("fk_transactions_project_payment_id"), "transactions", type_="foreignkey"
    )
    op.drop_constraint(op.f("uq_transactions_saving_move_id"), "transactions", type_="unique")
    op.drop_constraint(op.f("uq_transactions_project_payment_id"), "transactions", type_="unique")
    op.drop_column("transactions", "project_payment_id")
    op.drop_column("transactions", "saving_move_id")
    op.drop_index("ix_work_sessions_project_id_worked_on", table_name="work_sessions")
    op.drop_table("work_sessions")
    op.drop_index(op.f("ix_saving_moves_saving_id"), table_name="saving_moves")
    op.drop_table("saving_moves")
    op.drop_index(op.f("ix_project_payments_project_id"), table_name="project_payments")
    op.drop_table("project_payments")
    op.drop_index(op.f("ix_bills_category_id"), table_name="bills")
    op.drop_index(op.f("ix_bills_account_id"), table_name="bills")
    op.drop_table("bills")
    op.drop_table("savings")
    op.drop_table("projects")
