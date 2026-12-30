"""Expected income: money that comes on a schedule, like a salary every Friday."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.dates import next_occurrence
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found, usable_account, usable_category
from app.models import (
    Bill,
    Category,
    CategoryKind,
    Income,
    Loan,
    MoneyArea,
    Saving,
    Transaction,
    TransactionKind,
)
from app.pots import must_be_personal, set_pot
from app.schemas import (
    IncomeIn,
    IncomeOut,
    IncomePatch,
    IncomeReceivedIn,
    KeepIn,
    OccurrenceIn,
)
from app.security.auth import require_user

router = APIRouter(prefix="/api/incomes", tags=["incomes"], dependencies=[Depends(require_user)])

PERSONAL = MoneyArea.personal


def _locked(db: Session, income_id: int, due_on: object = None) -> Income:
    """The expected income, locked. With `due_on`, only if that one is still the next."""
    income = db.get(Income, income_id, with_for_update=True)
    if income is None:
        raise not_found("Expected income")
    if due_on is not None and income.due_on != due_on:
        raise conflict("That one is already done")
    return income


def _saved(db: Session, income: Income) -> IncomeOut:
    db.commit()
    return IncomeOut.model_validate(income)


def _move_on(income: Income) -> None:
    # One period at a time, so a salary that wasn't marked is still shown as expected.
    income.due_on = next_occurrence(income.repeat, income.anchor_on, income.due_on)


def _keep(db: Session, keep: KeepIn) -> None:
    """Add part of a salary to one pot. More than it needs is left out."""
    target: Bill | Loan | Saving | None
    if keep.bill_id is not None:
        target = db.get(Bill, keep.bill_id, with_for_update=True)
    elif keep.loan_id is not None:
        target = db.get(Loan, keep.loan_id, with_for_update=True)
    else:
        target = db.get(Saving, keep.saving_id, with_for_update=True)
    if target is None:
        raise not_found("What this is kept for")
    must_be_personal(target)
    set_pot(target, target.kept + keep.amount)


@router.get("")
def list_incomes(db: Session = Depends(get_db)) -> list[IncomeOut]:
    """Soonest first."""
    rows = db.scalars(select(Income).order_by(Income.due_on, Income.id))
    return [IncomeOut.model_validate(row) for row in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_income(body: IncomeIn, db: Session = Depends(get_db)) -> IncomeOut:
    if body.account_id is not None:
        usable_account(db, body.account_id, area=PERSONAL)
    if body.category_id is not None:
        usable_category(db, body.category_id, area=PERSONAL, kind=CategoryKind.income)
    income = Income(**body.model_dump(), anchor_on=body.due_on)
    income.note = body.note or None
    db.add(income)
    return _saved(db, income)


@router.patch("/{income_id}")
def update_income(income_id: int, body: IncomePatch, db: Session = Depends(get_db)) -> IncomeOut:
    income = _locked(db, income_id)
    changes = body.changes()
    if changes.get("account_id") is not None:
        usable_account(db, changes["account_id"], area=PERSONAL, current=income.account_id)
    if changes.get("category_id") is not None:
        usable_category(
            db,
            changes["category_id"],
            area=PERSONAL,
            kind=CategoryKind.income,
            current=income.category_id,
        )
    if "due_on" in changes and changes["due_on"] != income.due_on:
        income.anchor_on = changes["due_on"]
    for key, value in changes.items():
        setattr(income, key, value)
    income.note = income.note or None
    return _saved(db, income)


@router.delete("/{income_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_income(income_id: int, db: Session = Depends(get_db)) -> None:
    """The income it already recorded stays: those are ordinary entries."""
    db.delete(_locked(db, income_id))
    db.commit()


@router.post("/{income_id}/received")
def receive_income(
    income_id: int,
    body: IncomeReceivedIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> IncomeOut:
    """I got paid: record the income, put aside what I keep from it, move to the next date."""
    income = _locked(db, income_id, body.due_on)
    account_id = body.account_id or income.account_id
    if account_id is None:
        raise bad_request("Choose the account it goes to")
    usable_account(db, account_id, area=PERSONAL)
    category = db.get(Category, income.category_id) if income.category_id else None
    db.add(
        Transaction(
            kind=TransactionKind.income,
            account_id=account_id,
            category_id=category.id if category and not category.archived else None,
            amount=body.amount or income.amount,
            occurred_on=body.received_on or ctx.today(),
            note=income.name,
        )
    )
    for keep in body.keeps:
        _keep(db, keep)
    _move_on(income)
    return _saved(db, income)


@router.post("/{income_id}/skip")
def skip_income(income_id: int, body: OccurrenceIn, db: Session = Depends(get_db)) -> IncomeOut:
    """Move to the next date without recording anything."""
    income = _locked(db, income_id, body.due_on)
    _move_on(income)
    return _saved(db, income)
