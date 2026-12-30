from collections.abc import Iterable

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.db import AppContext, get_context, get_db
from app.ledger import (
    bad_request,
    conflict,
    format_money,
    not_found,
    usable_account,
    usable_category,
)
from app.models import (
    CategoryKind,
    Loan,
    LoanDirection,
    LoanKind,
    LoanPayment,
    MoneyArea,
    Transaction,
    TransactionKind,
)
from app.pots import must_be_personal, set_pot, spend
from app.schemas import KeptIn, LoanIn, LoanOut, LoanPatch, LoanPaymentIn, LoanPaymentOut
from app.security.auth import require_user

router = APIRouter(prefix="/api/loans", tags=["loans"], dependencies=[Depends(require_user)])


def opening_kind(loan: Loan) -> TransactionKind:
    """How cash moves when a cash loan starts."""
    if loan.direction is LoanDirection.i_owe:
        return TransactionKind.loan_in
    return TransactionKind.loan_out


def payment_kind(loan: Loan) -> TransactionKind:
    """How cash moves when a loan is paid.

    A bill's payment is the first time its money moves, so it counts as income or expense.
    Repaying a cash loan only returns what came in or went out when it started.
    """
    i_owe = loan.direction is LoanDirection.i_owe
    if loan.kind is LoanKind.bill:
        return TransactionKind.expense if i_owe else TransactionKind.income
    return TransactionKind.loan_out if i_owe else TransactionKind.loan_in


def paid_total(loan: Loan) -> int:
    return sum(p.amount for p in loan.payments)


def loans_out(db: Session, loans: Iterable[Loan]) -> list[LoanOut]:
    loans = list(loans)
    entries = db.scalars(
        select(Transaction)
        .where(Transaction.loan_id.in_([loan.id for loan in loans]))
        .options(joinedload(Transaction.account))
    ).all()
    opening = {e.loan_id: e.account.name for e in entries if e.loan_payment_id is None}
    paid_from = {e.loan_payment_id: e.account.name for e in entries if e.loan_payment_id}
    result = []
    for loan in loans:
        paid = paid_total(loan)
        payments = [
            LoanPaymentOut(
                id=p.id, amount=p.amount, paid_on=p.paid_on, account_name=paid_from.get(p.id)
            )
            for p in loan.payments
        ]
        result.append(
            LoanOut(
                id=loan.id,
                area=loan.area,
                direction=loan.direction,
                kind=loan.kind,
                counterparty=loan.counterparty,
                amount=loan.amount,
                started_on=loan.started_on,
                due_on=loan.due_on,
                plan_from=loan.plan_from,
                plan_paid=loan.plan_paid,
                kept=loan.kept,
                note=loan.note,
                account_name=opening.get(loan.id),
                paid=paid,
                remaining=loan.amount - paid,
                settled=paid >= loan.amount,
                payments=payments,
            )
        )
    return result


def all_loans(db: Session, area: MoneyArea | None = None) -> list[LoanOut]:
    """Open loans first (soonest due, then undated), settled ones last."""
    query = select(Loan).options(selectinload(Loan.payments))
    if area is not None:
        query = query.where(Loan.area == area)
    rows = loans_out(db, db.scalars(query))
    return sorted(rows, key=lambda r: (r.settled, r.due_on is None, r.due_on or r.started_on, r.id))


def _locked(db: Session, loan_id: int) -> Loan:
    """The loan, locked so two payments at once can't both fit into what remains."""
    loan = db.get(Loan, loan_id, with_for_update=True)
    if loan is None:
        raise not_found("Loan")
    return loan


def _saved(db: Session, loan: Loan) -> LoanOut:
    db.commit()
    db.refresh(loan, ["payments"])
    return loans_out(db, [loan])[0]


