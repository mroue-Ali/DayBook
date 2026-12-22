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


def tick(api: Api, row: Any, day: str = TODAY, status: int = 204) -> None:
    api.call("PUT", f"/habits/{row['id']}/ticks/{day}", status=status)


def untick(api: Api, row: Any, day: str = TODAY, status: int = 204) -> None:
    api.delete(f"/habits/{row['id']}/ticks/{day}", status=status)


def change(api: Api, row: Any, status: int = 200, **extra: Any) -> Any:
    body = {key: row[key] for key in ("title", "notes", "weekdays", "starts_on")}
    return api.put(f"/habits/{row['id']}", {**body, **extra}, status=status)


def test_tick_and_untick_today(api: Api) -> None:
    row = habit(api)
    tick(api, row)
    tick(api, row)
    assert month(api)[TODAY] == [("1 page Quran", True)]
    untick(api, row)
    untick(api, row)
    assert month(api)[TODAY] == [("1 page Quran", False)]


def test_only_today_and_yesterday_can_be_ticked(api: Api, clock: FakeClock) -> None:
    row = habit(api)
    tick(api, row, "2026-12-02", status=409)  # it hadn't started
    tick(api, row, "2026-12-04", status=409)
    clock.advance(days=1)
    tick(api, row, TODAY)
    untick(api, row, TODAY)
    tick(api, row, TODAY)
    clock.advance(days=1)
    tick(api, row, TODAY, status=409)
    untick(api, row, TODAY, status=409)
    assert month(api)[TODAY] == [("1 page Quran", True)]


def test_yesterday_can_be_ticked_after_a_change_or_a_stop(api: Api, clock: FakeClock) -> None:
    changed, stopped = habit(api, "1 page"), habit(api, "Du'aa")
    clock.advance(days=1)
    new = change(api, changed, title="2 pages")
    api.delete(f"/habits/{stopped['id']}")
    tick(api, changed, TODAY)
    tick(api, stopped, TODAY)
    tick(api, new, TODAY, status=409)
    assert month(api)[TODAY] == [("1 page", True), ("Du'aa", True)]


def test_the_last_seven_days(api: Api, clock: FakeClock) -> None:
    row = habit(api)
    clock.advance(days=2)
    tick(api, row, "2026-12-04")
    days = api.get("/habits/week")
    assert [d["day"] for d in days] == [
        *("2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"),
        *(TODAY, "2026-12-04", "2026-12-05"),
    ]
    assert [[h["done"] for h in d["habits"]] for d in days[3:]] == [[], [False], [True], [False]]


def test_a_prayer_is_known_as_one(api: Api, clock: FakeClock) -> None:
    row = habit(api, "Fajr prayer", prayer="fajr")
    habit(api, prayer="witr", status=422)
    assert api.get("/habits/today")[0]["habits"][0]["prayer"] == "fajr"
    clock.advance(days=1)
    assert change(api, row, title="صلاة الفجر", prayer="fajr")["prayer"] == "fajr"


def test_a_habit_not_on_today_cant_be_ticked(api: Api) -> None:
    tick(api, habit(api, "Du'aa", weekdays=[0]), status=409)
    tick(api, {"id": 999}, status=404)


def test_a_change_keeps_the_past(api: Api, clock: FakeClock) -> None:
    row = habit(api, "1 page")
    clock.advance(days=2)
    change(api, row, title="2 pages")
    days = month(api)
    assert [days[f"2026-12-0{n}"] for n in (3, 4, 5, 6)] == [
        [("1 page", False)],
        [("1 page", False)],
        [("2 pages", False)],
        [("2 pages", False)],
    ]


def test_a_change_after_ticking_starts_tomorrow(api: Api) -> None:
    row = habit(api, "1 page")
    tick(api, row)
    assert change(api, row, title="2 pages")["starts_on"] == "2026-12-04"
    days = month(api)
    assert days[TODAY] == [("1 page", True)]
    assert days["2026-12-04"] == [("2 pages", False)]


def test_two_changes_on_one_day_make_one_version(api: Api, clock: FakeClock) -> None:
    row = habit(api, "1 page")
    clock.advance(days=1)
    row = change(api, row, title="2 pages")
    change(api, row, title="3 pages")
    assert [h["title"] for h in api.get("/habits")] == ["3 pages"]
    assert month(api)["2026-12-04"] == [("3 pages", False)]


def test_saving_without_changes_does_nothing(api: Api, clock: FakeClock) -> None:
    row = habit(api)
    clock.advance(days=1)
    assert change(api, row)["id"] == row["id"]
    assert change(api, row, notes="")["id"] == row["id"]


def test_a_change_keeps_the_order(api: Api, clock: FakeClock) -> None:
    row = habit(api, "A")
    habit(api, "B")
    clock.advance(days=1)
    change(api, row, title="A2")
    assert [h["title"] for h in api.get("/habits/today")[0]["habits"]] == ["A2", "B"]


def test_a_new_habit_changes_in_place(api: Api) -> None:
    row = habit(api)
    changed = change(api, row, weekdays=[4], starts_on="2026-12-11")
    assert (changed["id"], changed["starts_on"]) == (row["id"], "2026-12-11")
    change(api, row, starts_on="2026-12-02", status=400)


def test_changing_to_one_date(api: Api, clock: FakeClock) -> None:
    row = habit(api)
    clock.advance(days=1)
    change(api, row, weekdays=None, status=400)  # its start is already past
    change(api, row, weekdays=None, starts_on="2026-12-20")
    assert [day for day, rows in month(api).items() if rows] == [TODAY, "2026-12-20"]


def test_stopping_keeps_the_past(api: Api, clock: FakeClock) -> None:
    row = habit(api)
    clock.advance(days=1)
    api.delete(f"/habits/{row['id']}")
    assert [day for day, rows in month(api).items() if rows] == [TODAY]
    assert api.get("/habits") == []
    api.delete(f"/habits/{row['id']}", status=409)
    change(api, row, title="Again", status=409)


def test_deleting_a_new_habit_removes_it(api: Api) -> None:
    row = habit(api)
    api.delete(f"/habits/{row['id']}")
    assert not any(month(api).values())
    api.delete(f"/habits/{row['id']}", status=404)


def test_a_ticked_one_date_habit(api: Api, clock: FakeClock) -> None:
    row = habit(api, weekdays=None)
    tick(api, row)
    change(api, row, title="Other", status=409)
    api.delete(f"/habits/{row['id']}", status=409)
    untick(api, row)
    api.delete(f"/habits/{row['id']}")

    old = habit(api, weekdays=None)
    clock.advance(days=1)
    change(api, old, title="Other", status=409)
    api.delete(f"/habits/{old['id']}", status=409)


def test_a_new_version_cant_start_before_the_old_one_ends(api: Api, clock: FakeClock) -> None:
    row = habit(api, "1 page")
    tick(api, row)
    row = change(api, row, title="2 pages")
    assert row["earliest_start"] == "2026-12-04"
    change(api, row, starts_on=TODAY, status=400)
    assert month(api)[TODAY] == [("1 page", True)]
    change(api, row, starts_on="2026-12-06")
    assert change(api, row, starts_on="2026-12-04")["starts_on"] == "2026-12-04"
