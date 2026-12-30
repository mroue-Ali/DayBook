"""Fixed payments: the ones that come back on the same day, like the phone every month."""

from datetime import date

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.dates import next_occurrence
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found, usable_account, usable_category
from app.models import Bill, Category, CategoryKind, MoneyArea, Transaction, TransactionKind
from app.pots import must_be_personal, set_pot
from app.schemas import BillIn, BillOut, BillPatch, BillPayIn, KeptIn, OccurrenceIn
from app.security.auth import require_user

router = APIRouter(prefix="/api/bills", tags=["bills"], dependencies=[Depends(require_user)])


def all_bills(
    db: Session, *, area: MoneyArea | None = None, due_by: date | None = None
) -> list[BillOut]:
    """Soonest first."""
    query = select(Bill).order_by(Bill.due_on, Bill.id)
    if area is not None:
        query = query.where(Bill.area == area)
    if due_by is not None:
        query = query.where(Bill.due_on <= due_by)
    return [BillOut.model_validate(bill) for bill in db.scalars(query)]


def _locked(db: Session, bill_id: int, due_on: date | None = None) -> Bill:
    """The fixed payment, locked. With `due_on`, only if that one is still the next."""
    bill = db.get(Bill, bill_id, with_for_update=True)
    if bill is None:
        raise not_found("Fixed payment")
    if due_on is not None and bill.due_on != due_on:
        raise conflict("That one is already done")
    return bill


def _saved(db: Session, bill: Bill) -> BillOut:
    db.commit()
    return BillOut.model_validate(bill)


def _move_on(bill: Bill) -> None:
    # One period at a time, so a payment that was missed is still shown as late.
    bill.due_on = next_occurrence(bill.repeat, bill.anchor_on, bill.due_on)


@router.get("")
def list_bills(area: MoneyArea | None = None, db: Session = Depends(get_db)) -> list[BillOut]:
    return all_bills(db, area=area)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_bill(body: BillIn, db: Session = Depends(get_db)) -> BillOut:
    if body.account_id is not None:
        usable_account(db, body.account_id, area=body.area)
    if body.category_id is not None:
        usable_category(db, body.category_id, area=body.area, kind=CategoryKind.expense)
    bill = Bill(**body.model_dump(), anchor_on=body.due_on)
    bill.note = body.note or None
    db.add(bill)
    return _saved(db, bill)


@router.patch("/{bill_id}")
def update_bill(bill_id: int, body: BillPatch, db: Session = Depends(get_db)) -> BillOut:
    bill = _locked(db, bill_id)
    changes = body.changes()
    if changes.get("account_id") is not None:
        usable_account(db, changes["account_id"], area=bill.area, current=bill.account_id)
    if changes.get("category_id") is not None:
        usable_category(
            db,
            changes["category_id"],
            area=bill.area,
            kind=CategoryKind.expense,
            current=bill.category_id,
        )
    if "due_on" in changes and changes["due_on"] != bill.due_on:
        bill.anchor_on = changes["due_on"]
    for key, value in changes.items():
        setattr(bill, key, value)
    bill.note = bill.note or None
    set_pot(bill, bill.kept)
    return _saved(db, bill)


@router.put("/{bill_id}/kept")
def keep_for_bill(bill_id: int, body: KeptIn, db: Session = Depends(get_db)) -> BillOut:
    """Set by hand what is put aside for the next one."""
    bill = _locked(db, bill_id)
    must_be_personal(bill)
    set_pot(bill, body.kept)
    return _saved(db, bill)


@router.delete("/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_bill(bill_id: int, db: Session = Depends(get_db)) -> None:
    """The expenses it already recorded stay: they are ordinary entries."""
    db.delete(_locked(db, bill_id))
    db.commit()


@router.post("/{bill_id}/pay")
def pay_bill(
    bill_id: int,
    body: BillPayIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> BillOut:
    """Record the expense and move to the next date."""
    bill = _locked(db, bill_id, body.due_on)
    account_id = body.account_id or bill.account_id
    if account_id is None:
        raise bad_request("Choose the account it is paid from")
    usable_account(db, account_id, area=bill.area)
    category = db.get(Category, bill.category_id) if bill.category_id else None
    db.add(
        Transaction(
            kind=TransactionKind.expense,
            account_id=account_id,
            category_id=category.id if category and not category.archived else None,
            amount=body.amount or bill.amount,
            occurred_on=body.paid_on or ctx.today(),
            note=bill.name,
        )
    )
    bill.kept = 0
    _move_on(bill)
    return _saved(db, bill)


@router.post("/{bill_id}/skip")
def skip_bill(bill_id: int, body: OccurrenceIn, db: Session = Depends(get_db)) -> BillOut:
    """Move to the next date without recording anything."""
    bill = _locked(db, bill_id, body.due_on)
    _move_on(bill)
    return _saved(db, bill)
