from typing import Any

from fastapi.testclient import TestClient

from .conftest import TODAY, Api, FakeClock


def project(api: Api, name: str = "Client site") -> dict[str, int]:
    row = api.post("/projects", {"name": name, "hourly_rate": 2_000})
    return {"project_id": row["id"]}


def work_list(api: Api, name: str = "General") -> dict[str, int]:
    return {"list_id": api.post("/work/lists", {"name": name})["list_id"]}


def card(api: Api, ref: dict[str, int], title: str, status: int = 201, **extra: Any) -> Any:
    return api.post("/work/cards", {**ref, "title": title, **extra}, status=status)


def board(api: Api, name: str = "General") -> Any:
    return next(b for b in api.get("/work") if b["name"] == name)


def titles(api: Api, stage: str = "todo", name: str = "General") -> list[str]:
    return [c["title"] for c in board(api, name)["cards"] if c["stage"] == stage]


def test_projects_and_lists_are_boards(api: Api) -> None:
    work_list(api)
    project(api)
    assert [(b["name"], b["cards"], b["total"]) for b in api.get("/work")] == [
        ("Client site", [], 0),
        ("General", [], 0),
    ]


def test_a_card_has_exactly_one_board(api: Api) -> None:
    one, other = project(api), work_list(api)
    card(api, {}, "None", status=422)
    card(api, {**one, **other}, "Both", status=422)
    card(api, {"list_id": 999}, "Unknown", status=404)
    row = card(api, one, "Fix login")
    assert (row["board"], row["project_id"], row["list_id"]) == (
        "Client site",
        one["project_id"],
        None,
    )


def test_new_cards_go_on_top(api: Api) -> None:
    ref = work_list(api)
    card(api, ref, "A")
    card(api, ref, "B")
    card(api, ref, "C", stage="doing")
    assert titles(api) == ["B", "A"]
    assert titles(api, "doing") == ["C"]


def test_a_card_added_as_done_has_its_day(api: Api) -> None:
    ref = work_list(api)
    assert card(api, ref, "A", stage="done")["done_on"] == TODAY
    assert card(api, ref, "B")["done_on"] is None


def test_editing_a_card(api: Api) -> None:
    ref, other = work_list(api), work_list(api, "Other")
    row = card(api, ref, "A", due_on="2026-12-10")
    path = f"/work/cards/{row['id']}"
    row = api.patch(path, {"title": "B", "notes": "x", "important": True})
    assert (row["title"], row["notes"], row["important"], row["due_on"]) == (
        "B",
        "x",
        True,
        "2026-12-10",
    )
    row = api.patch(path, {"due_on": None, "notes": "", "stage": "done", **other})
    assert (row["due_on"], row["notes"], row["stage"], row["board"]) == (
        None,
        None,
        "todo",
        "General",
    )
    api.delete(path)
    api.delete(path, status=404)


def test_done_shows_the_last_30_days(api: Api, clock: FakeClock) -> None:
    ref = work_list(api)
    card(api, ref, "Old", stage="done")
    clock.advance(days=30)
    api.login()
    assert (titles(api, "done"), board(api)["older_done"]) == (["Old"], 0)
    clock.advance(days=1)
    api.login()
    card(api, ref, "New", stage="done")
    assert (titles(api, "done"), board(api)["older_done"]) == (["New"], 1)
    older = api.get(f"/work/done?list_id={ref['list_id']}")
    assert [c["title"] for c in older] == ["New", "Old"]
    api.get("/work/done", status=422)


def test_archiving_hides_the_cards(api: Api) -> None:
    ref, own = work_list(api), project(api)
    row = card(api, ref, "A")
    card(api, own, "B")
    api.patch(f"/work/lists/{ref['list_id']}", {"archived": True})
    api.patch(f"/projects/{own['project_id']}", {"archived": True})
    for name in ("General", "Client site"):
        hidden = board(api, name)
        assert (hidden["archived"], hidden["cards"], hidden["total"]) == (True, [], 1)
    card(api, ref, "C", status=409)
    card(api, own, "C", status=409)
    api.patch(f"/work/cards/{row['id']}", {"title": "C"}, status=409)
    api.delete(f"/work/cards/{row['id']}", status=409)
    back = api.patch(f"/work/lists/{ref['list_id']}", {"archived": False, "name": "Shop"})
    assert (back["name"], back["archived"]) == ("Shop", False)
    assert titles(api, name="Shop") == ["A"]


