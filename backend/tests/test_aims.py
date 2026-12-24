import threading
import time
from datetime import date, timedelta
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Aim

from .conftest import TODAY, Api, FakeClock


def add(
    api: Api,
    title: str = "Cold shower",
    kind: str = "gain",
    plan: str = "After I wake, I shower cold",
) -> Any:
    return api.post("/aims", {"title": title, "kind": kind, "plan": plan})


def names(api: Api, state: str) -> list[str]:
    return [a["title"] for a in api.get("/aims") if a["state"] == state]


def test_a_new_habit_waits_in_later(api: Api) -> None:
    a = add(api, "قراءة", plan="   ")
    assert (a["state"], a["plan"], a["started_on"]) == ("later", None, None)
    add(api, "Nails", "stop")
    assert names(api, "later") == ["قراءة", "Nails"]


def test_starting_needs_a_plan(api: Api) -> None:
    a = add(api, plan="  ")
    assert api.post(f"/aims/{a['id']}/start", status=409)["detail"] == "Write its plan first"
    api.put(f"/aims/{a['id']}", {"title": "Cold shower", "kind": "gain", "plan": "After I wake"})
    started = api.post(f"/aims/{a['id']}/start", status=200)
    assert (started["state"], started["started_on"]) == ("now", TODAY)
    api.post(f"/aims/{a['id']}/start", status=409)
    api.put(f"/aims/{a['id']}", {"title": "Cold shower", "kind": "gain", "plan": ""}, status=409)


def test_three_at_a_time(api: Api) -> None:
    ids = [add(api, f"H{n}")["id"] for n in range(4)]
    for i in ids[:3]:
        api.post(f"/aims/{i}/start", status=200)
    assert api.post(f"/aims/{ids[3]}/start", status=409)["detail"] == "Three at a time is enough"
    api.post(f"/aims/{ids[0]}/keep", status=200)
    api.post(f"/aims/{ids[3]}/start", status=200)
    assert names(api, "now") == ["H1", "H2", "H3"]
    assert names(api, "kept") == ["H0"]


def test_back_to_later_and_reorder(api: Api) -> None:
    a, b, c = (add(api, t)["id"] for t in "ABC")
    api.post(f"/aims/{a}/start", status=200)
    api.post(f"/aims/{a}/later", status=200)
    api.post(f"/aims/{a}/later", status=409)
    assert names(api, "later") == ["B", "C", "A"]
    api.call("PUT", "/aims/order", {"ids": [a, c, b]}, status=204)
    assert names(api, "later") == ["A", "C", "B"]
    api.call("PUT", "/aims/order", {"ids": [a, c]}, status=400)
    api.call("PUT", "/aims/order", {"ids": [a, c, c]}, status=400)


def test_a_kept_habit_can_start_again_or_be_deleted(api: Api) -> None:
    a = add(api)["id"]
    api.post(f"/aims/{a}/keep", status=409)
    api.post(f"/aims/{a}/start", status=200)
    api.post(f"/aims/{a}/keep", status=200)
    assert api.post(f"/aims/{a}/start", status=200)["kept_on"] is None
    api.delete(f"/aims/{a}")
    assert api.get("/aims") == []
    api.delete(f"/aims/{a}", status=404)


def test_signed_out_sees_nothing(anon: TestClient) -> None:
    assert anon.get("/api/aims").status_code == 401


def day(after: int) -> str:
    return (date.fromisoformat(TODAY) + timedelta(days=after)).isoformat()


def started(api: Api, kind: str = "gain", title: str = "H") -> int:
    aim_id: int = add(api, title, kind)["id"]
    api.post(f"/aims/{aim_id}/start", status=200)
    return aim_id


def one(api: Api, aim_id: int) -> Any:
    return next(a for a in api.get("/aims") if a["id"] == aim_id)


def mark(api: Api, aim_id: int, on: str, note: str = "", status: int = 204) -> Any:
    return api.call("PUT", f"/aims/{aim_id}/marks/{on}", {"note": note}, status=status)


def test_a_gain_counts_the_last_14_days(api: Api, clock: FakeClock) -> None:
    a = started(api)
    got = one(api, a)
    assert (got["done"], got["of"], got["can_yesterday"]) == (0, 1, False)
    mark(api, a, TODAY)
    mark(api, a, TODAY)
    assert (one(api, a)["today"], one(api, a)["done"]) == (True, 1)
    clock.advance(days=1)
    mark(api, a, day(1))
    api.delete(f"/aims/{a}/marks/{TODAY}")  # yesterday can be undone
    got = one(api, a)
    assert (got["done"], got["of"], got["yesterday"], got["can_yesterday"]) == (1, 2, False, True)
    clock.advance(days=20)
    got = one(api, a)
    assert (got["done"], got["of"], got["today"], got["clean_days"]) == (0, 14, False, None)
    assert got["slips"] == []


