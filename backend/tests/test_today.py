from .conftest import TODAY, Api


def test_today_brings_everything_together(api: Api) -> None:
    home = api.account("personal", opening=10_000)
    shop = api.account("business", opening=70_000)
    for account, kind, amount in ((home, "expense", 1_500), (shop, "income", 4_000)):
        api.post(
            "/transactions",
            {"kind": kind, "account_id": account, "amount": amount, "occurred_on": TODAY},
        )

    def loan(name: str, direction: str, due_on: str | None) -> int:
        body = {
            "area": "personal",
            "direction": direction,
            "kind": "cash",
            "counterparty": name,
            "amount": 2_000,
            "started_on": TODAY,
            "due_on": due_on,
        }
        return int(api.post("/loans", body)["id"])

    loan("Overdue", "i_owe", "2026-11-01")
    loan("In a week", "owed_to_me", "2026-12-10")
    loan("Next month", "i_owe", "2027-01-10")
    loan("No date", "i_owe", None)
    settled = loan("Settled", "i_owe", TODAY)
    api.post(f"/loans/{settled}/payments", {"amount": 2_000, "paid_on": TODAY})

    for title, due_on in (("late", "2026-12-01"), ("now", TODAY), ("tomorrow", "2026-12-04")):
        api.post("/tasks", {"title": title, "due_on": due_on})
    done = api.post("/tasks", {"title": "Dishes", "due_on": TODAY})
    api.call("POST", f"/tasks/{done['id']}/complete", {"due_on": TODAY})

    today = api.get("/today")
    assert today["date"] == TODAY
    assert today["personal"] == {"balance": 8_500, "income": 0, "expense": 1_500}
    assert today["business"] == {"balance": 74_000, "income": 4_000, "expense": 0}
    assert (today["i_owe"], today["owed_to_me"]) == (6_000, 2_000)
    assert [row["counterparty"] for row in today["loans_due"]] == ["Overdue", "In a week"]
    assert [t["title"] for t in today["tasks"]] == ["late", "now"]
    assert [t["title"] for t in today["done_today"]] == ["Dishes"]


def test_due_cards_are_on_today(api: Api) -> None:
    def work_list(name: str) -> int:
        return int(api.post("/work/lists", {"name": name})["list_id"])

    def card(list_id: int, title: str, due_on: str | None, **extra: object) -> None:
        body = {"list_id": list_id, "title": title, "due_on": due_on, **extra}
        api.post("/work/cards", body)

    shop, old = work_list("Shop"), work_list("Old")
    card(shop, "now", TODAY)
    card(shop, "now, important", TODAY, important=True, stage="doing")
    card(shop, "late", "2026-12-01")
    card(shop, "tomorrow", "2026-12-04")
    card(shop, "no date", None)
    card(shop, "finished", "2026-12-01", stage="done")
    card(old, "archived", TODAY)
    card(old, "archived, finished", TODAY, stage="done")
    api.patch(f"/work/lists/{old}", {"archived": True})

    today = api.get("/today")
    assert [c["title"] for c in today["cards"]] == ["late", "now, important", "now"]
    assert {c["board"] for c in today["cards"]} == {"Shop"}
    assert [c["title"] for c in today["cards_done"]] == ["finished"]

    api.patch(f"/work/lists/{old}", {"archived": False})
    assert "archived" in [c["title"] for c in api.get("/today")["cards"]]
