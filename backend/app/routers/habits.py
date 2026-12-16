from datetime import date, timedelta

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request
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


def _out(db: Session, habit: Habit, today: date) -> HabitOut:
    return HabitOut(
        id=habit.id,
        title=habit.title,
        notes=habit.notes,
        weekdays=habit.weekdays,
        starts_on=habit.starts_on,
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