@router.get("")
def list_loans(area: MoneyArea | None = None, db: Session = Depends(get_db)) -> list[LoanOut]:
    return all_loans(db, area)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_loan(
    body: LoanIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> LoanOut:
    loan = Loan(**body.model_dump(exclude={"account_id"}))
    loan.note = body.note or None
    if loan.due_on is not None:
        loan.plan_from, loan.plan_paid = ctx.today(), 0
    if body.account_id is not None:
        usable_account(db, body.account_id, area=body.area)
    db.add(loan)
    if body.account_id is not None:
        db.flush()
        db.add(
            Transaction(
                kind=opening_kind(loan),
                account_id=body.account_id,
                amount=loan.amount,
                occurred_on=loan.started_on,
                loan_id=loan.id,
            )
        )
    return _saved(db, loan)


@router.patch("/{loan_id}")
def update_loan(
    loan_id: int,
    body: LoanPatch,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> LoanOut:
    loan = _locked(db, loan_id)
    paid = paid_total(loan)
    if body.amount is not None and body.amount < paid:
        raise conflict(f"{format_money(paid)} is already paid, so it can't be less than that")
    changes = body.changes()
    # A new due date or amount is a new plan, made today for what is left now. Only then.
    replan = any(k in changes and changes[k] != getattr(loan, k) for k in ("due_on", "amount"))
    for key, value in changes.items():
        setattr(loan, key, value)
    if replan:
        loan.plan_from = ctx.today() if loan.due_on is not None else None
        loan.plan_paid = paid
    loan.note = loan.note or None
    opening = db.scalar(
        select(Transaction).where(
            Transaction.loan_id == loan_id, Transaction.loan_payment_id.is_(None)
        )
    )
    if opening is not None:
        opening.amount = loan.amount
        opening.occurred_on = loan.started_on
    set_pot(loan, loan.kept)
    return _saved(db, loan)


@router.put("/{loan_id}/kept")
def keep_for_loan(loan_id: int, body: KeptIn, db: Session = Depends(get_db)) -> LoanOut:
    """Set by hand what is put aside for its next payment."""
    loan = _locked(db, loan_id)
    must_be_personal(loan)
    set_pot(loan, body.kept)
    return _saved(db, loan)


@router.delete("/{loan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_loan(loan_id: int, db: Session = Depends(get_db)) -> None:
    """Its payments and every entry it made go with it (ON DELETE CASCADE)."""
    db.delete(_locked(db, loan_id))
    db.commit()


@router.post("/{loan_id}/payments", status_code=status.HTTP_201_CREATED)
def add_payment(loan_id: int, body: LoanPaymentIn, db: Session = Depends(get_db)) -> LoanOut:
    loan = _locked(db, loan_id)
    remaining = loan.amount - paid_total(loan)
    if body.amount > remaining:
        raise conflict(f"Only {format_money(remaining)} is left to pay")
    kind = payment_kind(loan)

    if body.account_id is not None:
        usable_account(db, body.account_id, area=loan.area)
    if body.category_id is not None:
        if loan.kind is not LoanKind.bill:
            raise bad_request("Repaying a cash loan isn't income or expense, so it has no category")
        if body.account_id is None:
            raise bad_request("Choose the account too, or leave the category empty")
        usable_category(db, body.category_id, area=loan.area, kind=CategoryKind(kind.value))

    payment = LoanPayment(loan_id=loan.id, amount=body.amount, paid_on=body.paid_on)
    loan.payments.append(payment)
    spend(loan, body.amount)
    if body.account_id is not None:
        db.flush()
        db.add(
            Transaction(
                kind=kind,
                account_id=body.account_id,
                category_id=body.category_id,
                amount=body.amount,
                occurred_on=body.paid_on,
                loan_id=loan.id,
                loan_payment_id=payment.id,
            )
        )
    return _saved(db, loan)


@router.delete("/{loan_id}/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(loan_id: int, payment_id: int, db: Session = Depends(get_db)) -> None:
    payment = db.get(LoanPayment, payment_id)
    if payment is None or payment.loan_id != loan_id:
        raise not_found("Payment")
    db.delete(payment)
    db.commit()
