from calendar import monthrange
from datetime import date, timedelta

from app.models import Repeat


def add_months(day: date, months: int) -> date:
    """Clamped to the end of a shorter month: Jan 31 + 1 month is Feb 28."""
    years, month0 = divmod(day.month - 1 + months, 12)
    year, month = day.year + years, month0 + 1
    return date(year, month, min(day.day, monthrange(year, month)[1]))


def next_occurrence(repeat: Repeat, anchor: date, after: date) -> date:
    """The first occurrence strictly after `after`, counted from the anchor.

    Counting from the anchor rather than from the last date keeps "the 31st" from sliding
    to the 28th for good after February.
    """
    if repeat is Repeat.daily:
        return after + timedelta(days=1)
    if repeat is Repeat.weekly:
        return anchor + timedelta(weeks=(after - anchor).days // 7 + 1)
    if repeat is Repeat.monthly:
        step, periods = 1, (after.year - anchor.year) * 12 + after.month - anchor.month
    elif repeat is Repeat.yearly:
        step, periods = 12, after.year - anchor.year
    else:
        raise ValueError("a task that does not repeat has no next occurrence")
    candidate = add_months(anchor, periods * step)
    return candidate if candidate > after else add_months(anchor, (periods + 1) * step)


def month_bounds(month: str) -> tuple[date, date]:
    """The first day of a YYYY-MM month and of the month after it."""
    start = date.fromisoformat(f"{month}-01")
    return start, add_months(start, 1)
