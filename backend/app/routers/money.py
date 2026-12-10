"""Accounts, categories, entries and the per-area summary."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, aliased, joinedload

from app.dates import month_bounds
from app.db import get_db
from app.ledger import (
    area_summary,
    balances,
    commit_unique,
    conflict,
    format_money,
    not_found,
    usable_account,
    usable_category,
)
from app.models import (
    Account,
    Category,
    CategoryKind,
    MoneyArea,
    ProjectPayment,
    SavingMove,
    Transaction,
)
from app.schemas import (
    AccountIn,
    AccountOut,
    AccountPatch,
    CategoryIn,
    CategoryOut,
    CategoryPatch,
    Month,
    SummaryOut,
    TransactionIn,
    TransactionOut,
)
from app.security.auth import require_user

router = APIRouter(prefix="/api", tags=["money"], dependencies=[Depends(require_user)])


# --- accounts ------------------------------------------------------------------------------


def account_out(account: Account, balance: int) -> AccountOut:
    return AccountOut(
        id=account.id,
        area=account.area,
        name=account.name,
        type=account.type,
        opening_balance=account.opening_balance,
        archived=account.archived,
        balance=balance,
    )


@router.get("/accounts")
def list_accounts(db: Session = Depends(get_db)) -> list[AccountOut]:
    current = balances(db)
    return [account_out(a, current[a.id]) for a in db.scalars(select(Account).order_by(Account.id))]


@router.post("/accounts", status_code=status.HTTP_201_CREATED)
def create_account(body: AccountIn, db: Session = Depends(get_db)) -> AccountOut:
    account = Account(**body.model_dump())
    db.add(account)
    commit_unique(db, f"There is already a {body.area} account called {body.name}")
    return account_out(account, account.opening_balance)


@router.patch("/accounts/{account_id}")
def update_account(
    account_id: int, body: AccountPatch, db: Session = Depends(get_db)
) -> AccountOut:
    account = db.get(Account, account_id, with_for_update=True)
    if account is None:
        raise not_found("Account")
    area, changes = account.area, body.changes()
    if changes.get("archived"):
        opening = changes.get("opening_balance", account.opening_balance)
        left = balances(db)[account_id] - account.opening_balance + opening
        if left != 0:
            raise conflict(f"{account.name} still has {format_money(left)}. Move it out first.")
    for key, value in changes.items():
        setattr(account, key, value)
    commit_unique(db, f"There is already a {area} account called {body.name}")
    return account_out(account, balances(db)[account_id])


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: int, db: Session = Depends(get_db)) -> None:
    account = db.get(Account, account_id)
    if account is None:
        raise not_found("Account")
    used = select(Transaction.id).where(
        or_(Transaction.account_id == account_id, Transaction.transfer_account_id == account_id)
    )
    if db.scalar(used.limit(1)) is not None:
        raise conflict(f"{account.name} has entries, so it can only be archived")
    db.delete(account)
    db.commit()


# --- categories ----------------------------------------------------------------------------


@router.get("/categories")
def list_categories(db: Session = Depends(get_db)) -> list[CategoryOut]:
    rows = db.scalars(select(Category).order_by(Category.id))
    return [CategoryOut.model_validate(c) for c in rows]


@router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(body: CategoryIn, db: Session = Depends(get_db)) -> CategoryOut:
    category = Category(**body.model_dump())
    db.add(category)
    commit_unique(db, f"There is already a {body.area} {body.kind} category called {body.name}")
    return CategoryOut.model_validate(category)


@router.patch("/categories/{category_id}")
def update_category(
    category_id: int, body: CategoryPatch, db: Session = Depends(get_db)
) -> CategoryOut:
    category = db.get(Category, category_id)
    if category is None:
        raise not_found("Category")
    for key, value in body.changes().items():
        setattr(category, key, value)
    commit_unique(db, f"There is already a category called {body.name}")
    return CategoryOut.model_validate(category)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: int, db: Session = Depends(get_db)) -> None:
    category = db.get(Category, category_id)
    if category is None:
        raise not_found("Category")
    used = select(Transaction.id).where(Transaction.category_id == category_id)
    if db.scalar(used.limit(1)) is not None:
        raise conflict(f"{category.name} has entries, so it can only be archived")
    db.delete(category)
    db.commit()


# --- entries -------------------------------------------------------------------------------


def transaction_out(row: Transaction) -> TransactionOut:
    return TransactionOut(
        id=row.id,
        kind=row.kind,
        area=row.account.area,
        account_id=row.account_id,
        account_name=row.account.name,
        transfer_account_id=row.transfer_account_id,
        transfer_account_name=row.transfer_account.name if row.transfer_account else None,
        transfer_area=row.transfer_account.area if row.transfer_account else None,
        category_id=row.category_id,
        category_name=row.category.name if row.category else None,
        amount=row.amount,
        occurred_on=row.occurred_on,
        note=row.note,
        loan_id=row.loan_id,
        loan_counterparty=row.loan.counterparty if row.loan else None,
        saving_name=row.saving_move.saving.name if row.saving_move else None,
        project_name=row.project_payment.project.name if row.project_payment else None,
    )


def _apply(db: Session, row: Transaction, body: TransactionIn) -> None:
    """Check that the entry's accounts and category fit, then copy it onto the row."""
    account = usable_account(db, body.account_id, current=row.account_id)
    if body.transfer_account_id is not None:
        usable_account(db, body.transfer_account_id, current=row.transfer_account_id)
    if body.category_id is not None:
        usable_category(
            db,
            body.category_id,
            area=account.area,
            kind=CategoryKind(body.kind.value),
            current=row.category_id,
        )
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    row.note = body.note or None


