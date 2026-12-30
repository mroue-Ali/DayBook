from typing import Any

from .conftest import TODAY, Api
from .test_bills import bill
from .test_loans import loan
from .test_savings import weekly

DEC = "/transactions?area=personal&month=2026-12"


def income(api: Api, status: int = 201, **extra: Any) -> Any:
    """$250 every week, next on Friday 4 December."""
    body = {"name": "Salary", "amount": 25_000, "repeat": "weekly", "due_on": "2026-12-04", **extra}
    return api.post("/incomes", body, status=status)


def received(api: Api, row: Any, status: int = 200, **extra: Any) -> Any:
    body = {"due_on": row["due_on"], **extra}
    return api.call("POST", f"/incomes/{row['id']}/received", body, status)


def test_being_paid_records_an_income_and_moves_to_next_week(api: Api) -> None:
    wallet = api.account(opening=1_000)
    work = api.category("personal", "income", "Work")
    row = income(api, account_id=wallet, category_id=work)
    after = received(api, row)
    assert after["due_on"] == "2026-12-11"
    assert api.summary("personal") == {"balance": 26_000, "income": 25_000, "expense": 0}
    (entry,) = api.get(DEC)
    assert (entry["kind"], entry["note"], entry["category_name"], entry["occurred_on"]) == (
        "income",
        "Salary",
        "Work",
        TODAY,
    )


def test_the_real_amount_day_and_account_can_differ(api: Api) -> None:
    wallet, bank = api.account(), api.account(name="Bank")
    row = income(api, account_id=wallet)
    received(api, row, amount=21_050, received_on="2026-12-05", account_id=bank)
    assert (api.balance(wallet), api.balance(bank)) == (0, 21_050)
    assert api.get(DEC)[0]["occurred_on"] == "2026-12-05"
    assert api.get("/incomes")[0]["amount"] == 25_000


def test_a_double_tap_is_paid_only_once(api: Api) -> None:
    phone = bill(api)
    row = income(api, account_id=api.account())
    keeps = [{"bill_id": phone["id"], "amount": 300}]
    received(api, row, keeps=keeps)
    received(api, row, keeps=keeps, status=409)
    assert len(api.get(DEC)) == 1
    assert api.get("/bills")[0]["kept"] == 300


def test_skipping_records_nothing(api: Api) -> None:
    row = income(api, account_id=api.account())
    after = api.call("POST", f"/incomes/{row['id']}/skip", {"due_on": row["due_on"]})
    assert after["due_on"] == "2026-12-11"
    assert api.get(DEC) == []


def test_it_needs_a_personal_account_from_somewhere(api: Api) -> None:
    row = income(api)
    assert "account" in received(api, row, status=400)["detail"]
    shop = api.account(area="business", name="Shop")
    received(api, row, account_id=shop, status=400)
    received(api, row, account_id=api.account())


def test_an_income_needs_an_income_category(api: Api) -> None:
    food = api.category("personal", "expense", "Food")
    income(api, category_id=food, status=400)


def test_editing_and_deleting(api: Api) -> None:
    row = income(api)
    after = api.patch(f"/incomes/{row['id']}", {"amount": 30_000, "due_on": "2026-12-05"})
    assert (after["amount"], after["due_on"]) == (30_000, "2026-12-05")
    api.delete(f"/incomes/{row['id']}")
    assert api.get("/incomes") == []


def test_keeping_fills_the_pots(api: Api) -> None:
    wallet = api.account()
    phone = bill(api)
    owed = loan(api, due_on="2027-03-01")
    pot = weekly(api)
    row = income(api, account_id=wallet)
    received(
        api,
        row,
        keeps=[
            {"bill_id": phone["id"], "amount": 400},
            {"loan_id": owed["id"], "amount": 5_000},
            {"saving_id": pot["id"], "amount": 3_000},
        ],
    )
    assert api.get("/bills")[0]["kept"] == 400
    assert api.get("/loans")[0]["kept"] == 5_000
    assert api.get("/savings")[0]["kept"] == 3_000
    # Kept money stays in the account.
    assert api.balance(wallet) == 25_000


def test_a_pot_is_never_more_than_the_payment(api: Api) -> None:
    phone = bill(api)
    row = income(api, account_id=api.account())
    received(api, row, keeps=[{"bill_id": phone["id"], "amount": 5_000}])
    assert api.get("/bills")[0]["kept"] == 1_000


def test_business_money_is_not_kept(api: Api) -> None:
    rent = bill(api, area="business", name="Shop rent")
    row = income(api, account_id=api.account())
    received(api, row, keeps=[{"bill_id": rent["id"], "amount": 100}], status=400)
    assert api.get(DEC) == []
    assert api.get("/incomes")[0]["due_on"] == row["due_on"]


def test_a_keep_names_exactly_one_thing(api: Api) -> None:
    phone = bill(api)
    row = income(api, account_id=api.account())
    received(api, row, keeps=[{"amount": 100}], status=422)
    received(api, row, keeps=[{"bill_id": phone["id"], "loan_id": 1, "amount": 100}], status=422)
    received(api, row, keeps=[{"bill_id": 999, "amount": 100}], status=404)