def test_only_today_and_yesterday_and_only_in_now(api: Api, clock: FakeClock) -> None:
    a = started(api)
    assert mark(api, a, day(-1), status=409)["detail"] == "It started after that day"
    clock.advance(days=3)
    assert mark(api, a, TODAY, status=409)["detail"] == "Only today and yesterday can be changed"
    mark(api, a, day(4), status=409)  # tomorrow
    later = add(api, "Later one")["id"]
    assert mark(api, later, day(3), status=409)["detail"] == "That habit isn't in Now"
    mark(api, 999, day(3), status=404)
    api.delete(f"/aims/{a}/marks/{TODAY}", status=409)


def test_a_stop_counts_clean_days(api: Api, clock: FakeClock) -> None:
    a = started(api, "stop")
    assert (one(api, a)["clean_days"], one(api, a)["of"]) == (0, 0)
    clock.advance(days=5)
    assert one(api, a)["clean_days"] == 5
    mark(api, a, day(5), "bored")
    mark(api, a, day(5), "كنت متعبا")
    got = one(api, a)
    assert (got["clean_days"], got["today"]) == (0, True)
    assert got["slips"] == [{"day": day(5), "note": "كنت متعبا"}]
    clock.advance(days=2)
    assert one(api, a)["clean_days"] == 2
    api.delete(f"/aims/{a}/marks/{day(5)}", status=409)  # too old to undo


def test_a_slip_can_be_undone(api: Api) -> None:
    a = started(api, "stop")
    mark(api, a, TODAY, "  ")
    assert one(api, a)["slips"] == [{"day": TODAY, "note": None}]
    api.delete(f"/aims/{a}/marks/{TODAY}")
    api.delete(f"/aims/{a}/marks/{TODAY}")
    assert one(api, a)["slips"] == []


def test_starting_again_counts_from_that_day(api: Api, clock: FakeClock) -> None:
    a = started(api, "stop")
    mark(api, a, TODAY, "first")
    clock.advance(days=10)
    api.post(f"/aims/{a}/keep", status=200)
    assert one(api, a)["clean_days"] is None
    clock.advance(days=10)
    api.post(f"/aims/{a}/start", status=200)
    got = one(api, a)
    assert (got["clean_days"], got["today"]) == (0, False)
    assert [s["note"] for s in got["slips"]] == ["first"]


def test_kind_cant_change_once_it_has_marks(api: Api) -> None:
    a = started(api)
    mark(api, a, TODAY)
    api.put(f"/aims/{a}", {"title": "H", "kind": "stop", "plan": "p"}, status=409)


def test_ready_to_keep(api: Api, clock: FakeClock) -> None:
    gain, stop = started(api, "gain", "G"), started(api, "stop", "S")
    clock.advance(days=30)
    api.login()  # the session ended while he was away
    for n in range(31, 60):  # the gain: every day from day 31
        clock.advance(days=1)
        mark(api, gain, day(n))
    assert (one(api, gain)["ready"], one(api, stop)["ready"]) == (False, False)  # day 59
    clock.advance(days=1)
    mark(api, gain, day(60))
    assert (one(api, gain)["ready"], one(api, stop)["ready"]) == (True, True)
    mark(api, stop, day(60))
    assert one(api, stop)["ready"] is False


def test_deleting_takes_its_marks(api: Api) -> None:
    a = started(api, "stop")
    mark(api, a, TODAY, "x")
    api.delete(f"/aims/{a}")
    assert api.get("/aims") == []


def test_two_devices_cant_take_the_last_place(api: Api, app: FastAPI) -> None:
    ids = [add(api, f"H{n}")["id"] for n in range(4)]
    for i in ids[:2]:
        api.post(f"/aims/{i}/start", status=200)
    statuses: list[int] = []

    def start(aim_id: int) -> None:
        statuses.append(api.client.post(f"/api/aims/{aim_id}/start").status_code)

    threads = [threading.Thread(target=start, args=(i,)) for i in ids[2:]]
    # Someone holds the habits in Now, so both requests have read them before either starts.
    with app.state.ctx.sessionmaker() as holder:
        holder.scalars(select(Aim).where(Aim.started_on.is_not(None)).with_for_update()).all()
        for thread in threads:
            thread.start()
        time.sleep(1)
        holder.rollback()
    for thread in threads:
        thread.join()
    assert sorted(statuses) == [200, 409]
    assert len(names(api, "now")) == 3
