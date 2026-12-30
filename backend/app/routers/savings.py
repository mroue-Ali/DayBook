"""Savings: my own money that someone else keeps for me."""

from collections.abc import Iterable

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.dates import next_occurrence
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, format_money, not_found, usable_account
from app.models import (
    MoneyArea,
    MoveKind,
    Repeat,
    Saving,
    SavingMove,
    Transaction,
    TransactionKind,
)
from app.pots import set_pot, spend
from app.schemas import KeptIn, SavingIn, SavingMoveIn, SavingMoveOut, SavingOut, SavingPatch
from app.security.auth import require_user

router = APIRouter(prefix="/api/savings", tags=["savings"], dependencies=[Depends(require_user)])


def saved_total(saving: Saving) -> int:
    return sum(m.amount if m.kind is MoveKind.deposit else -m.amount for m in saving.moves)


def savings_out(db: Session, savings: Iterable[Saving]) -> list[SavingOut]:
    savings = list(savings)
    move_ids = [move.id for saving in savings for move in saving.moves]
    entries = db.scalars(
        select(Transaction)
        .where(Transaction.saving_move_id.in_(move_ids))
        .options(joinedload(Transaction.account))
    )
    account = {entry.saving_move_id: entry.account.name for entry in entries}
    return [
        SavingOut(
            id=saving.id,
            name=saving.name,
            plan_amount=saving.plan_amount,
            repeat=saving.repeat,
            due_on=saving.due_on,
            kept=saving.kept,
            note=saving.note,
            locked=saving.locked,
            hidden=saving.hidden,
            balance=saved_total(saving),
            moves=[
                SavingMoveOut(
                    id=m.id,
                    kind=m.kind,
                    amount=m.amount,
                    moved_on=m.moved_on,
                    account_name=account.get(m.id),
                )
                for m in saving.moves
            ],
        )
        for saving in savings
    ]


def all_savings(db: Session) -> list[SavingOut]:
    query = select(Saving).options(selectinload(Saving.moves)).order_by(Saving.id)
    return savings_out(db, db.scalars(query))


def _locked(db: Session, saving_id: int) -> Saving:
    """Locked so two moves at once can't both fit into what is saved."""
    saving = db.get(Saving, saving_id, with_for_update=True)
    if saving is None:
        raise not_found("Saving")
    return saving


def _saved(db: Session, saving: Saving) -> SavingOut:
    db.commit()
    db.refresh(saving, ["moves"])
    return savings_out(db, [saving])[0]


@router.get("")
def list_savings(db: Session = Depends(get_db)) -> list[SavingOut]:
    return all_savings(db)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_saving(body: SavingIn, db: Session = Depends(get_db)) -> SavingOut:
    saving = Saving(**body.model_dump(), anchor_on=body.due_on)
    saving.note = body.note or None
    db.add(saving)
    return _saved(db, saving)


@router.patch("/{saving_id}")
def update_saving(saving_id: int, body: SavingPatch, db: Session = Depends(get_db)) -> SavingOut:
    saving = _locked(db, saving_id)
    previous_due = saving.due_on
    for key, value in body.changes().items():
        setattr(saving, key, value)
    saving.note = saving.note or None
    if saving.repeat is Repeat.none:
        saving.plan_amount = saving.due_on = saving.anchor_on = None
    elif saving.plan_amount is None or saving.due_on is None:
        raise bad_request("A plan needs an amount and its next date")
    elif saving.due_on != previous_due:
        saving.anchor_on = saving.due_on
    set_pot(saving, saving.kept)
    return _saved(db, saving)


@router.put("/{saving_id}/kept")
def keep_for_saving(saving_id: int, body: KeptIn, db: Session = Depends(get_db)) -> SavingOut:
    """Set by hand what is put aside for the plan's next one."""
    saving = _locked(db, saving_id)
    set_pot(saving, body.kept)
    return _saved(db, saving)


@router.delete("/{saving_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saving(saving_id: int, db: Session = Depends(get_db)) -> None:
    """Its moves and every entry it made go with it (ON DELETE CASCADE)."""
    db.delete(_locked(db, saving_id))
    db.commit()


@router.post("/{saving_id}/moves", status_code=status.HTTP_201_CREATED)
def add_move(
    saving_id: int,
    body: SavingMoveIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> SavingOut:
    """Put money in or take it back. Neither is income or expense: it stays my money."""
    saving = _locked(db, saving_id)
    deposit = body.kind is MoveKind.deposit
    balance = saved_total(saving)
    if not deposit and saving.locked:
        raise conflict("This saving is locked: money only goes in")
    if not deposit and body.amount > balance:
        raise conflict(f"Only {format_money(balance)} is saved there")
    if body.planned_for is not None and saving.due_on != body.planned_for:
        raise conflict("That one is already added")
    if body.account_id is not None:
        usable_account(db, body.account_id, area=MoneyArea.personal)

    move = SavingMove(
        saving_id=saving.id, kind=body.kind, amount=body.amount, moved_on=body.moved_on
    )
    db.add(move)
    if deposit:
        spend(saving, body.amount)
    if body.account_id is not None:
        db.flush()
        db.add(
            Transaction(
                kind=TransactionKind.saving_out if deposit else TransactionKind.saving_in,
                account_id=body.account_id,
                amount=body.amount,
                occurred_on=body.moved_on,
                saving_move_id=move.id,
            )
        )
    if saving.due_on is not None and saving.anchor_on is not None and body.planned_for:
        # After today, so weeks that were missed don't pile up.
        after = max(ctx.today(), saving.due_on)
        saving.due_on = next_occurrence(saving.repeat, saving.anchor_on, after)
    return _saved(db, saving)


@router.delete("/{saving_id}/moves/{move_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_move(saving_id: int, move_id: int, db: Session = Depends(get_db)) -> None:
    saving = _locked(db, saving_id)
    move = db.get(SavingMove, move_id)
    if move is None or move.saving_id != saving_id:
        raise not_found("Move")
    if move.kind is MoveKind.deposit and saved_total(saving) < move.amount:
        raise conflict("Some of this was already taken back. Remove that first.")
    db.delete(move)
    db.commit()
