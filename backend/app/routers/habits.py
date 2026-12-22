from datetime import date, timedelta

from fastapi import APIRouter, Depends, status
from sqlalchemy import or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.hijri import HijriCalendar, events
from app.ledger import bad_request, conflict, not_found
from app.models import Habit, HabitTick, HijriShift
from app.schemas import (
    DayHabitOut,
    HabitDayOut,
    HabitIn,
    HabitMonthOut,
    HabitOut,
    HijriMoveIn,
    HijriOut,
    Month,
)
from app.security.auth import require_user

router = APIRouter(prefix="/api/habits", tags=["habits"], dependencies=[Depends(require_user)])

DAY = timedelta(days=1)


RAMADAN = 9
ASHURA = (1, 10)
EIDS = ((10, 1), (12, 10))
MOST_MOVED = 2  # days


def _once(habit: Habit) -> bool:
    return habit.weekdays is None and habit.hijri_days is None


def _can_fast(habit: Habit, day: date, calendar: HijriCalendar) -> bool:
    """Fasting is forbidden on the Eids and disliked on Ashura; Ramadan has its own fast."""
    hijri = calendar.on(day)
    if hijri is None:
        return True
    if (hijri.month, hijri.day) in EIDS:
        return False
    if (hijri.month, hijri.day) == ASHURA or hijri.month == RAMADAN:
        return habit.hijri_month == hijri.month
    return True


def happens_on(habit: Habit, day: date, calendar: HijriCalendar) -> bool:
    if _once(habit):
        return day == habit.starts_on
    if day < habit.starts_on or (habit.ends_on is not None and day > habit.ends_on):
        return False
    if habit.weekdays is not None and day.weekday() not in habit.weekdays:
        return False
    if habit.hijri_days is not None:
        hijri = calendar.on(day, eve=habit.hijri_eve)
        if hijri is None or not hijri.is_one_of(habit.hijri_days):
            return False
        if habit.hijri_month not in (None, hijri.month):
            return False
    return not habit.fast or _can_fast(habit, day, calendar)


def _daily(habit: Habit) -> bool:
    return habit.hijri_days is None and habit.weekdays is not None and len(habit.weekdays) == 7


def _one_fast(habits: list[Habit], ticked: set[int]) -> list[Habit]:
    """A day has one fast: the ticked one, or else the one most specific to it."""

    def rank(habit: Habit) -> tuple[bool, bool, bool, bool, bool]:
        return (
            habit.id in ticked,
            _once(habit),
            habit.hijri_month is not None,
            habit.hijri_days is not None,
            not _daily(habit),
        )

    fasts = [h for h in habits if h.fast]
    if len(fasts) < 2:
        return habits
    kept = max(fasts, key=rank)
    return [h for h in habits if not h.fast or h is kept or h.id in ticked]


def habit_days(db: Session, first: date, until: date) -> list[HabitDayOut]:
    """What each day holds, from `first` up to but not including `until`."""
    habits = db.scalars(
        select(Habit)
        .where(Habit.starts_on < until, or_(Habit.ends_on.is_(None), Habit.ends_on >= first))
        .order_by(Habit.created_at, Habit.id)
    ).all()
    ticks = db.scalars(select(HabitTick).where(HabitTick.day >= first, HabitTick.day < until))
    done: dict[date, set[int]] = {}
    for tick in ticks:
        done.setdefault(tick.day, set()).add(tick.habit_id)
    calendar = HijriCalendar.load(db)
    result = []
    for day in (first + DAY * n for n in range((until - first).days)):
        ticked = done.get(day, set())
        hijri = calendar.on(day)
        result.append(
            HabitDayOut(
                day=day,
                hijri=hijri and HijriOut.model_validate(hijri),
                events=events(hijri),
                habits=[
                    DayHabitOut(
                        id=h.id,
                        title=h.title,
                        notes=h.notes,
                        done=h.id in ticked,
                        part=h.part,
                        prayer=h.prayer,
                        daily=_daily(h),
                    )
                    for h in _one_fast([h for h in habits if happens_on(h, day, calendar)], ticked)
                ],
            )
        )
    return result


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
        part=habit.part,
        prayer=habit.prayer,
        fast=habit.fast,
        hijri_days=habit.hijri_days,
        hijri_month=habit.hijri_month,
        hijri_eve=habit.hijri_eve,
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
        .where(
            Habit.ends_on.is_(None),
            or_(
                Habit.weekdays.is_not(None),
                Habit.hijri_days.is_not(None),
                Habit.starts_on >= today,
            ),
        )
        .order_by(Habit.created_at, Habit.id)
    )
    return [_out(db, habit, today) for habit in rows.all()]


@router.get("/today")
def today_and_tomorrow(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[HabitDayOut]:
    today = ctx.today()
    return habit_days(db, today, today + 2 * DAY)


@router.get("/week")
def last_seven_days(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[HabitDayOut]:
    today = ctx.today()
    return habit_days(db, today - 6 * DAY, today + DAY)


@router.get("/days")
def days(
    month: Month, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> HabitMonthOut:
    return HabitMonthOut(today=ctx.today(), days=habit_days(db, *month_bounds(month)))


@router.post("/hijri", status_code=status.HTTP_204_NO_CONTENT)
def move_hijri_date(
    body: HijriMoveIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> None:
    """Make the Hijri date a day earlier or later, from today on."""
    today = ctx.today()
    shift = HijriCalendar.load(db).shift(today) + body.by
    if abs(shift) > MOST_MOVED:
        raise conflict(f"It can't be more than {MOST_MOVED} days off the calculated date")
    db.merge(HijriShift(from_day=today, shift=shift))
    db.commit()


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
    if habit.ends_on is not None or (_once(habit) and habit.starts_on < today):
        raise conflict("That habit has ended")
    if _once(habit) and habit.starts_on <= kept:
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
    new = {**body.model_dump(exclude={"starts_on"}), "notes": body.notes or None}
    if habit.starts_on > kept:
        if body.starts_on < (earliest := _earliest(habit, today)):
            raise bad_request(f"It can't start before {earliest:%d %b}")
        for name, value in new.items():
            setattr(habit, name, value)
        habit.starts_on = body.starts_on
    elif any(getattr(habit, name) != value for name, value in new.items()):
        if body.once and body.starts_on <= kept:
            raise bad_request(f"Choose a date after {kept:%d %b}")
        habit.ends_on = kept
        habit = Habit(
            **new,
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
    if day not in (today, today - DAY):
        raise conflict("Only today and yesterday can be changed")
    if not happens_on(habit, day, HijriCalendar.load(db)):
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
