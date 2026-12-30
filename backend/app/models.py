"""Database tables. Money is always whole cents (BigInteger), never a float."""

from datetime import date, datetime
from enum import StrEnum

from sqlalchemy import (
    ARRAY,
    BigInteger,
    CheckConstraint,
    Enum,
    ForeignKey,
    Index,
    MetaData,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy import DateTime as SaDateTime
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class MoneyArea(StrEnum):
    personal = "personal"
    business = "business"


class AccountType(StrEnum):
    cash = "cash"
    bank = "bank"
    wallet = "wallet"
    card = "card"
    other = "other"


class CategoryKind(StrEnum):
    income = "income"
    expense = "expense"


class TransactionKind(StrEnum):
    income = "income"
    expense = "expense"
    transfer = "transfer"
    # Cash from or for a loan: changes the balance, is never income or expense.
    loan_in = "loan_in"
    loan_out = "loan_out"
    # Cash coming back from a saving or going into one: the same, never income or expense.
    saving_in = "saving_in"
    saving_out = "saving_out"


class LoanDirection(StrEnum):
    i_owe = "i_owe"
    owed_to_me = "owed_to_me"


class LoanKind(StrEnum):
    cash = "cash"  # money was borrowed or lent
    bill = "bill"  # an unpaid purchase or sale: income/expense when it is paid


class MoveKind(StrEnum):
    deposit = "deposit"
    withdrawal = "withdrawal"


class Stage(StrEnum):
    todo = "todo"
    doing = "doing"
    done = "done"


class Repeat(StrEnum):
    none = "none"
    daily = "daily"
    weekly = "weekly"
    monthly = "monthly"
    yearly = "yearly"


def _choice(enum: type[StrEnum], name: str) -> Enum:
    """A text column limited to the enum's values by a CHECK (easier to extend than PG enums)."""
    return Enum(
        enum,
        native_enum=False,
        create_constraint=True,
        name=name,
        length=20,
        values_callable=lambda members: [m.value for m in members],
    )


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(60), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    # Part of every session cookie: raising it signs out all browsers.
    session_version: Mapped[int] = mapped_column(server_default="1", default=1)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (UniqueConstraint("area", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    area: Mapped[MoneyArea] = mapped_column(_choice(MoneyArea, "area"))
    name: Mapped[str] = mapped_column(String(60))
    type: Mapped[AccountType] = mapped_column(_choice(AccountType, "type"))
    opening_balance: Mapped[int] = mapped_column(BigInteger, server_default="0", default=0)
    archived: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("area", "kind", "name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    area: Mapped[MoneyArea] = mapped_column(_choice(MoneyArea, "area"))
    kind: Mapped[CategoryKind] = mapped_column(_choice(CategoryKind, "kind"))
    name: Mapped[str] = mapped_column(String(60))
    archived: Mapped[bool] = mapped_column(server_default=text("false"), default=False)


class Loan(Base):
    """Money I owe or am owed. What is left is computed from the payments, never stored."""

    __tablename__ = "loans"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("kept >= 0", name="kept_not_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    area: Mapped[MoneyArea] = mapped_column(_choice(MoneyArea, "area"))
    direction: Mapped[LoanDirection] = mapped_column(_choice(LoanDirection, "direction"))
    kind: Mapped[LoanKind] = mapped_column(_choice(LoanKind, "kind"))
    counterparty: Mapped[str] = mapped_column(String(120))
    amount: Mapped[int] = mapped_column(BigInteger)
    started_on: Mapped[date]
    due_on: Mapped[date | None]
    # The plan to pay it by `due_on` is fixed when it is set: from this day, for what was
    # left then (`plan_paid` was paid before). Paying early covers its months in order.
    plan_from: Mapped[date | None]
    plan_paid: Mapped[int] = mapped_column(BigInteger, server_default="0")
    # Put aside for its next payment. Declared by me, not computed (see app/pots.py).
    kept: Mapped[int] = mapped_column(BigInteger, server_default="0", default=0)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    payments: Mapped[list["LoanPayment"]] = relationship(
        order_by="LoanPayment.paid_on, LoanPayment.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class LoanPayment(Base):
    __tablename__ = "loan_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    loan_id: Mapped[int] = mapped_column(ForeignKey("loans.id", ondelete="CASCADE"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
    paid_on: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Bill(Base):
    """A payment that comes back on a fixed day, like the phone on the 6th of each month."""

    __tablename__ = "bills"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("repeat <> 'none'", name="repeats"),
        CheckConstraint("kept >= 0", name="kept_not_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    area: Mapped[MoneyArea] = mapped_column(_choice(MoneyArea, "area"))
    name: Mapped[str] = mapped_column(String(120))
    amount: Mapped[int] = mapped_column(BigInteger)
    # Put aside for the next one. Declared by me, not computed (see app/pots.py).
    kept: Mapped[int] = mapped_column(BigInteger, server_default="0", default=0)
    repeat: Mapped[Repeat] = mapped_column(_choice(Repeat, "repeat"))
    due_on: Mapped[date]  # the next one
    anchor_on: Mapped[date]  # the date the repeat is counted from
    # Where it is usually paid from. Paying can choose another.
    account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Income(Base):
    """Money I expect on a schedule, like a salary every Friday. Personal only."""

    __tablename__ = "incomes"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("repeat <> 'none'", name="repeats"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    amount: Mapped[int] = mapped_column(BigInteger)
    repeat: Mapped[Repeat] = mapped_column(_choice(Repeat, "repeat"))
    due_on: Mapped[date]  # the next one
    anchor_on: Mapped[date]  # the date the repeat is counted from
    # Where it usually arrives. Being paid can choose another.
    account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="SET NULL"), index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="SET NULL"), index=True
    )
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Saving(Base):
    """My money that someone else keeps for me. Its total is computed from the moves."""

    __tablename__ = "savings"
    __table_args__ = (
        CheckConstraint(
            "(repeat = 'none' AND plan_amount IS NULL AND due_on IS NULL)"
            " OR (repeat <> 'none' AND plan_amount > 0"
            " AND due_on IS NOT NULL AND anchor_on IS NOT NULL)",
            name="plan_is_whole",
        ),
        CheckConstraint("kept >= 0", name="kept_not_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    # The plan: this much, this often, next on due_on. "none" means whenever I like.
    plan_amount: Mapped[int | None] = mapped_column(BigInteger)
    repeat: Mapped[Repeat] = mapped_column(
        _choice(Repeat, "repeat"), server_default="none", default=Repeat.none
    )
    due_on: Mapped[date | None]
    anchor_on: Mapped[date | None]
    # Put aside for the plan's next one. Declared by me, not computed (see app/pots.py).
    kept: Mapped[int] = mapped_column(BigInteger, server_default="0", default=0)
    note: Mapped[str | None] = mapped_column(Text)
    # Locked: money only goes in, nothing is taken back (like what my uncle keeps).
    locked: Mapped[bool] = mapped_column(server_default=false(), default=False)
    # Hidden: the app doesn't show how much is there, so it is a surprise.
    hidden: Mapped[bool] = mapped_column(server_default=false(), default=False)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    moves: Mapped[list["SavingMove"]] = relationship(
        order_by="SavingMove.moved_on, SavingMove.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
        back_populates="saving",
    )


class SavingMove(Base):
    __tablename__ = "saving_moves"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    saving_id: Mapped[int] = mapped_column(ForeignKey("savings.id", ondelete="CASCADE"), index=True)
    kind: Mapped[MoveKind] = mapped_column(_choice(MoveKind, "kind"))
    amount: Mapped[int] = mapped_column(BigInteger)
    moved_on: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    saving: Mapped[Saving] = relationship(back_populates="moves")


class Project(Base):
    """Freelance work paid by the hour. What it owes me is computed, never stored."""

    __tablename__ = "projects"
    __table_args__ = (CheckConstraint("hourly_rate > 0", name="rate_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    hourly_rate: Mapped[int] = mapped_column(BigInteger)  # cents for one hour
    note: Mapped[str | None] = mapped_column(Text)
    archived: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    payments: Mapped[list["ProjectPayment"]] = relationship(
        order_by="ProjectPayment.paid_on, ProjectPayment.id",
        cascade="all, delete-orphan",
        passive_deletes=True,
        back_populates="project",
    )


class WorkSession(Base):
    """Time worked on a project on one day."""

    __tablename__ = "work_sessions"
    __table_args__ = (
        CheckConstraint("seconds >= 0", name="seconds_not_negative"),
        CheckConstraint("rate > 0", name="rate_positive"),
        Index("ix_work_sessions_project_id_worked_on", "project_id", "worked_on"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"))
    worked_on: Mapped[date]
    seconds: Mapped[int] = mapped_column(server_default="0", default=0)  # finished time
    # The project's price when this time was recorded, so a later price change leaves it alone.
    rate: Mapped[int] = mapped_column(BigInteger)
    # Set while the timer runs. Stopping adds the time since then to `seconds`.
    started_at: Mapped[datetime | None] = mapped_column(SaDateTime(timezone=True))


class ProjectPayment(Base):
    __tablename__ = "project_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    paid_on: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    project: Mapped[Project] = relationship(back_populates="payments")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(
            "(kind = 'transfer') = (transfer_account_id IS NOT NULL)", name="transfer_destination"
        ),
        CheckConstraint("transfer_account_id <> account_id", name="transfer_not_to_itself"),
        CheckConstraint(
            "category_id IS NULL OR kind IN ('income', 'expense')", name="category_kind"
        ),
        # Cash loan movements always belong to a loan.
        CheckConstraint(
            "kind NOT IN ('loan_in', 'loan_out') OR loan_id IS NOT NULL", name="loan_kinds"
        ),
        CheckConstraint(
            "loan_payment_id IS NULL OR loan_id IS NOT NULL", name="loan_payment_has_loan"
        ),
        CheckConstraint(
            "kind NOT IN ('saving_in', 'saving_out') OR saving_move_id IS NOT NULL",
            name="saving_kinds",
        ),
        Index("ix_transactions_occurred_on_id", "occurred_on", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[TransactionKind] = mapped_column(_choice(TransactionKind, "kind"))
    account_id: Mapped[int] = mapped_column(
        ForeignKey("accounts.id", ondelete="RESTRICT"), index=True
    )
    transfer_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="RESTRICT"), index=True
    )
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id", ondelete="RESTRICT"), index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger)
    occurred_on: Mapped[date]
    note: Mapped[str | None] = mapped_column(Text)
    # Set when a loan made this entry; loan_payment_id too when it was one of its payments.
    loan_id: Mapped[int | None] = mapped_column(
        ForeignKey("loans.id", ondelete="CASCADE"), index=True
    )
    loan_payment_id: Mapped[int | None] = mapped_column(
        ForeignKey("loan_payments.id", ondelete="CASCADE"), unique=True
    )
    # Set when a saving or a freelance payment made this entry.
    saving_move_id: Mapped[int | None] = mapped_column(
        ForeignKey("saving_moves.id", ondelete="CASCADE"), unique=True
    )
    project_payment_id: Mapped[int | None] = mapped_column(
        ForeignKey("project_payments.id", ondelete="CASCADE"), unique=True
    )
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    account: Mapped[Account] = relationship(foreign_keys=[account_id])
    transfer_account: Mapped[Account | None] = relationship(foreign_keys=[transfer_account_id])
    category: Mapped[Category | None] = relationship()
    loan: Mapped[Loan | None] = relationship()
    saving_move: Mapped["SavingMove | None"] = relationship()
    project_payment: Mapped["ProjectPayment | None"] = relationship()

    @property
    def owner(self) -> str | None:
        """What made this entry, when it wasn't typed in by hand."""
        if self.loan_id is not None:
            return "loan"
        if self.saving_move_id is not None:
            return "saving"
        if self.project_payment_id is not None:
            return "freelance project"
        return None


class Task(Base):
    """Something to do in personal life. Work is cards, religious is habits."""

    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint(
            "repeat = 'none' OR (due_on IS NOT NULL AND anchor_on IS NOT NULL)",
            name="repeat_needs_date",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    important: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    due_on: Mapped[date | None]
    repeat: Mapped[Repeat] = mapped_column(
        _choice(Repeat, "repeat"), server_default="none", default=Repeat.none
    )
    # The date the repeat is counted from, so "the 31st" survives February.
    anchor_on: Mapped[date | None]
    # Set when a task that does not repeat is finished. Repeating tasks stay open.
    completed_at: Mapped[datetime | None] = mapped_column(SaDateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class TaskCompletion(Base):
    """One finished occurrence of a task."""

    __tablename__ = "task_completions"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[int] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    due_on: Mapped[date | None]  # the occurrence it was for
    completed_on: Mapped[date] = mapped_column(index=True)

    task: Mapped[Task] = relationship()


class DayPart(StrEnum):
    morning = "morning"  # from before dawn
    noon = "noon"
    night = "night"


class Prayer(StrEnum):
    fajr = "fajr"
    dhuhr = "dhuhr"
    asr = "asr"
    maghrib = "maghrib"
    isha = "isha"


class Habit(Base):
    """Something to do on certain days. Once it has past days, a change ends this row and
    starts a new one, so the past keeps showing what was asked at the time."""

    __tablename__ = "habits"
    __table_args__ = (
        CheckConstraint("weekdays IS NULL OR cardinality(weekdays) > 0", name="weekdays_not_empty"),
        CheckConstraint(
            "hijri_days IS NULL OR cardinality(hijri_days) > 0", name="hijri_days_not_empty"
        ),
        CheckConstraint(
            "hijri_days IS NOT NULL OR (hijri_month IS NULL AND NOT hijri_eve)",
            name="hijri_needs_days",
        ),
        CheckConstraint("hijri_month BETWEEN 1 AND 12", name="hijri_month"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    part: Mapped[DayPart | None] = mapped_column(
        Enum(DayPart, native_enum=False, length=10, name="part", create_constraint=True)
    )
    # Which of the five daily prayers it is, if any.
    prayer: Mapped[Prayer | None] = mapped_column(
        Enum(Prayer, native_enum=False, length=10, name="prayer", create_constraint=True)
    )
    fast: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    # Monday is 0. With neither these nor Hijri days it happens once, on starts_on.
    weekdays: Mapped[list[int] | None] = mapped_column(ARRAY(SmallInteger))
    # Days of a Hijri month (None: every month); -1 is its last. With weekdays, both must match.
    hijri_days: Mapped[list[int] | None] = mapped_column(ARRAY(SmallInteger))
    hijri_month: Mapped[int | None] = mapped_column(SmallInteger)
    # It belongs to the night before those days, so it shows on the evening before.
    hijri_eve: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    starts_on: Mapped[date]
    # The last day it happens. Always None when it happens once.
    ends_on: Mapped[date | None]
    # Set when it replaced an earlier version: the day after that one ended. Starting sooner
    # would show both on the same day.
    not_before: Mapped[date | None]
    # A new version copies it, so a changed habit keeps its place in the list.
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class HabitTick(Base):
    """A habit done on a day. What was missed is computed, never stored."""

    __tablename__ = "habit_ticks"

    habit_id: Mapped[int] = mapped_column(
        ForeignKey("habits.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(primary_key=True)


class AimKind(StrEnum):
    gain = "gain"
    stop = "stop"


class Aim(Base):
    """A habit to gain or to stop (the Habits page; `Habit` is a religious act). It waits in
    Later until it has a start, is in Now from then, and is Kept once it has that day too."""

    __tablename__ = "aims"
    __table_args__ = (
        CheckConstraint("kept_on IS NULL OR started_on IS NOT NULL", name="kept_was_started"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    kind: Mapped[AimKind] = mapped_column(_choice(AimKind, "kind"))
    # What he does and when: "After ___, I ___". Needed from the start on.
    plan: Mapped[str | None] = mapped_column(Text)
    position: Mapped[int]  # the order in Later; lower is first
    started_on: Mapped[date | None]  # of this time round: the counts read nothing before it
    kept_on: Mapped[date | None]
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class AimMark(Base):
    """A day a habit to gain was done, or a habit to stop was slipped on."""

    __tablename__ = "aim_marks"

    aim_id: Mapped[int] = mapped_column(ForeignKey("aims.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(primary_key=True)
    note: Mapped[str | None] = mapped_column(Text)  # what set a slip off


class HijriShift(Base):
    """From this day on, the Hijri date is this many days off the calculated one."""

    __tablename__ = "hijri_shifts"

    from_day: Mapped[date] = mapped_column(primary_key=True)
    shift: Mapped[int] = mapped_column(SmallInteger)


class DiaryPage(Base):
    """What was written about a day. An emptied one stays, so its version only goes up."""

    __tablename__ = "diary_pages"

    day: Mapped[date] = mapped_column(primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    version: Mapped[int]


class WorkList(Base):
    """A work board that isn't a freelance project: only a name."""

    __tablename__ = "work_lists"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    archived: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )


class Card(Base):
    """A piece of work on one board: a freelance project or a list, never both."""

    __tablename__ = "cards"
    __table_args__ = (
        CheckConstraint("num_nonnulls(project_id, list_id) = 1", name="one_board"),
        CheckConstraint("(stage = 'done') = (done_on IS NOT NULL)", name="done_has_day"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int | None] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    list_id: Mapped[int | None] = mapped_column(
        ForeignKey("work_lists.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text)
    important: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    due_on: Mapped[date | None]
    stage: Mapped[Stage] = mapped_column(_choice(Stage, "stage"))
    position: Mapped[int]  # lower is higher up in its column
    done_on: Mapped[date | None]  # set exactly while it is done
    created_at: Mapped[datetime] = mapped_column(
        SaDateTime(timezone=True), server_default=func.now()
    )

    project: Mapped[Project | None] = relationship()
    work_list: Mapped[WorkList | None] = relationship()
