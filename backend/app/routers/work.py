"""Work boards. Every freelance project is one, and so is every work list."""

from datetime import date, timedelta
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session, contains_eager

from app.db import AppContext, get_context, get_db
from app.ledger import conflict, not_found
from app.models import Card, Project, Stage, WorkList
from app.schemas import BoardOut, BoardRef, CardIn, CardOut, CardPatch, ListIn, ListPatch, MoveIn
from app.security.auth import require_user

router = APIRouter(prefix="/api/work", tags=["work"], dependencies=[Depends(require_user)])

# How long finished cards stay on the board before they count as older.
RECENT = timedelta(days=30)

type Owner = Project | WorkList

DONE_ORDER = (Card.done_on.desc(), Card.position, Card.id)


def _on(owner: Owner) -> ColumnElement[bool]:
    return Card.project_id == owner.id if isinstance(owner, Project) else Card.list_id == owner.id


def _board_of(card: Card) -> Owner:
    return cast(Owner, card.project or card.work_list)  # ck_cards_one_board


def _out(card: Card, owner: Owner) -> CardOut:
    return CardOut(
        id=card.id,
        project_id=card.project_id,
        list_id=card.list_id,
        board=owner.name,
        title=card.title,
        notes=card.notes,
        important=card.important,
        due_on=card.due_on,
        stage=card.stage,
        done_on=card.done_on,
    )


def _board_out(db: Session, owner: Owner, today: date) -> BoardOut:
    cards: list[Card] = []
    total = db.scalar(select(func.count()).where(_on(owner))) or 0
    older = 0
    if not owner.archived:
        recent = Card.done_on >= today - RECENT
        cards += db.scalars(
            select(Card)
            .where(_on(owner), Card.stage != Stage.done)
            .order_by(Card.position, Card.id)
        )
        cards += db.scalars(select(Card).where(_on(owner), recent).order_by(*DONE_ORDER))
        older = total - len(cards)
    return BoardOut(
        project_id=owner.id if isinstance(owner, Project) else None,
        list_id=owner.id if isinstance(owner, WorkList) else None,
        name=owner.name,
        archived=owner.archived,
        total=total,
        older_done=older,
        cards=[_out(card, owner) for card in cards],
    )


def _owner(db: Session, ref: BoardRef) -> Owner:
    """The board, locked, so two changes can't number its cards at once."""
    owner: Owner | None
    if ref.project_id is not None:
        owner = db.get(Project, ref.project_id, with_for_update=True)
    else:
        owner = db.get(WorkList, ref.list_id, with_for_update=True)
    if owner is None:
        raise not_found("Board")
    return owner


def _open(owner: Owner) -> Owner:
    if owner.archived:
        raise conflict("That board is archived")
    return owner


def _card(db: Session, card_id: int) -> tuple[Card, Owner]:
    """A card that can be changed, and its board."""
    card = db.get(Card, card_id, with_for_update=True)
    if card is None:
        raise not_found("Card")
    return card, _open(_board_of(card))


def _top(db: Session, owner: Owner, stage: Stage) -> int:
    first = db.scalar(select(func.min(Card.position)).where(_on(owner), Card.stage == stage))
    return 0 if first is None else first - 1


def _shown(db: Session, *where: ColumnElement[bool]) -> list[Card]:
    """Cards on boards that aren't archived."""
    return list(
        db.scalars(
            select(Card)
            .outerjoin(Card.project)
            .outerjoin(Card.work_list)
            .where(func.coalesce(Project.archived, WorkList.archived).is_(False), *where)
            .options(contains_eager(Card.project), contains_eager(Card.work_list))
            .order_by(Card.due_on, Card.important.desc(), Card.id)
        )
    )


def due_cards(db: Session, day: date) -> list[CardOut]:
    """What is due by a day and not done."""
    rows = _shown(db, Card.stage != Stage.done, Card.due_on <= day)
    return [_out(card, _board_of(card)) for card in rows]


