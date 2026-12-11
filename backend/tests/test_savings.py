from typing import Any

from .conftest import TODAY, Api, FakeClock

DEC = "/transactions?area=personal&month=2026-12"


def saving(api: Api, status: int = 201, **extra: Any) -> Any:
    return api.post("/savings", {"name": "With Hassan", **extra}, status=status)


def weekly(api: Api, **extra: Any) -> Any:
    """$30 every week, next on Friday 4 December."""
    return saving(api, plan_amount=3_000, repeat="weekly", due_on="2026-12-04", **extra)


def move(api: Api, row: Any, kind: str, amount: int, status: int = 201, **extra: Any) -> Any:
    body = {"kind": kind, "amount": amount, "moved_on": TODAY, **extra}
    return api.post(f"/savings/{row['id']}/moves", body, status=status)


def test_saving_is_not_spending(api: Api) -> None:
    wallet = api.account(opening=10_000)
    pot = saving(api)
    after = move(api, pot, "deposit", 3_000, account_id=wallet)
    assert after["balance"] == 3_000
    assert api.summary("personal") == {"balance": 7_000, "income": 0, "expense": 0}
    (entry,) = api.get(DEC)
    assert (entry["kind"], entry["saving_name"]) == ("saving_out", "With Hassan")


def test_taking_it_back_is_not_income(api: Api) -> None:
    wallet = api.account(opening=10_000)
    pot = saving(api)
    move(api, pot, "deposit", 3_000, account_id=wallet)
    after = move(api, pot, "withdrawal", 1_000, account_id=wallet)
    assert after["balance"] == 2_000
    assert [m["kind"] for m in after["moves"]] == ["deposit", "withdrawal"]
    assert api.summary("personal") == {"balance": 8_000, "income": 0, "expense": 0}


def test_no_more_comes_back_than_was_saved(api: Api) -> None:
    pot = saving(api)
    move(api, pot, "deposit", 3_000)
    assert "30.00" in move(api, pot, "withdrawal", 3_001, status=409)["detail"]


def test_what_was_saved_before_the_app_touches_no_account(api: Api) -> None:
    wallet = api.account(opening=1_000)
    after = move(api, saving(api), "deposit", 50_000)
    assert (after["balance"], after["moves"][0]["account_name"]) == (50_000, None)
    assert api.balance(wallet) == 1_000


def test_the_planned_one_moves_the_plan_forward(api: Api) -> None:
    pot = weekly(api)
    after = move(api, pot, "deposit", 3_000, planned_for="2026-12-04")
    assert (after["balance"], after["due_on"]) == (3_000, "2026-12-11")
    move(api, pot, "deposit", 3_000, planned_for="2026-12-04", status=409)


def test_more_than_planned_and_extras_between(api: Api) -> None:
    pot = weekly(api)
    after = move(api, pot, "deposit", 2_000)
    assert (after["balance"], after["due_on"]) == (2_000, "2026-12-04")
    after = move(api, pot, "deposit", 5_000, planned_for="2026-12-04")
    assert (after["balance"], after["due_on"]) == (7_000, "2026-12-11")


def test_missed_weeks_do_not_pile_up(api: Api, clock: FakeClock) -> None:
    pot = weekly(api)
    clock.advance(days=20)  # Wednesday 23 December
    after = move(api, pot, "deposit", 3_000, planned_for="2026-12-04")
    assert after["due_on"] == "2026-12-25"


def test_a_plan_needs_an_amount_and_a_date(api: Api) -> None:
    saving(api, repeat="weekly", due_on="2026-12-04", status=422)
    saving(api, repeat="weekly", plan_amount=3_000, status=422)
    free = saving(api, plan_amount=3_000, due_on="2026-12-04")
    assert (free["repeat"], free["plan_amount"], free["due_on"]) == ("none", None, None)
    move(api, free, "deposit", 100, planned_for="2026-12-04", status=409)
    move(api, weekly(api, name="Other"), "withdrawal", 1, planned_for="2026-12-04", status=422)


def test_editing_the_plan(api: Api) -> None:
    pot = saving(api)
    path = f"/savings/{pot['id']}"
    api.patch(path, {"repeat": "monthly"}, status=400)
    planned = api.patch(path, {"repeat": "monthly", "plan_amount": 10_000, "due_on": "2026-12-31"})
    assert move(api, planned, "deposit", 10_000, planned_for="2026-12-31")["due_on"] == "2027-01-31"
    free = api.patch(path, {"repeat": "none", "name": "Free"})
    assert (free["name"], free["plan_amount"], free["due_on"]) == ("Free", None, None)


def test_only_personal_accounts(api: Api) -> None:
    move(api, saving(api), "deposit", 100, account_id=api.account("business"), status=400)


def test_its_entries_are_only_changed_from_the_saving(api: Api) -> None:
    wallet = api.account(opening=10_000)
    move(api, saving(api), "deposit", 3_000, account_id=wallet)
    entry = api.get(DEC)[0]["id"]
    api.delete(f"/transactions/{entry}", status=409)
    body = {"kind": "expense", "account_id": wallet, "amount": 1, "occurred_on": TODAY}
    api.put(f"/transactions/{entry}", body, status=409)


def test_removing_a_move_returns_the_money(api: Api) -> None:
    wallet = api.account(opening=10_000)
    pot = saving(api)
    first = move(api, pot, "deposit", 3_000, account_id=wallet)["moves"][0]["id"]
    move(api, pot, "withdrawal", 2_000, account_id=wallet)
    # Removing the deposit would leave less than nothing saved.
    api.delete(f"/savings/{pot['id']}/moves/{first}", status=409)
    last = api.get("/savings")[0]["moves"][1]["id"]
    api.delete(f"/savings/{pot['id']}/moves/{last}")
    api.delete(f"/savings/{pot['id']}/moves/{first}")
    assert api.balance(wallet) == 10_000
    assert api.get("/savings")[0]["balance"] == 0


def test_deleting_a_saving_undoes_everything_it_did(api: Api) -> None:
    wallet = api.account(opening=10_000)
    pot = saving(api)
    move(api, pot, "deposit", 3_000, account_id=wallet)
    api.delete(f"/savings/{pot['id']}")
    assert api.balance(wallet) == 10_000
    assert api.get("/savings") == []
    assert api.get(DEC) == []


def test_today_shows_the_total_and_the_plans_that_are_due(api: Api) -> None:
    move(api, saving(api, name="Free"), "deposit", 20_000)
    move(api, weekly(api, name="Tomorrow"), "deposit", 1_000)
    saving(api, name="Due", plan_amount=3_000, repeat="weekly", due_on=TODAY)
    today = api.get("/today")
    assert today["saved"] == 21_000
    assert [s["name"] for s in today["savings_due"]] == ["Due"]
    # It is his money, but not money in hand.
    assert today["personal"]["balance"] == 0


def test_a_locked_saving_only_takes_money_in(api: Api) -> None:
    pot = saving(api, locked=True)
    move(api, pot, "deposit", 4_400)
    assert "locked" in move(api, pot, "withdrawal", 100, status=409)["detail"]
    after = api.patch(f"/savings/{pot['id']}", {"locked": False})
    assert after["locked"] is False
    move(api, pot, "withdrawal", 100)


def test_a_hidden_saving_says_so(api: Api) -> None:
    assert saving(api, hidden=True)["hidden"] is True
    assert saving(api)["hidden"] is False