def test_deleting_a_board_deletes_its_cards(api: Api) -> None:
    ref, own = work_list(api), project(api)
    rows = [card(api, ref, "A"), card(api, own, "B")]
    api.delete(f"/work/lists/{ref['list_id']}")
    api.delete(f"/projects/{own['project_id']}")
    assert api.get("/work") == []
    for row in rows:
        api.delete(f"/work/cards/{row['id']}", status=404)
    api.delete(f"/work/lists/{ref['list_id']}", status=404)


def test_signed_out(anon: TestClient) -> None:
    assert anon.get("/api/work").status_code == 401


def move(
    api: Api, row: Any, ref: dict[str, int], stage: str, before: Any = None, status: int = 200
) -> Any:
    body = {**ref, "stage": stage, "before_id": before and before["id"]}
    return api.post(f"/work/cards/{row['id']}/move", body, status=status)


def test_reordering_a_column(api: Api) -> None:
    ref = work_list(api)
    a, _, c = (card(api, ref, title) for title in "ABC")
    move(api, a, ref, "todo", before=c)
    assert titles(api) == ["A", "C", "B"]
    move(api, a, ref, "todo")
    assert titles(api) == ["C", "B", "A"]


def test_moving_to_another_column(api: Api) -> None:
    ref = work_list(api)
    _, b, _ = (card(api, ref, title) for title in "ABC")
    d, _ = (card(api, ref, title, stage="doing") for title in "DE")
    move(api, b, ref, "doing", before=d)
    assert titles(api) == ["C", "A"]
    assert titles(api, "doing") == ["E", "B", "D"]


def test_moving_to_another_board(api: Api) -> None:
    own, ref = project(api), work_list(api)
    row = move(api, card(api, own, "A"), ref, "todo")
    assert (row["board"], row["project_id"], row["list_id"]) == ("General", None, ref["list_id"])
    assert titles(api) == ["A"]
    assert titles(api, name="Client site") == []


def test_done_day_follows_the_card(api: Api, clock: FakeClock) -> None:
    ref, own = work_list(api), project(api)
    row = card(api, ref, "A")
    assert move(api, row, ref, "done")["done_on"] == TODAY
    clock.advance(days=1)
    assert move(api, row, own, "done")["done_on"] == TODAY
    assert move(api, row, own, "doing")["done_on"] is None
    assert move(api, row, own, "done")["done_on"] == "2026-12-04"


def test_the_last_finished_card_is_on_top(api: Api) -> None:
    ref = work_list(api)
    a, b = card(api, ref, "A"), card(api, ref, "B")
    move(api, a, ref, "done")
    move(api, b, ref, "done")
    assert titles(api, "done") == ["B", "A"]


def test_a_stale_drop_is_refused(api: Api) -> None:
    ref = work_list(api)
    a, b = card(api, ref, "A"), card(api, ref, "B")
    elsewhere = card(api, ref, "C", stage="doing")
    move(api, a, ref, "todo", before=elsewhere, status=409)
    move(api, a, ref, "todo", before={"id": 999}, status=409)
    move(api, a, ref, "todo", before=a, status=409)
    assert titles(api) == ["B", "A"]
    api.delete(f"/work/cards/{b['id']}")
    move(api, b, ref, "done", status=404)


def test_cant_move_to_or_from_an_archived_board(api: Api) -> None:
    ref, other = work_list(api), work_list(api, "Old")
    inside, outside = card(api, other, "A"), card(api, ref, "B")
    api.patch(f"/work/lists/{other['list_id']}", {"archived": True})
    move(api, inside, ref, "todo", status=409)
    move(api, outside, other, "todo", status=409)
