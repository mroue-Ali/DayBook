from typing import Any

import pytest

from .conftest import TODAY, Api, FakeClock


def loan(api: Api, status: int = 201, **extra: Any) -> Any:
    body = {
        "area": "personal",
        "direction": "i_owe",
        "kind": "cash",
        "counterparty": "Hassan",
        "amount": 50_000,
        "started_on": TODAY,
        **extra,
    }
    return api.post("/loans", body, status=status)


def pay(api: Api, loan_id: int, amount: int, status: int = 201, **extra: Any) -> Any:
    body = {"amount": amount, "paid_on": TODAY, **extra}
    return api.post(f"/loans/{loan_id}/payments", body, status=status)


def test_borrowed_cash_is_never_income_or_expense(api: Api) -> None:
    wallet = api.account(opening=1_000)
    borrowed = loan(api, account_id=wallet)
    assert api.balance(wallet) == 51_000
    pay(api, borrowed["id"], 20_000, account_id=wallet)
    assert api.balance(wallet) == 31_000
    assert api.summary("personal") == {"balance": 31_000, "income": 0, "expense": 0}


def test_lent_cash_goes_out_and_comes_back(api: Api) -> None:
    wallet = api.account(opening=60_000)
    lent = loan(api, direction="owed_to_me", account_id=wallet)
    assert api.balance(wallet) == 10_000
    pay(api, lent["id"], 50_000, account_id=wallet)
    assert api.summary("personal") == {"balance": 60_000, "income": 0, "expense": 0}


def test_a_customers_unpaid_bill_is_income_when_paid(api: Api) -> None:
    till = api.account("business")
    sales = api.category("business", "income", "Orders")
    bill = loan(
        api, area="business", direction="owed_to_me", kind="bill", counterparty="Rana", amount=8_000
    )
    assert api.summary("business")["income"] == 0
    pay(api, bill["id"], 8_000, account_id=till, category_id=sales)
    assert api.summary("business") == {"balance": 8_000, "income": 8_000, "expense": 0}


def test_a_suppliers_unpaid_bill_is_expense_when_paid(api: Api) -> None:
    till = api.account("business", opening=10_000)
    bill = loan(api, area="business", kind="bill", counterparty="Filament shop", amount=4_000)
    pay(api, bill["id"], 1_500, account_id=till)
    assert api.summary("business") == {"balance": 8_500, "income": 0, "expense": 1_500}


def test_partial_payments_until_settled(api: Api) -> None:
    owed = loan(api, amount=10_000)
    assert (owed["paid"], owed["remaining"], owed["settled"]) == (0, 10_000, False)
    after = pay(api, owed["id"], 4_000)
    assert (after["paid"], after["remaining"], after["settled"]) == (4_000, 6_000, False)
    assert "60.00" in pay(api, owed["id"], 6_001, status=409)["detail"]
    after = pay(api, owed["id"], 6_000)
    assert (after["remaining"], after["settled"]) == (0, True)
    assert [p["amount"] for p in after["payments"]] == [4_000, 6_000]


def test_a_payment_need_not_touch_an_account(api: Api) -> None:
    wallet = api.account(opening=1_000)
    owed = loan(api)
    pay(api, owed["id"], 500)
    assert api.balance(wallet) == 1_000


def test_removing_a_payment_reopens_the_loan_and_returns_the_money(api: Api) -> None:
    wallet = api.account(opening=50_000)
    owed = loan(api)
    paid = pay(api, owed["id"], 50_000, account_id=wallet)
    api.delete(f"/loans/{owed['id']}/payments/{paid['payments'][0]['id']}")
    assert api.balance(wallet) == 50_000
    assert api.get("/loans")[0]["settled"] is False


