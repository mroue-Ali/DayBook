"""Habits to gain or to stop: a few at a time, the rest waiting in order."""

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found
from app.models import Aim, AimKind, AimMark
from app.schemas import AimIn, AimMarkIn, AimOrderIn, AimOut, SlipOut
from app.security.auth import require_user

router = APIRouter(prefix="/api/aims", tags=["aims"], dependencies=[Depends(require_user)])

MOST_NOW = 3
WINDOW = 14  # days a gain is counted over
KEEP_AFTER = 60  # days in Now before Kept is offered
KEEP_WINDOW = 30  # days: a gain needs KEEP_DONE of them, a stop needs KEEP_CLEAN without a slip
KEEP_DONE = 24
KEEP_CLEAN = 30
SLIPS_SHOWN = 30
DAY = timedelta(days=1)
STARTING = 0x41494D53  # the advisory lock a start holds until it commits

State = Literal["now", "later", "kept"]

IN_NOW = (Aim.started_on.is_not(None), Aim.kept_on.is_(None))
IN_LATER = Aim.started_on.is_(None)


def _state(aim: Aim) -> State:
    if aim.started_on is None:
        return "later"
    return "now" if aim.kept_on is None else "kept"


def _out(aim: Aim, marks: list[AimMark], today: date) -> AimOut:
    """`marks` are all of this habit's, newest first. Only those of this time round count."""
    now = _state(aim) == "now"
    start = aim.started_on or today
    days = [m.day for m in marks if now and m.day >= start]
    gain = aim.kind is AimKind.gain
    of = min(WINDOW, (today - start).days + 1) if now and gain else 0
    clean = (today - max([start, *days])).days if now and not gain else None
    held = (
        sum(d > today - KEEP_WINDOW * DAY for d in days) >= KEEP_DONE
        if clean is None
        else clean >= KEEP_CLEAN
    )
    return AimOut(
        id=aim.id,
        title=aim.title,
        kind=aim.kind,
        plan=aim.plan,
        state=_state(aim),
        started_on=aim.started_on,
        kept_on=aim.kept_on,
        today=today in days,
        yesterday=today - DAY in days,
        can_yesterday=now and start < today,
        done=sum(d > today - of * DAY for d in days) if gain else 0,
        of=of,
        clean_days=clean,
        ready=now and (today - start).days >= KEEP_AFTER and held,
        slips=[] if gain else [SlipOut(day=m.day, note=m.note) for m in marks[:SLIPS_SHOWN]],
    )


def _one(db: Session, aim: Aim, today: date) -> AimOut:
    marks = db.scalars(
        select(AimMark).where(AimMark.aim_id == aim.id).order_by(AimMark.day.desc())
    ).all()
    return _out(aim, list(marks), today)


def _locked(db: Session, aim_id: int) -> Aim:
    aim = db.get(Aim, aim_id, with_for_update=True)
    if aim is None:
        raise not_found("Habit")
    return aim


def _last(db: Session) -> int:
    """The place after everything in Later."""
    return (db.scalar(select(func.max(Aim.position)).where(IN_LATER)) or 0) + 1


ORDER = (
    (IN_NOW, (Aim.started_on, Aim.id)),
    ((IN_LATER,), (Aim.position, Aim.id)),
    ((Aim.kept_on.is_not(None),), (Aim.kept_on.desc(), Aim.id.desc())),
)


def _all(db: Session) -> list[Aim]:
    """Now, then Later in its order, then Kept with the newest first."""
    return [
        aim
        for where, order in ORDER
        for aim in db.scalars(select(Aim).where(*where).order_by(*order))
    ]


