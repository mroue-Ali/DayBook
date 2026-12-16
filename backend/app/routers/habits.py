from datetime import date, timedelta

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found
from app.models import Habit, HabitTick
from app.schemas import DayHabitOut, HabitDayOut, HabitIn, HabitMonthOut, HabitOut, Month
from app.security.auth import require_user

router = APIRouter(prefix="/api/habits", tags=["habits"], dependencies=[Depends(require_user)])

DAY = timedelta(days=1)


def happens_on(habit: Habit, day: date) -> bool:
    if habit.weekdays is None:
        return day == habit.starts_on
    return (
        habit.starts_on <= day
        and (habit.ends_on is None or day <= habit.ends_on)
        and day.weekday() in habit.weekdays
    )


def habit_days(db: Session, first: date, until: date) -> list[HabitDayOut]:
    """What each day holds, from `first` up to but not including `until`."""
    habits = db.scalars(
        select(Habit)
        .where(Habit.starts_on < until, or_(Habit.ends_on.is_(None), Habit.ends_on >= first))
        .order_by(Habit.created_at, Habit.id)
    ).all()
    ticks = db.scalars(select(HabitTick).where(HabitTick.day >= first, HabitTick.day < until))
    done = {(tick.habit_id, tick.day) for tick in ticks}
    return [
        HabitDayOut(
            day=day,
            habits=[
                DayHabitOut(id=h.id, title=h.title, notes=h.notes, done=(h.id, day) in done)
                for h in habits
                if happens_on(h, day)
            ],
        )
        for day in (first + DAY * n for n in range((until - first).days))
    ]


def _kept(db: Session, habit: Habit, today: date) -> date:
    """The last day that can't change any more: today once it is ticked, otherwise yesterday."""
    return today if db.get(HabitTick, (habit.id, today)) else today - DAY


def _earliest(habit: Habit, today: date) -> date:
    return max(today, habit.not_before or today)


def _out(db: Session, habit: Habit, today: date) -> HabitOut:
    return HabitOut(
        id=habit.id,
        title=habit.title,
        notes=habit.notes,
        weekdays=habit.weekdays,
        starts_on=habit.starts_on,
        earliest_start=_earliest(habit, today),
        has_past=habit.starts_on <= _kept(db, habit, today),
    )


@router.get("")
def list_habits(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[HabitOut]:
    """The current and upcoming ones."""
    today = ctx.today()
    rows = db.scalars(
        select(Habit)
        .where(Habit.ends_on.is_(None), or_(Habit.weekdays.is_not(None), Habit.starts_on >= today))
        .order_by(Habit.created_at, Habit.id)
    )
    return [_out(db, habit, today) for habit in rows.all()]


@router.get("/today")
def today_and_tomorrow(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[HabitDayOut]:
    today = ctx.today()
    return habit_days(db, today, today + 2 * DAY)


@router.get("/days")
def days(
    month: Month, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> HabitMonthOut:
    return HabitMonthOut(today=ctx.today(), days=habit_days(db, *month_bounds(month)))


@router.post("", status_code=status.HTTP_201_CREATED)
def create_habit(
    body: HabitIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> HabitOut:
    today = ctx.today()
    if body.starts_on < today:
        raise bad_request("It can't start in the past")
    habit = Habit(**body.model_dump())
    habit.notes = body.notes or None
    db.add(habit)
    db.commit()
    return _out(db, habit, today)


def _locked(db: Session, habit_id: int) -> Habit:
    habit = db.get(Habit, habit_id, with_for_update=True)
    if habit is None:
        raise not_found("Habit")
    return habit


def _changeable(db: Session, habit_id: int, today: date) -> tuple[Habit, date]:
    """A habit that can still be changed or stopped, and its last day that can't change."""
    habit = _locked(db, habit_id)
    kept = _kept(db, habit, today)
    if habit.ends_on is not None or (habit.weekdays is None and habit.starts_on < today):
        raise conflict("That habit has ended")
    if habit.weekdays is None and habit.starts_on <= kept:
        raise conflict("Untick it first")
    return habit, kept


@router.put("/{habit_id}")
def change_habit(
    habit_id: int,
    body: HabitIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> HabitOut:
    """Past days keep what they had: a habit that has some ends, and a new one takes over."""
    today = ctx.today()
    habit, kept = _changeable(db, habit_id, today)
    new = (body.title, body.notes or None, body.weekdays)
    if habit.starts_on > kept:
        if body.starts_on < (earliest := _earliest(habit, today)):
            raise bad_request(f"It can't start before {earliest:%d %b}")
        habit.title, habit.notes, habit.weekdays = new
        habit.starts_on = body.starts_on
    elif new != (habit.title, habit.notes, habit.weekdays):
        if body.weekdays is None and body.starts_on <= kept:
            raise bad_request(f"Choose a date after {kept:%d %b}")
        habit.ends_on = kept
        habit = Habit(
            title=body.title,
            notes=body.notes or None,
            weekdays=body.weekdays,
            starts_on=max(body.starts_on, kept + DAY),
            not_before=kept + DAY,
            created_at=habit.created_at,
        )
        db.add(habit)
    db.commit()
    return _out(db, habit, today)


@router.delete("/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
def stop_habit(
    habit_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> None:
    """Delete it, or only end it when it has past days."""
    habit, kept = _changeable(db, habit_id, ctx.today())
    if habit.starts_on > kept:
        db.delete(habit)
    else:
        habit.ends_on = kept
    db.commit()


def _tickable(db: Session, habit_id: int, day: date, today: date) -> None:
    habit = _locked(db, habit_id)
    if day != today:
        raise conflict("Only today can be changed")
    if not happens_on(habit, day):
        raise conflict("That habit isn't on this day")


@router.put("/{habit_id}/ticks/{day}", status_code=status.HTTP_204_NO_CONTENT)
def tick(
    habit_id: int,
    day: date,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> None:
    _tickable(db, habit_id, day, ctx.today())
    db.execute(insert(HabitTick).values(habit_id=habit_id, day=day).on_conflict_do_nothing())
    db.commit()


@router.delete("/{habit_id}/ticks/{day}", status_code=status.HTTP_204_NO_CONTENT)
def untick(
    habit_id: int,
    day: date,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> None:
    _tickable(db, habit_id, day, ctx.today())
    row = db.get(HabitTick, (habit_id, day))
    if row is not None:
        db.delete(row)
    db.commit()
