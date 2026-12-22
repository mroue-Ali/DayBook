"""Hijri dates, special days, fasts, and the list that is added once."""

from datetime import date
from typing import Any

import pytest
from sqlalchemy import Engine, text

from app import migrate
from app.hijri import HijriCalendar, events

from .conftest import TODAY, Api, FakeClock
from .test_habits import EVERY_DAY, change, habit, month, tick
from .test_migrations import ZONE, old_database  # noqa: F401  (a fixture)


def titles(api: Api, day: str) -> list[str]:
    return [title for title, _ in month(api, day[:7])[day]]


def hijri_habit(api: Api, title: str, days: list[int], **extra: Any) -> Any:
    return habit(api, title, **{"weekdays": None, "hijri_days": days, **extra})


def test_hijri_dates_and_their_limits() -> None:
    calendar = HijriCalendar([])
    assert calendar.on(date(2026, 12, 22)) == (1448, 7, 13, 30)
    assert calendar.on(date(2027, 2, 8)) == (1448, 9, 1, 29)
    assert calendar.on(date(2099, 1, 1)) is None
    assert calendar.on(date(1900, 1, 1)) is None


def test_a_moved_date_applies_from_its_day_on() -> None:
    calendar = HijriCalendar([(date(2026, 12, 22), -1), (date(2026, 12, 24), 0)])
    days = [calendar.on(date(2026, 12, n)) for n in (21, 22, 23, 24)]
    assert [h.day for h in days if h] == [12, 12, 13, 15]


def test_days_of_note() -> None:
    calendar = HijriCalendar([])
    assert events(calendar.on(date(2026, 12, 22))) == ["Birth of Imam Ali (ع)"]
    assert events(calendar.on(date(2026, 12, 23))) == []
    assert events(None) == []


def test_each_day_says_its_hijri_date(api: Api) -> None:
    day = api.get("/habits/today")[0]
    assert day["hijri"] == {"year": 1448, "month": 6, "day": 23}
    assert day["events"] == []
    assert api.get("/habits/days?month=2099-01")["days"][0]["hijri"] is None


def test_hijri_days_of_every_month(api: Api) -> None:
    hijri_habit(api, "White days", [13, 14, 15])
    days = [day for day, rows in month(api).items() if rows]
    assert days == ["2026-12-22", "2026-12-23", "2026-12-24"]
    assert not any(month(api, "2099-01").values())


def test_one_hijri_month_the_night_before_and_from_the_end(api: Api) -> None:
    hijri_habit(api, "Mab'ath", [27], hijri_month=7)
    hijri_habit(api, "Eve", [27], hijri_month=7, hijri_eve=True)
    hijri_habit(api, "Last day", [-1], hijri_month=7)
    rows = {day: [t for t, _ in found] for day, found in month(api, "2027-01").items() if found}
    assert rows == {"2027-01-04": ["Eve"], "2027-01-05": ["Mab'ath"], "2027-01-08": ["Last day"]}
    # The first night of a month: the evening before, whichever length the month has.
    hijri_habit(api, "First night", [1], hijri_month=9, hijri_eve=True)
    assert titles(api, "2027-02-07") == ["First night"]


def test_hijri_days_on_a_weekday(api: Api) -> None:
    hijri_habit(api, "First Thursday", [1, 2, 3, 4, 5, 6, 7], weekdays=[3])
    hijri_habit(api, "Last Thursday", [-7, -6, -5, -4, -3, -2, -1], weekdays=[3])
    rows = {day: [t for t, _ in found] for day, found in month(api).items() if found}
    assert rows == {"2026-12-03": ["Last Thursday"], "2026-12-10": ["First Thursday"]}


def test_moving_the_date_keeps_past_days(api: Api, clock: FakeClock) -> None:
    clock.advance(days=19)  # 22 December, 13 Rajab
    hijri_habit(api, "Fast", [13], starts_on="2026-12-22")
    clock.advance(days=1)
    api.post("/habits/hijri", {"by": -1}, status=204)
    days = api.get("/habits/days?month=2026-12")["days"]
    assert [d["hijri"]["day"] for d in days[20:24]] == [12, 13, 13, 14]
    api.post("/habits/hijri", {"by": 1}, status=204)
    assert api.get("/habits/today")[0]["hijri"]["day"] == 14
    api.post("/habits/hijri", {"by": 1}, status=204)
    api.post("/habits/hijri", {"by": 1}, status=204)
    api.post("/habits/hijri", {"by": 1}, status=409)
    api.post("/habits/hijri", {"by": 2}, status=422)