def _hand_made(db: Session, transaction_id: int) -> Transaction:
    row = db.get(Transaction, transaction_id, with_for_update=True)
    if row is None:
        raise not_found("Entry")
    if row.owner is not None:
        raise conflict(f"This entry belongs to a {row.owner}. Change it from there.")
    return row


@router.get("/transactions")
def list_transactions(
    area: MoneyArea, month: Month, db: Session = Depends(get_db)
) -> list[TransactionOut]:
    start, end = month_bounds(month)
    source, destination = aliased(Account), aliased(Account)
    rows = db.scalars(
        select(Transaction)
        .join(source, source.id == Transaction.account_id)
        .outerjoin(destination, destination.id == Transaction.transfer_account_id)
        .where(
            or_(source.area == area, destination.area == area),
            Transaction.occurred_on >= start,
            Transaction.occurred_on < end,
        )
        .options(
            joinedload(Transaction.account),
            joinedload(Transaction.transfer_account),
            joinedload(Transaction.category),
            joinedload(Transaction.loan),
            joinedload(Transaction.saving_move).joinedload(SavingMove.saving),
            joinedload(Transaction.project_payment).joinedload(ProjectPayment.project),
        )
        .order_by(Transaction.occurred_on.desc(), Transaction.id.desc())
    )
    return [transaction_out(row) for row in rows]


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
def create_transaction(body: TransactionIn, db: Session = Depends(get_db)) -> TransactionOut:
    row = Transaction()
    _apply(db, row, body)
    db.add(row)
    db.commit()
    return transaction_out(row)


@router.put("/transactions/{transaction_id}")
def update_transaction(
    transaction_id: int, body: TransactionIn, db: Session = Depends(get_db)
) -> TransactionOut:
    row = _hand_made(db, transaction_id)
    _apply(db, row, body)
    db.commit()
    db.refresh(row)
    return transaction_out(row)


@router.delete("/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(transaction_id: int, db: Session = Depends(get_db)) -> None:
    db.delete(_hand_made(db, transaction_id))
    db.commit()


@router.get("/summary")
def summary(area: MoneyArea, month: Month, db: Session = Depends(get_db)) -> SummaryOut:
    return area_summary(db, area, *month_bounds(month))
