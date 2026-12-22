from typing import Any

from fastapi.testclient import TestClient

from app.routers.diary import find

from .conftest import TODAY, Api


def write(api: Api, text: str, day: str = TODAY, version: int = 0, status: int = 200) -> Any:
    return api.put(f"/diary/{day}", {"text": text, "version": version}, status=status)


def test_a_day_is_written_and_changed(api: Api) -> None:
    assert api.get(f"/diary/{TODAY}") == {"day": TODAY, "text": "", "version": 0}
    assert write(api, "يوم جميل\n\n  second line ")["version"] == 1
    assert write(api, "Changed", version=1)["version"] == 2
    assert api.get(f"/diary/{TODAY}") == {"day": TODAY, "text": "Changed", "version": 2}


def test_an_older_copy_never_overwrites(api: Api) -> None:
    write(api, "From the phone")
    write(api, "From the laptop", status=409)
    write(api, "", version=1)
    write(api, "Old copy", version=1, status=409)
    write(api, "Again", version=2)
    assert api.get(f"/diary/{TODAY}")["text"] == "Again"


def test_past_days_but_not_the_future(api: Api) -> None:
    write(api, "Late, but here", day="2026-11-30")
    write(api, "Not yet", day="2026-12-04", status=400)
    write(api, "x" * 200_001, status=422)


def test_the_month_lists_written_days(api: Api) -> None:
    write(api, "First line\nsecond", day="2026-12-01")
    write(api, "   \n ", day="2026-12-02")
    write(api, "\n\n" + "a" * 300)
    write(api, "November", day="2026-11-30")
    rows = api.get("/diary?month=2026-12")
    assert [r["day"] for r in rows] == [TODAY, "2026-12-01"]
    assert rows[1]["snippet"] == "First line second"
    assert rows[0]["snippet"] == "a" * 120 + "…"


def test_search(api: Api) -> None:
    write(api, "ذهبتُ إلى المدرسةِ مع أحمد", day="2026-12-01")
    write(api, "Lunch with Omar, 100% good", day="2026-12-02")

    def days(q: str) -> list[str]:
        return [r["day"] for r in api.post("/diary/search", {"q": q}, status=200)]

    assert days("ذهبت الى المدرسه") == ["2026-12-01"]
    assert days("احمد") == ["2026-12-01"]
    assert days("OMAR") == ["2026-12-02"]
    assert days("100%") == ["2026-12-02"]
    assert days("%") == ["2026-12-02"]
    assert days("nothing") == []
    api.post("/diary/search", {"q": "  "}, status=422)


def test_the_snippet_is_around_what_was_found() -> None:
    text = "a " * 200 + "needle" + " b" * 200
    found = find(text, "NEEDLE")
    assert found is not None
    assert "needle" in found
    assert found.startswith("…") and found.endswith("…")
    assert len(found) < 140
    assert find("مُحَمَّد", "محمد") == "مُحَمَّد"


def test_signed_out(anon: TestClient) -> None:
    assert anon.get(f"/api/diary/{TODAY}").status_code == 401
