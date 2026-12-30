"""Request and response bodies. Amounts are whole cents."""

from datetime import date
from typing import Annotated, Any, ClassVar, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.models import (
    AccountType,
    AimKind,
    CategoryKind,
    DayPart,
    LoanDirection,
    LoanKind,
    MoneyArea,
    MoveKind,
    Prayer,
    Repeat,
    Stage,
    TransactionKind,
)
from app.security.passwords import MIN_PASSWORD_LENGTH

MAX_CENTS = 10**13  # $100 billion, and still exact as a JavaScript number

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Counterparty = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
Amount = Annotated[int, Field(strict=True, gt=0, le=MAX_CENTS)]
Balance = Annotated[int, Field(strict=True, ge=-MAX_CENTS, le=MAX_CENTS)]
Day = Annotated[date, Field(ge=date(1900, 1, 1), le=date(2100, 12, 31))]
Month = Annotated[str, Field(pattern=r"^(19|20)\d\d-(0[1-9]|1[0-2])$")]


class Patch(BaseModel):
    """Only the fields that were sent change. Sending null is allowed only for `nullable`."""

    nullable: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="before")
    @classmethod
    def _no_stray_nulls(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for key, value in data.items():
                if value is None and key in cls.model_fields and key not in cls.nullable:
                    raise ValueError(f"{key} can't be empty")
        return data

    def changes(self) -> dict[str, Any]:
        return self.model_dump(exclude_unset=True)


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- sign-in -------------------------------------------------------------------------------


class LoginIn(BaseModel):
    username: Annotated[str, Field(max_length=60)]
    password: Annotated[str, Field(max_length=1000)]


class PasswordIn(BaseModel):
    current_password: Annotated[str, Field(max_length=1000)]
    new_password: Annotated[str, Field(min_length=MIN_PASSWORD_LENGTH, max_length=1000)]


class MeOut(Out):
    username: str


# --- money ---------------------------------------------------------------------------------


class AccountIn(BaseModel):
    area: MoneyArea
    name: Name
    type: AccountType
    opening_balance: Balance = 0


class AccountPatch(Patch):
    name: Name | None = None
    type: AccountType | None = None
    opening_balance: Balance | None = None
    archived: bool | None = None


class AccountOut(Out):
    id: int
    area: MoneyArea
    name: str
    type: AccountType
    opening_balance: int
    archived: bool
    balance: int


class CategoryIn(BaseModel):
    area: MoneyArea
    kind: CategoryKind
    name: Name


class CategoryPatch(Patch):
    name: Name | None = None
    archived: bool | None = None


class CategoryOut(Out):
    id: int
    area: MoneyArea
    kind: CategoryKind
    name: str
    archived: bool


class TransactionIn(BaseModel):
    kind: Literal[TransactionKind.income, TransactionKind.expense, TransactionKind.transfer]
    account_id: int
    transfer_account_id: int | None = None
    category_id: int | None = None
    amount: Amount
    occurred_on: Day
    note: Note | None = None

    @model_validator(mode="after")
    def _transfer_accounts(self) -> Self:
        if self.kind is TransactionKind.transfer:
            if self.transfer_account_id is None:
                raise ValueError("Choose the account the money goes to")
            if self.transfer_account_id == self.account_id:
                raise ValueError("Choose two different accounts")
            if self.category_id is not None:
                raise ValueError("A transfer has no category")
        elif self.transfer_account_id is not None:
            raise ValueError("Only a transfer has a second account")
        return self


class TransactionOut(Out):
    id: int
    kind: TransactionKind
    area: MoneyArea
    account_id: int
    account_name: str
    transfer_account_id: int | None
    transfer_account_name: str | None
    transfer_area: MoneyArea | None
    category_id: int | None
    category_name: str | None
    amount: int
    occurred_on: date
    note: str | None
    loan_id: int | None
    loan_counterparty: str | None
    saving_name: str | None
    project_name: str | None


class SummaryOut(Out):
    balance: int
    income: int
    expense: int


# --- loans ---------------------------------------------------------------------------------


class LoanIn(BaseModel):
    area: MoneyArea
    direction: LoanDirection
    kind: LoanKind
    counterparty: Counterparty
    amount: Amount
    started_on: Day
    due_on: Day | None = None
    note: Note | None = None
    # The account the cash came into or left from. Empty: it moved outside my accounts.
    account_id: int | None = None

    @model_validator(mode="after")
    def _bills_move_no_cash(self) -> Self:
        if self.kind is LoanKind.bill and self.account_id is not None:
            raise ValueError("An unpaid bill moves no money until it is paid")
        return self


class LoanPatch(Patch):
    nullable = frozenset({"due_on", "note"})

    counterparty: Counterparty | None = None
    amount: Amount | None = None
    started_on: Day | None = None
    due_on: Day | None = None
    note: Note | None = None


class LoanPaymentIn(BaseModel):
    amount: Amount
    paid_on: Day
    account_id: int | None = None
    category_id: int | None = None


class LoanPaymentOut(Out):
    id: int
    amount: int
    paid_on: date
    account_name: str | None


class LoanOut(Out):
    id: int
    area: MoneyArea
    direction: LoanDirection
    kind: LoanKind
    counterparty: str
    amount: int
    started_on: date
    due_on: date | None
    plan_from: date | None
    plan_paid: int
    kept: int
    note: str | None
    account_name: str | None
    paid: int
    remaining: int
    settled: bool
    payments: list[LoanPaymentOut]


# --- fixed payments ------------------------------------------------------------------------


def _must_repeat(repeat: Repeat | None) -> Repeat | None:
    if repeat is Repeat.none:
        raise ValueError("Choose how often it comes back")
    return repeat


class BillIn(BaseModel):
    area: MoneyArea
    name: Counterparty
    amount: Amount
    repeat: Repeat
    due_on: Day  # the next one
    account_id: int | None = None
    category_id: int | None = None
    note: Note | None = None

    _repeats = field_validator("repeat")(_must_repeat)


class BillPatch(Patch):
    nullable = frozenset({"account_id", "category_id", "note"})

    name: Counterparty | None = None
    amount: Amount | None = None
    repeat: Repeat | None = None
    due_on: Day | None = None
    account_id: int | None = None
    category_id: int | None = None
    note: Note | None = None

    _repeats = field_validator("repeat")(_must_repeat)


class OccurrenceIn(BaseModel):
    # The one being paid or skipped, so a double tap can't take the next one too.
    due_on: date


class BillPayIn(OccurrenceIn):
    # Left empty, these come from the fixed payment itself and from today.
    amount: Amount | None = None
    paid_on: Day | None = None
    account_id: int | None = None


class BillOut(Out):
    id: int
    area: MoneyArea
    name: str
    amount: int
    repeat: Repeat
    due_on: date
    kept: int
    account_id: int | None
    category_id: int | None
    note: str | None


class KeptIn(BaseModel):
    """What is put aside for the next one, set by hand."""

    kept: Annotated[int, Field(strict=True, ge=0, le=MAX_CENTS)]


# --- expected income -----------------------------------------------------------------------


class IncomeIn(BaseModel):
    name: Counterparty
    amount: Amount
    repeat: Repeat
    due_on: Day  # the next one
    account_id: int | None = None
    category_id: int | None = None
    note: Note | None = None

    _repeats = field_validator("repeat")(_must_repeat)


class IncomePatch(Patch):
    nullable = frozenset({"account_id", "category_id", "note"})

    name: Counterparty | None = None
    amount: Amount | None = None
    repeat: Repeat | None = None
    due_on: Day | None = None
    account_id: int | None = None
    category_id: int | None = None
    note: Note | None = None

    _repeats = field_validator("repeat")(_must_repeat)


class KeepIn(BaseModel):
    """Part of a salary put aside for one payment, loan or saving."""

    bill_id: int | None = None
    loan_id: int | None = None
    saving_id: int | None = None
    amount: Amount

    @model_validator(mode="after")
    def _one_target(self) -> Self:
        if sum(x is not None for x in (self.bill_id, self.loan_id, self.saving_id)) != 1:
            raise ValueError("A keep is for exactly one payment, loan or saving")
        return self


class IncomeReceivedIn(OccurrenceIn):
    # Left empty, these come from the expected income itself and from today.
    amount: Amount | None = None
    received_on: Day | None = None
    account_id: int | None = None
    keeps: Annotated[list[KeepIn], Field(max_length=500)] = []


class IncomeOut(Out):
    id: int
    name: str
    amount: int
    repeat: Repeat
    due_on: date
    account_id: int | None
    category_id: int | None
    note: str | None


# --- savings -------------------------------------------------------------------------------


class SavingIn(BaseModel):
    name: Counterparty
    plan_amount: Amount | None = None
    repeat: Repeat = Repeat.none
    due_on: Day | None = None
    note: Note | None = None
    locked: bool = False
    hidden: bool = False

    @model_validator(mode="after")
    def _plan_is_whole(self) -> Self:
        if self.repeat is Repeat.none:
            self.plan_amount = self.due_on = None
        elif self.plan_amount is None or self.due_on is None:
            raise ValueError("A plan needs an amount and its next date")
        return self


class SavingPatch(Patch):
    nullable = frozenset({"plan_amount", "due_on", "note"})

    name: Counterparty | None = None
    plan_amount: Amount | None = None
    repeat: Repeat | None = None
    due_on: Day | None = None
    note: Note | None = None
    locked: bool | None = None
    hidden: bool | None = None


class SavingMoveIn(BaseModel):
    kind: MoveKind
    amount: Amount
    moved_on: Day
    # Empty: the money moved outside my accounts.
    account_id: int | None = None
    # Set when this is the plan's next one, so the plan moves on (and only once).
    planned_for: date | None = None

    @model_validator(mode="after")
    def _only_deposits_are_planned(self) -> Self:
        if self.kind is MoveKind.withdrawal and self.planned_for is not None:
            raise ValueError("Only adding money can count for the plan")
        return self


class SavingMoveOut(Out):
    id: int
    kind: MoveKind
    amount: int
    moved_on: date
    account_name: str | None


class SavingOut(Out):
    id: int
    name: str
    plan_amount: int | None
    repeat: Repeat
    due_on: date | None
    kept: int
    note: str | None
    locked: bool
    hidden: bool
    balance: int
    moves: list[SavingMoveOut]


# --- freelance -----------------------------------------------------------------------------

Seconds = Annotated[int, Field(strict=True, gt=0, le=86_400)]


class ProjectIn(BaseModel):
    name: Counterparty
    hourly_rate: Amount
    note: Note | None = None


class ProjectPatch(Patch):
    nullable = frozenset({"note"})

    name: Counterparty | None = None
    hourly_rate: Amount | None = None
    note: Note | None = None
    archived: bool | None = None


class SessionIn(BaseModel):
    worked_on: Day
    seconds: Seconds


class SessionPatch(Patch):
    worked_on: Day | None = None
    seconds: Seconds | None = None


class SessionOut(Out):
    id: int
    worked_on: date
    seconds: int  # up to now, when it is still running
    rate: int
    amount: int
    running_since: AwareDatetime | None


# A freelance payment has the same shape as a loan's.
ProjectPaymentIn = LoanPaymentIn
ProjectPaymentOut = LoanPaymentOut


class ProjectOut(Out):
    id: int
    name: str
    hourly_rate: int
    note: str | None
    archived: bool
    seconds: int
    earned: int
    paid: int
    pending: int  # below zero when the client paid ahead
    running_since: AwareDatetime | None
    payments: list[ProjectPaymentOut]


# --- todos ---------------------------------------------------------------------------------


class TaskIn(BaseModel):
    title: Title
    notes: Note | None = None
    important: bool = False
    due_on: Day | None = None
    repeat: Repeat = Repeat.none

    @model_validator(mode="after")
    def _repeat_needs_a_date(self) -> Self:
        if self.repeat is not Repeat.none and self.due_on is None:
            raise ValueError("Choose the first date it repeats from")
        return self


class TaskPatch(Patch):
    nullable = frozenset({"notes", "due_on"})

    title: Title | None = None
    notes: Note | None = None
    important: bool | None = None
    due_on: Day | None = None
    repeat: Repeat | None = None


class TaskOut(Out):
    id: int
    title: str
    notes: str | None
    important: bool
    due_on: date | None
    repeat: Repeat


class CompleteIn(BaseModel):
    # The occurrence being finished, so a double tap can't finish the next one too.
    due_on: date | None


class DoneOut(Out):
    id: int
    task_id: int
    title: str
    repeat: Repeat
    due_on: date | None
    completed_on: date
    can_undo: bool


# --- habits --------------------------------------------------------------------------------

Weekday = Annotated[int, Field(strict=True, ge=0, le=6)]  # Monday is 0
# Negative ones count from the end of the month.
HijriDay = Annotated[int, Field(strict=True, ge=-30, le=30)]


class HabitIn(BaseModel):
    title: Title
    notes: Note | None = None
    weekdays: Annotated[list[Weekday], Field(min_length=1)] | None
    starts_on: Day
    part: DayPart | None = None
    prayer: Prayer | None = None
    fast: bool = False
    hijri_days: Annotated[list[HijriDay], Field(min_length=1)] | None = None
    hijri_month: Annotated[int, Field(strict=True, ge=1, le=12)] | None = None
    hijri_eve: bool = False

    @field_validator("weekdays", "hijri_days")
    @classmethod
    def _in_order(cls, value: list[int] | None) -> list[int] | None:
        return None if value is None else sorted(set(value))

    @model_validator(mode="after")
    def _hijri_is_whole(self) -> Self:
        if self.hijri_days is None:
            self.hijri_month, self.hijri_eve = None, False
        elif 0 in self.hijri_days:
            raise ValueError("A month has no day 0")
        return self

    @property
    def once(self) -> bool:
        return self.weekdays is None and self.hijri_days is None


class HijriMoveIn(BaseModel):
    by: Literal[-1, 1]


class HabitOut(Out):
    id: int
    title: str
    notes: str | None
    weekdays: list[int] | None
    starts_on: date
    part: DayPart | None
    prayer: Prayer | None
    fast: bool
    hijri_days: list[int] | None
    hijri_month: int | None
    hijri_eve: bool
    earliest_start: date
    has_past: bool  # a change makes a new version, and it can only be stopped


class DayHabitOut(Out):
    id: int
    title: str
    notes: str | None
    done: bool
    part: DayPart | None
    prayer: Prayer | None
    daily: bool  # it comes every day, so it isn't special to this one


class HijriOut(Out):
    year: int
    month: int
    day: int


class HabitDayOut(Out):
    day: date
    hijri: HijriOut | None
    events: list[str]
    habits: list[DayHabitOut]


class HabitMonthOut(Out):
    today: date
    days: list[HabitDayOut]


# --- diary ---------------------------------------------------------------------------------


class DiaryIn(BaseModel):
    text: Annotated[str, Field(max_length=200_000)]
    version: Annotated[int, Field(strict=True, ge=0)]  # the one it was written on top of


class DiaryOut(Out):
    day: date
    text: str
    version: int  # 0: nothing was ever written


class DiarySearchIn(BaseModel):
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class DiaryFoundOut(Out):
    day: date
    snippet: str


# --- habits to gain or stop ---------------------------------------------------------------


class AimIn(BaseModel):
    title: Title
    kind: AimKind
    plan: Note = ""


class AimOrderIn(BaseModel):
    ids: list[int]  # all of Later, in its new order


class AimMarkIn(BaseModel):
    note: Note = ""  # what set a slip off


class SlipOut(Out):
    day: date
    note: str | None


class AimOut(Out):
    id: int
    title: str
    kind: AimKind
    plan: str | None
    state: Literal["now", "later", "kept"]
    started_on: date | None
    kept_on: date | None
    today: bool  # marked: done for a gain, slipped for a stop
    yesterday: bool
    can_yesterday: bool
    done: int  # a gain in Now: the days done of the last `of`
    of: int
    clean_days: int | None  # a stop in Now: the days since the last slip
    ready: bool  # it has held long enough to be offered for Kept
    slips: list[SlipOut]


# --- work ----------------------------------------------------------------------------------


class BoardRef(BaseModel):
    """A board is a freelance project or a work list."""

    project_id: int | None = None
    list_id: int | None = None

    @model_validator(mode="after")
    def _one_board(self) -> Self:
        if (self.project_id is None) == (self.list_id is None):
            raise ValueError("Choose one board")
        return self


class CardIn(BoardRef):
    title: Title
    notes: Note | None = None
    important: bool = False
    due_on: Day | None = None
    stage: Stage = Stage.todo


class CardPatch(Patch):
    nullable = frozenset({"notes", "due_on"})

    title: Title | None = None
    notes: Note | None = None
    important: bool | None = None
    due_on: Day | None = None


class MoveIn(BoardRef):
    stage: Stage
    before_id: int | None = None  # the card it goes above; None is the end


class CardOut(Out):
    id: int
    project_id: int | None
    list_id: int | None
    board: str
    title: str
    notes: str | None
    important: bool
    due_on: date | None
    stage: Stage
    done_on: date | None


class ListIn(BaseModel):
    name: Counterparty


class ListPatch(Patch):
    name: Counterparty | None = None
    archived: bool | None = None


class BoardOut(Out):
    project_id: int | None
    list_id: int | None
    name: str
    archived: bool
    total: int  # every card, also the ones not sent
    older_done: int
    cards: list[CardOut]  # none while archived


# --- today ---------------------------------------------------------------------------------


class TodayOut(Out):
    date: date
    personal: SummaryOut
    business: SummaryOut
    i_owe: int
    owed_to_me: int
    loans_due: list[LoanOut]
    bills_due: list[BillOut]
    saved: int
    savings_due: list[SavingOut]
    freelance_pending: int
    tasks: list[TaskOut]
    done_today: list[DoneOut]
    cards: list[CardOut]
    cards_done: list[CardOut]