def test_deleting_a_loan_undoes_everything_it_did(api: Api) -> None:
    wallet = api.account(opening=1_000)
    owed = loan(api, account_id=wallet)
    pay(api, owed["id"], 10_000, account_id=wallet)
    api.delete(f"/loans/{owed['id']}")
    assert api.balance(wallet) == 1_000
    assert api.get("/loans") == []
    assert api.get("/transactions?area=personal&month=2026-12") == []


def test_loan_entries_are_only_changed_from_the_loan(api: Api) -> None:
    wallet = api.account()
    owed = loan(api, account_id=wallet)
    (row,) = api.get("/transactions?area=personal&month=2026-12")
    assert (row["kind"], row["loan_id"], row["loan_counterparty"]) == (
        "loan_in",
        owed["id"],
        "Hassan",
    )
    api.delete(f"/transactions/{row['id']}", status=409)
    body = {"kind": "expense", "account_id": wallet, "amount": 1, "occurred_on": TODAY}
    api.put(f"/transactions/{row['id']}", body, status=409)


def test_editing_a_loan_keeps_its_opening_entry_in_step(api: Api) -> None:
    wallet = api.account()
    owed = loan(api, account_id=wallet)
    pay(api, owed["id"], 20_000)
    edited = api.patch(
        f"/loans/{owed['id']}",
        {"amount": 30_000, "started_on": "2026-11-20", "counterparty": "Ali H", "due_on": TODAY},
    )
    assert (edited["remaining"], edited["counterparty"]) == (10_000, "Ali H")
    assert api.balance(wallet) == 30_000
    assert len(api.get("/transactions?area=personal&month=2026-11")) == 1
    api.patch(f"/loans/{owed['id']}", {"amount": 19_999}, status=409)
    assert api.patch(f"/loans/{owed['id']}", {"due_on": None})["due_on"] is None


def test_loans_stay_inside_their_area(api: Api) -> None:
    till = api.account("business")
    loan(api, account_id=till, status=400)
    owed = loan(api)
    pay(api, owed["id"], 100, account_id=till, status=400)


@pytest.mark.parametrize("area", ["personal", "business"])
def test_list_can_be_narrowed_to_an_area(api: Api, area: str) -> None:
    loan(api, area="personal")
    loan(api, area="business")
    assert [row["area"] for row in api.get(f"/loans?area={area}")] == [area]


def test_an_unpaid_bill_moves_no_cash_when_it_starts(api: Api) -> None:
    loan(api, kind="bill", account_id=api.account(), status=422)


def test_category_needs_a_bill_and_an_account(api: Api) -> None:
    wallet = api.account()
    food = api.category("personal", "expense", "Food")
    cash = loan(api)
    pay(api, cash["id"], 100, account_id=wallet, category_id=food, status=400)
    bill = loan(api, kind="bill")
    pay(api, bill["id"], 100, category_id=food, status=400)
    pay(api, bill["id"], 100, account_id=wallet, category_id=food)


def test_an_account_used_by_a_loan_cannot_be_deleted(api: Api) -> None:
    wallet = api.account()
    loan(api, account_id=wallet)
    api.delete(f"/accounts/{wallet}", status=409)


def test_a_plan_is_fixed_when_set_and_only_a_new_due_date_or_amount_resets_it(
    api: Api, clock: FakeClock
) -> None:
    owed = loan(api, due_on="2027-12-31")
    assert (owed["plan_from"], owed["plan_paid"]) == (TODAY, 0)
    clock.advance(days=3)
    pay(api, owed["id"], 10_000)
    renamed = api.patch(
        f"/loans/{owed['id']}", {"counterparty": "Hassan K", "due_on": "2027-12-31"}
    )
    assert (renamed["plan_from"], renamed["plan_paid"]) == (TODAY, 0)
    later = api.patch(f"/loans/{owed['id']}", {"due_on": "2028-06-30"})
    assert later["plan_from"] != TODAY
    assert later["plan_paid"] == 10_000
    undated = api.patch(f"/loans/{owed['id']}", {"due_on": None})
    assert undated["plan_from"] is None
