"""Hijri dates, and what each day of the Hijri year is known for (Twelver Shia).

Dates come from the Umm al-Qura calendar. Sightings differ by a day, so they can be moved from
a certain day on. Names and dates were read in WikiShia and its sources on 2026-12-22; where
those disagree, this uses the date WikiShia gives.
"""

from collections.abc import Sequence
from datetime import date, timedelta
from typing import NamedTuple

from hijridate import Gregorian
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import HijriShift


class Hijri(NamedTuple):
    year: int
    month: int
    day: int
    length: int  # days in the month

    def is_one_of(self, days: Sequence[int]) -> bool:
        """Negative days count from the end of the month: -1 is its last day."""
        return self.day in days or self.day - self.length - 1 in days


class HijriCalendar:
    def __init__(self, shifts: Sequence[tuple[date, int]]) -> None:
        self._shifts = sorted(shifts, reverse=True)
        self._known: dict[tuple[date, int], Hijri | None] = {}

    @classmethod
    def load(cls, db: Session) -> "HijriCalendar":
        rows = db.execute(select(HijriShift.from_day, HijriShift.shift)).all()
        return cls([(day, shift) for day, shift in rows])

    def shift(self, day: date) -> int:
        return next((shift for start, shift in self._shifts if start <= day), 0)

    def on(self, day: date, *, eve: bool = False) -> Hijri | None:
        """None when out of the calendar's range. `eve`: the date that starts at sunset."""
        moved = self.shift(day) + eve
        key = (day, moved)
        if key not in self._known:
            try:
                found = Gregorian.fromdate(day + timedelta(days=moved)).to_hijri()
                self._known[key] = Hijri(found.year, found.month, found.day, found.month_length())
            except OverflowError:
                self._known[key] = None
        return self._known[key]


EVENTS: dict[tuple[int, int], str] = {
    (1, 1): "Start of the mourning of Muharram",
    (1, 2): "Imam al-Husayn (ع) reaches Karbala",
    (1, 9): "Tasu'a",
    (1, 10): "Ashura: martyrdom of Imam al-Husayn (ع)",
    (1, 25): "Martyrdom of Imam al-Sajjad (ع)",
    (2, 7): "Birth of Imam al-Kazim (ع)",
    (2, 20): "Arbaeen",
    (2, 28): "Death of the Prophet (ص) and martyrdom of Imam al-Hasan (ع)",
    (2, -1): "Martyrdom of Imam al-Rida (ع)",
    (3, 8): "Martyrdom of Imam al-Askari (ع)",
    (3, 17): "Birth of the Prophet (ص) and of Imam al-Sadiq (ع)",
    (4, 8): "Birth of Imam al-Askari (ع)",
    (5, 13): "Martyrdom of Lady Fatima (ع), first date",
    (6, 3): "Martyrdom of Lady Fatima (ع), second date",
    (6, 13): "Death of Umm al-Banin",
    (6, 20): "Birth of Lady Fatima (ع)",
    (7, 1): "Birth of Imam al-Baqir (ع)",
    (7, 3): "Martyrdom of Imam al-Hadi (ع)",
    (7, 10): "Birth of Imam al-Jawad (ع)",
    (7, 13): "Birth of Imam Ali (ع)",
    (7, 15): "Death of Lady Zaynab (ع)",
    (7, 25): "Martyrdom of Imam al-Kazim (ع)",
    (7, 27): "Mab'ath",
    (8, 3): "Birth of Imam al-Husayn (ع)",
    (8, 4): "Birth of al-Abbas (ع)",
    (8, 5): "Birth of Imam al-Sajjad (ع)",
    (8, 11): "Birth of Ali al-Akbar (ع)",
    (8, 15): "Birth of Imam al-Mahdi (عج)",
    (9, 1): "Start of Ramadan",
    (9, 10): "Death of Lady Khadija (ع), and martyrdom of Sayyid Ali Khamenei",
    (9, 15): "Birth of Imam al-Hasan (ع)",
    (9, 19): "Imam Ali (ع) is struck",
    (9, 21): "Martyrdom of Imam Ali (ع)",
    (10, 1): "Eid al-Fitr",
    (10, 25): "Martyrdom of Imam al-Sadiq (ع)",
    (11, 11): "Birth of Imam al-Rida (ع)",
    (11, 25): "Dahw al-Ard",
    (11, -1): "Martyrdom of Imam al-Jawad (ع)",
    (12, 1): "Marriage of Imam Ali and Lady Fatima (ع)",
    (12, 7): "Martyrdom of Imam al-Baqir (ع)",
    (12, 9): "Day of Arafa",
    (12, 10): "Eid al-Adha",
    (12, 15): "Birth of Imam al-Hadi (ع)",
    (12, 18): "Eid al-Ghadir",
    (12, 24): "Day of Mubahala",
}


def events(day: Hijri | None) -> list[str]:
    if day is None:
        return []
    keys = ((day.month, day.day), (day.month, day.day - day.length - 1))
    return [EVENTS[key] for key in keys if key in EVENTS]