def test_no_repeating_fast_on_eid_or_ashura(api: Api) -> None:
    habit(api, "Daily fast", fast=True)
    habit(api, "Quran")
    assert titles(api, "2027-03-09") == ["Quran"]  # Eid al-Fitr
    assert titles(api, "2027-03-10") == ["Daily fast", "Quran"]
    assert titles(api, "2027-05-16") == ["Quran"]  # Eid al-Adha
    assert titles(api, "2027-06-15") == ["Quran"]  # Ashura


def test_only_ramadans_fast_in_ramadan(api: Api) -> None:
    habit(api, "Thursday fast", weekdays=[3], fast=True)
    hijri_habit(api, "Ramadan", list(range(1, 31)), hijri_month=9, fast=True)
    assert titles(api, "2027-02-11") == ["Ramadan"]
    assert titles(api, "2027-02-04") == ["Thursday fast"]


def test_a_day_shows_its_most_specific_fast(api: Api, clock: FakeClock) -> None:
    clock.advance(days=19)
    today = "2026-12-22"
    weekly = habit(api, "Tuesday fast", weekdays=[1], fast=True, starts_on=today)
    assert titles(api, today) == ["Tuesday fast"]
    hijri_habit(api, "White days", [13, 14, 15], fast=True, starts_on=today)
    assert titles(api, today) == ["White days"]
    # One that is already ticked stays.
    tick(api, weekly, today)
    assert month(api)[today] == [("Tuesday fast", True)]


def test_parts_and_which_ones_are_daily(api: Api) -> None:
    habit(api, "Fajr", part="morning")
    hijri_habit(api, "Rare", [23])
    rows = api.get("/habits/today")[0]["habits"]
    assert [(h["title"], h["part"], h["daily"]) for h in rows] == [
        ("Fajr", "morning", True),
        ("Rare", None, False),
    ]


def test_bad_hijri_habits_are_refused(api: Api) -> None:
    for extra in ({"hijri_days": []}, {"hijri_days": [0]}, {"hijri_days": [31]}):
        habit(api, status=422, **{"weekdays": None, **extra})
    hijri_habit(api, "x", [1], hijri_month=13, status=422)
    habit(api, part="lunch", status=422)
    # Without Hijri days the rest means nothing.
    row = habit(api, hijri_month=7, hijri_eve=True)
    assert (row["hijri_month"], row["hijri_eve"]) == (None, False)


def test_a_hijri_habit_repeats_when_changed_and_stopped(api: Api, clock: FakeClock) -> None:
    row = hijri_habit(api, "Fast", [13], hijri_month=7)
    clock.advance(days=2)
    assert [h["title"] for h in api.get("/habits")] == ["Fast"]
    extra = {"hijri_days": [13], "hijri_month": 7}
    assert change(api, row, **extra)["id"] == row["id"]
    new = change(api, row, **extra, part="noon")
    assert (new["part"], new["starts_on"]) == ("noon", "2026-12-05")
    api.delete(f"/habits/{new['id']}")
    assert api.get("/habits") == []


def upgraded(engine: Engine) -> list[Any]:
    migrate.upgrade(engine.url.render_as_string(hide_password=False), ZONE)
    with engine.connect() as db:
        return list(db.execute(text("SELECT * FROM habits ORDER BY id")).all())


@pytest.mark.parametrize("old_database", ["0009"], indirect=True)
def test_the_full_list_is_added_once(old_database: Engine) -> None:  # noqa: F811
    with old_database.begin() as db:
        for title in ("قراءة صفحة من القرآن", "Fasting"):
            db.execute(
                text("INSERT INTO habits (title, weekdays, starts_on) VALUES (:t, :w, :d)"),
                {"t": title, "w": EVERY_DAY, "d": date.fromisoformat(TODAY)},
            )
    rows = upgraded(old_database)
    assert [(r.title, r.fast) for r in rows[:2]] == [
        ("قراءة صفحة من القرآن", False),
        ("Fasting", True),
    ]
    added = rows[2:]
    names = [r.title for r in added]
    assert len(names) == len(set(names)) > 50
    assert "A page of Quran" not in names  # already there under another name
    assert {"Fajr prayer", "Dua Kumayl", "Dua al-Tawassul", "Friday ghusl"} <= set(names)
    assert all(r.part in ("morning", "noon", "night") for r in added)
    assert all(r.weekdays or r.hijri_days for r in added)
    kumayl = next(r for r in added if r.title == "Dua Kumayl")
    assert (kumayl.weekdays, kumayl.part) == ([3], "night")
    assert {r.title: r.prayer for r in added if r.prayer} == {
        "Fajr prayer": "fajr",
        "Dhuhr prayer": "dhuhr",
        "Asr prayer": "asr",
        "Maghrib prayer": "maghrib",
        "Isha prayer": "isha",
    }
