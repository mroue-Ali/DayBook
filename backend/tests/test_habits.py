from typing import Any

from fastapi.testclient import TestClient

from .conftest import TODAY, Api, FakeClock

EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]


def habit(api: Api, title: str = "1 page Quran", status: int = 201, **extra: Any) -> Any:
    body = {"title": title, "weekdays": EVERY_DAY, "starts_on": TODAY, **extra}
    return api.post("/habits", body, status=status)


def month(api: Api, name: str = "2026-12") -> dict[str, list[tuple[str, bool]]]:
    days = api.get(f"/habits/days?month={name}")["days"]
    return {d["day"]: [(h["title"], h["done"]) for h in d["habits"]] for d in days}


def the_usual(api: Api) -> None:
    habit(api, "Quran")
    habit(api, "Du'aa", weekdays=[0])
    habit(api, "Fasting", weekdays=[3, 0, 3])


def test_today_and_tomorrow(api: Api) -> None:
    the_usual(api)
    days = api.get("/habits/today")
    assert [(d["day"], [h["title"] for h in d["habits"]]) for d in days] == [
        ("2026-12-03", ["Quran", "Fasting"]),
        ("2026-12-04", ["Quran"]),
    ]


def test_the_month_shows_each_day(api: Api) -> None:
    the_usual(api)
    days = month(api)
    assert len(days) == 31
    assert days["2026-12-02"] == []
    assert days["2026-12-07"] == [("Quran", False), ("Du'aa", False), ("Fasting", False)]
    assert api.get("/habits/days?month=2026-12")["today"] == TODAY


def test_one_date_happens_once(api: Api) -> None:
    habit(api, "Laylat", weekdays=None, starts_on="2026-12-10")
    assert [day for day, rows in month(api).items() if rows] == ["2026-12-10"]


def test_the_day_changes_at_midnight_in_beirut(api: Api, clock: FakeClock) -> None:
    clock.advance(seconds=13 * 3600)  # 23:00 UTC, already 01:00 the next day in Beirut
    assert api.get("/habits/today")[0]["day"] == "2026-12-04"


def test_the_list_has_current_and_upcoming_ones(api: Api, clock: FakeClock) -> None:
    habit(api, "Fasting", weekdays=[3, 0, 3])
    habit(api, "Tonight", weekdays=None)
    habit(api, "Later", weekdays=None, starts_on="2026-12-10")
    assert [(h["title"], h["weekdays"], h["has_past"]) for h in api.get("/habits")] == [
        ("Fasting", [0, 3], False),
        ("Tonight", None, False),
        ("Later", None, False),
    ]
    clock.advance(days=1)
    assert [(h["title"], h["has_past"]) for h in api.get("/habits")] == [
        ("Fasting", True),
        ("Later", False),
    ]


def test_bad_habits_are_refused(api: Api) -> None:
    habit(api, weekdays=[], status=422)
    habit(api, weekdays=[7], status=422)
    habit(api, starts_on="2026-12-02", status=400)


def test_signed_out(anon: TestClient) -> None:
    assert anon.get("/api/habits").status_code == 401