@router.get("")
def list_aims(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[AimOut]:
    marks: dict[int, list[AimMark]] = {}
    for mark in db.scalars(select(AimMark).order_by(AimMark.day.desc())):
        marks.setdefault(mark.aim_id, []).append(mark)
    today = ctx.today()
    return [_out(aim, marks.get(aim.id, []), today) for aim in _all(db)]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_aim(
    body: AimIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> AimOut:
    aim = Aim(title=body.title, kind=body.kind, plan=body.plan or None, position=_last(db))
    db.add(aim)
    db.commit()
    return _one(db, aim, ctx.today())


@router.put("/order", status_code=status.HTTP_204_NO_CONTENT)
def order_later(body: AimOrderIn, db: Session = Depends(get_db)) -> None:
    later = {aim.id: aim for aim in db.scalars(select(Aim).where(IN_LATER).with_for_update())}
    if len(body.ids) != len(later) or set(body.ids) != set(later):
        raise bad_request("Later has changed")
    for position, aim_id in enumerate(body.ids):
        later[aim_id].position = position
    db.commit()


@router.put("/{aim_id}")
def change_aim(
    aim_id: int,
    body: AimIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> AimOut:
    aim = _locked(db, aim_id)
    plan = body.plan or None
    if plan is None and _state(aim) == "now":
        raise conflict("A habit in Now needs its plan")
    if body.kind is not aim.kind and db.scalar(
        select(AimMark.day).where(AimMark.aim_id == aim.id).limit(1)
    ):
        raise conflict(f"It has days recorded as a {aim.kind.value} habit")
    aim.title, aim.kind, aim.plan = body.title, body.kind, plan
    db.commit()
    return _one(db, aim, ctx.today())


@router.post("/{aim_id}/start")
def start_aim(
    aim_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> AimOut:
    """Into Now, counting from today. One start at a time, so two can't take the last place:
    locking the habits in Now isn't enough, since a waiting start never sees the new one."""
    db.execute(select(func.pg_advisory_xact_lock(STARTING)))
    now = db.scalar(select(func.count()).select_from(Aim).where(*IN_NOW)) or 0
    aim = _locked(db, aim_id)
    if _state(aim) == "now":
        raise conflict("It is already in Now")
    if aim.plan is None:
        raise conflict("Write its plan first")
    if now >= MOST_NOW:
        raise conflict("Three at a time is enough")
    aim.started_on, aim.kept_on = ctx.today(), None
    db.commit()
    return _one(db, aim, ctx.today())


@router.post("/{aim_id}/keep")
def keep_aim(
    aim_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> AimOut:
    aim = _locked(db, aim_id)
    if _state(aim) != "now":
        raise conflict("Only a habit in Now can be kept")
    aim.kept_on = ctx.today()
    db.commit()
    return _one(db, aim, ctx.today())


@router.post("/{aim_id}/later")
def back_to_later(
    aim_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> AimOut:
    """To the end of Later. What was marked stays, for when it starts again."""
    aim = _locked(db, aim_id)
    if _state(aim) == "later":
        raise conflict("It is already in Later")
    aim.position = _last(db)
    aim.started_on = aim.kept_on = None
    db.commit()
    return _one(db, aim, ctx.today())


@router.delete("/{aim_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_aim(aim_id: int, db: Session = Depends(get_db)) -> None:
    db.delete(_locked(db, aim_id))
    db.commit()


def _markable(db: Session, aim_id: int, day: date, today: date) -> Aim:
    aim = _locked(db, aim_id)
    if day not in (today, today - DAY):
        raise conflict("Only today and yesterday can be changed")
    if aim.started_on is None or aim.kept_on is not None:
        raise conflict("That habit isn't in Now")
    if day < aim.started_on:
        raise conflict("It started after that day")
    return aim


@router.put("/{aim_id}/marks/{day}", status_code=status.HTTP_204_NO_CONTENT)
def mark(
    aim_id: int,
    day: date,
    body: AimMarkIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> None:
    """Done that day, or slipped on it. Marking a day again only changes the note."""
    aim = _markable(db, aim_id, day, ctx.today())
    note = (body.note or None) if aim.kind is AimKind.stop else None
    db.execute(
        insert(AimMark)
        .values(aim_id=aim_id, day=day, note=note)
        .on_conflict_do_update(index_elements=["aim_id", "day"], set_={"note": note})
    )
    db.commit()


@router.delete("/{aim_id}/marks/{day}", status_code=status.HTTP_204_NO_CONTENT)
def unmark(
    aim_id: int,
    day: date,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> None:
    _markable(db, aim_id, day, ctx.today())
    row = db.get(AimMark, (aim_id, day))
    if row is not None:
        db.delete(row)
    db.commit()
