from typing import Any

from .conftest import TODAY, Api

DEC = "/transactions?area=personal&month=2026-12"


def bill(api: Api, status: int = 201, **extra: Any) -> Any:
    body = {
        "area": "personal",
        "name": "Phone",
        "amount": 1_000,
        "repeat": "monthly",
        "due_on": "2026-12-06",
        **extra,
    }
    return api.post("/bills", body, status=status)


def pay(api: Api, row: Any, status: int = 200, **extra: Any) -> Any:
    return api.call("POST", f"/bills/{row['id']}/pay", {"due_on": row["due_on"], **extra}, status)


def test_paying_records_an_expense_and_moves_to_the_next_month(api: Api) -> None:
    wallet = api.account(opening=5_000)
    phone = api.category("personal", "expense", "Phone")
    row = bill(api, account_id=wallet, category_id=phone)
    after = pay(api, row)
    assert after["due_on"] == "2027-01-06"
    assert api.summary("personal") == {"balance": 4_000, "income": 0, "expense": 1_000}
    (entry,) = api.get(DEC)
    assert (entry["kind"], entry["note"], entry["category_name"], entry["occurred_on"]) == (
        "expense",
        "Phone",
        "Phone",
        TODAY,
    )


def test_a_double_tap_pays_only_once(api: Api) -> None:
    row = bill(api, account_id=api.account())
    pay(api, row)
    pay(api, row, status=409)
    assert len(api.get(DEC)) == 1


def test_the_amount_account_and_day_can_differ_this_once(api: Api) -> None:
    wallet, bank = api.account(opening=5_000), api.account(name="Bank", opening=5_000)
    row = bill(api, account_id=wallet)
    pay(api, row, amount=1_250, account_id=bank, paid_on="2026-12-05")
    assert (api.balance(wallet), api.balance(bank)) == (5_000, 3_750)
    assert api.get(DEC)[0]["occurred_on"] == "2026-12-05"
    assert api.get("/bills")[0]["amount"] == 1_000


def test_paying_needs_an_account_from_somewhere(api: Api) -> None:
    row = bill(api)
    assert "account" in pay(api, row, status=400)["detail"]
    pay(api, row, account_id=api.account())


def test_skipping_moves_the_date_and_records_nothing(api: Api) -> None:
    row = bill(api, repeat="weekly")
    after = api.call("POST", f"/bills/{row['id']}/skip", {"due_on": row["due_on"]})
    assert after["due_on"] == "2026-12-13"
    api.call("POST", f"/bills/{row['id']}/skip", {"due_on": row["due_on"]}, status=409)
    assert api.get(DEC) == []


def test_a_missed_payment_stays_owed(api: Api) -> None:
    row = bill(api, due_on="2026-10-06", account_id=api.account())
    assert pay(api, row)["due_on"] == "2026-11-06"


def test_the_31st_survives_february(api: Api) -> None:
    row = bill(api, due_on="2027-01-31", account_id=api.account())
    row = pay(api, row)
    assert row["due_on"] == "2027-02-28"
    assert pay(api, row)["due_on"] == "2027-03-31"


def test_it_has_to_repeat(api: Api) -> None:
    bill(api, repeat="none", status=422)


def test_account_and_category_must_fit_the_area(api: Api) -> None:
    till = api.account("business")
    sales = api.category("business", "income", "Orders")
    supplies = api.category("business", "expense", "Supplies")
    bill(api, account_id=till, status=400)
    bill(api, category_id=supplies, status=400)
    bill(api, area="business", account_id=till, category_id=sales, status=400)
    row = bill(api, area="business", account_id=till, category_id=supplies)
    pay(api, row, account_id=api.account(), status=400)


def test_editing(api: Api) -> None:
    wallet = api.account()
    row = bill(api, account_id=wallet)
    edited = api.patch(
        f"/bills/{row['id']}",
        {"name": "Internet", "amount": 2_500, "due_on": "2026-12-31", "account_id": None},
    )
    assert (edited["name"], edited["amount"], edited["account_id"]) == ("Internet", 2_500, None)
    # A new date is also the day the repeat is counted from.
    assert pay(api, edited, account_id=wallet)["due_on"] == "2027-01-31"
    api.patch(f"/bills/{row['id']}", {"repeat": "none"}, status=422)
    api.patch(f"/bills/{row['id']}", {"account_id": api.account("business")}, status=400)


def test_the_expense_it_records_is_an_ordinary_entry(api: Api) -> None:
    wallet = api.account(opening=5_000)
    row = bill(api, account_id=wallet)
    pay(api, row)
    api.delete(f"/transactions/{api.get(DEC)[0]['id']}")
    assert api.balance(wallet) == 5_000
    api.delete(f"/bills/{row['id']}")
    assert api.get("/bills") == []


def test_an_unused_account_can_still_be_deleted(api: Api) -> None:
    wallet = api.account()
    row = bill(api, account_id=wallet)
    api.delete(f"/accounts/{wallet}")
    assert api.get("/bills")[0] == {**row, "account_id": None}


def test_soonest_first_and_narrowed_to_an_area(api: Api) -> None:
    bill(api, name="Rent", due_on="2026-12-20")
    bill(api, name="Phone")
    bill(api, name="Hosting", area="business")
    assert [b["name"] for b in api.get("/bills?area=personal")] == ["Phone", "Rent"]
    assert len(api.get("/bills")) == 3


def test_today_shows_what_is_due_within_a_week(api: Api) -> None:
    bill(api, name="Late", due_on="2026-11-30")
    bill(api, name="In a week", due_on="2026-12-10")
    bill(api, name="Later", due_on="2026-12-11")
    assert [b["name"] for b in api.get("/today")["bills_due"]] == ["Late", "In a week"]
