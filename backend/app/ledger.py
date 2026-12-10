"""The money rules shared by the routes: balances, totals, and which account fits where."""

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Account, Category, CategoryKind, MoneyArea, Transaction, TransactionKind
from app.schemas import SummaryOut

MONEY_IN = (TransactionKind.income, TransactionKind.loan_in, TransactionKind.saving_in)


def format_money(cents: int) -> str:
    return f"{'-' if cents < 0 else ''}${abs(cents) // 100:,}.{abs(cents) % 100:02}"


def bad_request(message: str) -> HTTPException:
    return HTTPException(status.HTTP_400_BAD_REQUEST, message)


def conflict(message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, message)


def not_found(what: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found")


def commit_unique(db: Session, message: str) -> None:
    """Commit, turning a broken uniqueness rule into a readable 409."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise conflict(message) from exc


def balances(db: Session) -> dict[int, int]:
    """The live balance of every account.

    Its own entries and the transfers arriving in it are summed separately on purpose: one
    query joining both would count each entry once per arriving transfer.
    """
    result = dict(db.execute(select(Account.id, Account.opening_balance)).all())
    signed = case((Transaction.kind.in_(MONEY_IN), Transaction.amount), else_=-Transaction.amount)
    own = select(Transaction.account_id, func.sum(signed)).group_by(Transaction.account_id)
    for account_id, total in db.execute(own):
        result[account_id] += int(total)
    arriving = (
        select(Transaction.transfer_account_id, func.sum(Transaction.amount))
        .where(Transaction.transfer_account_id.is_not(None))
        .group_by(Transaction.transfer_account_id)
    )
    for destination_id, total in db.execute(arriving):
        if destination_id is not None:
            result[destination_id] += int(total)
    return result


def area_summary(db: Session, area: MoneyArea, start: date, end: date) -> SummaryOut:
    """What the area holds now, and its income and expenses from `start` up to `end`."""
    current = balances(db)
    area_accounts = db.scalars(select(Account.id).where(Account.area == area))
    totals = dict(
        db.execute(
            select(Transaction.kind, func.sum(Transaction.amount))
            .join(Account, Account.id == Transaction.account_id)
            .where(
                Account.area == area,
                Transaction.occurred_on >= start,
                Transaction.occurred_on < end,
            )
            .group_by(Transaction.kind)
        ).all()
    )
    return SummaryOut(
        balance=sum(current[account_id] for account_id in area_accounts),
        income=int(totals.get(TransactionKind.income, 0)),
        expense=int(totals.get(TransactionKind.expense, 0)),
    )


def usable_account(
    db: Session, account_id: int, *, area: MoneyArea | None = None, current: int | None = None
) -> Account:
    """An account new entries may go to. `current` is the one an edited entry already uses."""
    account = db.get(Account, account_id)
    if account is None:
        raise bad_request("That account doesn't exist")
    if account.archived and account_id != current:
        raise bad_request(f"{account.name} is archived")
    if area is not None and account.area is not area:
        raise bad_request(f"Choose a {area} account. {account.name} is {account.area}.")
    return account


def usable_category(
    db: Session,
    category_id: int,
    *,
    area: MoneyArea,
    kind: CategoryKind,
    current: int | None = None,
) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise bad_request("That category doesn't exist")
    if category.archived and category_id != current:
        raise bad_request(f"{category.name} is archived")
    if category.area is not area or category.kind is not kind:
        raise bad_request(f"{category.name} isn't a category for {area} {kind}")
    return category