def cards_done(db: Session, day: date) -> list[CardOut]:
    return [_out(card, _board_of(card)) for card in _shown(db, Card.done_on == day)]


@router.get("")
def list_boards(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[BoardOut]:
    owners: list[Owner] = [
        *db.scalars(select(Project).order_by(Project.created_at, Project.id)),
        *db.scalars(select(WorkList).order_by(WorkList.created_at, WorkList.id)),
    ]
    return [_board_out(db, owner, ctx.today()) for owner in owners]


@router.get("/done")
def list_done(ref: Annotated[BoardRef, Query()], db: Session = Depends(get_db)) -> list[CardOut]:
    """Every finished card of a board."""
    owner = _owner(db, ref)
    rows = db.scalars(
        select(Card).where(_on(owner), Card.stage == Stage.done).order_by(*DONE_ORDER)
    )
    return [_out(card, owner) for card in rows]


# --- cards ---------------------------------------------------------------------------------


@router.post("/cards", status_code=status.HTTP_201_CREATED)
def create_card(
    body: CardIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> CardOut:
    owner = _open(_owner(db, body))
    card = Card(
        **body.model_dump(),
        position=_top(db, owner, body.stage),
        done_on=ctx.today() if body.stage is Stage.done else None,
    )
    card.notes = body.notes or None
    db.add(card)
    db.commit()
    return _out(card, owner)


@router.patch("/cards/{card_id}")
def update_card(card_id: int, body: CardPatch, db: Session = Depends(get_db)) -> CardOut:
    card, owner = _card(db, card_id)
    for key, value in body.changes().items():
        setattr(card, key, value)
    card.notes = card.notes or None
    db.commit()
    return _out(card, owner)


@router.delete("/cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_card(card_id: int, db: Session = Depends(get_db)) -> None:
    card, _ = _card(db, card_id)
    db.delete(card)
    db.commit()


@router.post("/cards/{card_id}/move")
def move_card(
    card_id: int,
    body: MoveIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> CardOut:
    """To a place in a column of any board. Finished cards are ordered by day, so a card
    moved to Done goes on top."""
    owner = _open(_owner(db, body))
    card, _ = _card(db, card_id)
    if body.stage is Stage.done:
        card.position = _top(db, owner, Stage.done)
        card.done_on = card.done_on or ctx.today()
    else:
        column = list(
            db.scalars(
                select(Card)
                .where(_on(owner), Card.stage == body.stage, Card.id != card.id)
                .order_by(Card.position, Card.id)
                .with_for_update()
            )
        )
        place = len(column)
        if body.before_id is not None:
            ids = [other.id for other in column]
            if body.before_id not in ids:
                raise conflict("That column has changed")
            place = ids.index(body.before_id)
        column.insert(place, card)
        for position, row in enumerate(column):
            row.position = position
        card.done_on = None
    card.stage = body.stage
    card.project_id, card.list_id = body.project_id, body.list_id
    db.commit()
    return _out(card, owner)


# --- lists ---------------------------------------------------------------------------------


@router.post("/lists", status_code=status.HTTP_201_CREATED)
def create_list(
    body: ListIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> BoardOut:
    row = WorkList(name=body.name, archived=False)
    db.add(row)
    db.commit()
    return _board_out(db, row, ctx.today())


@router.patch("/lists/{list_id}")
def update_list(
    list_id: int,
    body: ListPatch,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> BoardOut:
    row = _owner(db, BoardRef(list_id=list_id))
    for key, value in body.changes().items():
        setattr(row, key, value)
    db.commit()
    return _board_out(db, row, ctx.today())


@router.delete("/lists/{list_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_list(list_id: int, db: Session = Depends(get_db)) -> None:
    """Its cards go with it (ON DELETE CASCADE)."""
    db.delete(_owner(db, BoardRef(list_id=list_id)))
    db.commit()
