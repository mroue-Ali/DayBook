from typing import Any

from .conftest import TODAY, Api, FakeClock


def task(api: Api, title: str = "Call the bank", status: int = 201, **extra: Any) -> Any:
    return api.post("/tasks", {"area": "personal", "title": title, **extra}, status=status)


def complete(api: Api, row: Any, status: int = 200) -> Any:
    return api.call("POST", f"/tasks/{row['id']}/complete", {"due_on": row["due_on"]}, status)


def open_titles(api: Api, query: str = "") -> list[str]:
    return [t["title"] for t in api.get(f"/tasks{query}")]


def test_areas_are_separate_lists(api: Api) -> None:
    task(api, "Invoice Rana", area="work")
    task(api, "Buy milk", area="personal")
    task(api, "Read a page of Quran", area="religious")
    assert open_titles(api, "?area=religious") == ["Read a page of Quran"]
    assert len(open_titles(api)) == 3
    task(api, area="hobby", status=422)


def test_soonest_first_then_important_then_undated(api: Api) -> None:
    task(api, "someday")
    task(api, "someday, important", important=True)
    task(api, "later", due_on="2026-12-20")
    task(api, "today", due_on=TODAY)
    task(api, "today, important", due_on=TODAY, important=True)
    assert open_titles(api) == [
        "today, important",
        "today",
        "later",
        "someday, important",
        "someday",
    ]


def test_finishing_and_undoing(api: Api) -> None:
    row = task(api, due_on="2026-12-01")
    complete(api, row)
    assert open_titles(api) == []
    (done,) = api.get("/tasks/done")
    assert (done["title"], done["due_on"], done["completed_on"], done["can_undo"]) == (
        "Call the bank",
        "2026-12-01",
        TODAY,
        True,
    )
    api.call("POST", f"/tasks/{row['id']}/undo")
    assert open_titles(api) == ["Call the bank"]
    assert api.get("/tasks/done") == []
    api.call("POST", f"/tasks/{row['id']}/undo", status=409)


def test_a_repeating_task_moves_to_the_next_date(api: Api) -> None:
    row = task(api, "Rent", due_on="2026-12-01", repeat="monthly")
    assert complete(api, row)["due_on"] == "2027-01-01"
    assert open_titles(api) == ["Rent"]
    assert api.call("POST", f"/tasks/{row['id']}/undo")["due_on"] == "2026-12-01"


def test_a_missed_daily_task_is_not_piled_up(api: Api) -> None:
    row = task(api, "Fajr", area="religious", due_on="2026-11-30", repeat="daily")
    assert complete(api, row)["due_on"] == "2026-12-04"


def test_finishing_early_skips_that_occurrence(api: Api) -> None:
    row = task(api, "Backup", due_on="2026-12-10", repeat="weekly")
    assert complete(api, row)["due_on"] == "2026-12-17"


def test_tapping_done_twice_counts_once(api: Api) -> None:
    row = task(api, "Fajr", due_on=TODAY, repeat="daily")
    complete(api, row)
    complete(api, row, status=409)
    once = task(api, "Once")
    complete(api, once)
    complete(api, once, status=409)
    assert len(api.get("/tasks/done")) == 2


def test_only_the_latest_completion_can_be_undone(api: Api, clock: FakeClock) -> None:
    row = task(api, "Fajr", due_on=TODAY, repeat="daily")
    row = complete(api, row)
    clock.advance(days=1)
    complete(api, row)
    assert [(d["due_on"], d["can_undo"]) for d in api.get("/tasks/done")] == [
        ("2026-12-04", True),
        ("2026-12-03", False),
    ]


def test_the_day_changes_at_midnight_in_beirut(api: Api, clock: FakeClock) -> None:
    clock.advance(seconds=13 * 3600)  # 23:00 UTC, already 01:00 the next day in Beirut
    complete(api, task(api))
    assert api.get("/tasks/done")[0]["completed_on"] == "2026-12-04"


def test_repeating_needs_a_date(api: Api) -> None:
    task(api, repeat="daily", status=422)
    row = task(api, due_on=TODAY, repeat="daily")
    api.patch(f"/tasks/{row['id']}", {"due_on": None}, status=400)


def test_editing_the_title_keeps_the_31st(api: Api, clock: FakeClock) -> None:
    clock.advance(days=59)  # 2027-01-31, long after the session ended
    api.login()
    row = task(api, "Report", due_on="2027-01-31", repeat="monthly")
    row = complete(api, row)
    assert row["due_on"] == "2027-02-28"
    row = api.patch(f"/tasks/{row['id']}", {"title": "Monthly report", "due_on": "2027-02-28"})
    clock.advance(days=28)
    assert complete(api, row)["due_on"] == "2027-03-31"


def test_moving_the_date_restarts_the_repeat_from_it(api: Api) -> None:
    row = task(api, "Report", due_on="2026-12-31", repeat="monthly")
    row = api.patch(f"/tasks/{row['id']}", {"due_on": "2026-12-15"})
    assert complete(api, row)["due_on"] == "2027-01-15"


def test_deleting_a_task(api: Api) -> None:
    row = task(api, due_on=TODAY, repeat="daily")
    complete(api, row)
    api.delete(f"/tasks/{row['id']}")
    assert open_titles(api) == []
    assert api.get("/tasks/done") == []
    api.delete(f"/tasks/{row['id']}", status=404)
