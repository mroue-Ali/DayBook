"""Kept money: what is put aside for a payment's next one."""

from typing import Any

from .conftest import TODAY, Api
from .test_bills import bill
from .test_bills import pay as pay_bill
from .test_loans import loan
from .test_loans import pay as pay_loan
from .test_savings import move, weekly


def keep(api: Api, what: str, row: Any, kept: int, status: int = 200) -> Any:
    return api.put(f"/{what}/{row['id']}/kept", {"kept": kept}, status=status)


def test_a_pot_is_set_by_hand_up_to_what_is_needed(api: Api) -> None:
    phone = bill(api)
    assert phone["kept"] == 0
    assert keep(api, "bills", phone, 600)["kept"] == 600
    assert keep(api, "bills", phone, 9_999)["kept"] == 1_000
    assert keep(api, "bills", phone, 0)["kept"] == 0
    keep(api, "bills", phone, -1, status=422)


def test_only_personal_money_is_kept(api: Api) -> None:
    rent = bill(api, area="business")
    assert "personal" in keep(api, "bills", rent, 100, status=400)["detail"]
    lent = loan(api, direction="owed_to_me")
    keep(api, "loans", lent, 100, status=400)


def test_paying_a_fixed_payment_empties_its_pot(api: Api) -> None:
    phone = bill(api, account_id=api.account(opening=5_000))
    keep(api, "bills", phone, 1_000)
    assert pay_bill(api, phone)["kept"] == 0


def test_skipping_leaves_the_pot_for_the_next_one(api: Api) -> None:
    phone = bill(api)
    keep(api, "bills", phone, 700)
    after = api.call("POST", f"/bills/{phone['id']}/skip", {"due_on": phone["due_on"]})
    assert after["kept"] == 700


def test_a_lower_amount_lowers_the_pot(api: Api) -> None:
    phone = bill(api)
    keep(api, "bills", phone, 1_000)
    assert api.patch(f"/bills/{phone['id']}", {"amount": 800})["kept"] == 800


def test_a_loan_payment_takes_from_its_pot(api: Api) -> None:
    owed = loan(api, due_on="2027-03-01")
    assert keep(api, "loans", owed, 12_000)["kept"] == 12_000
    assert pay_loan(api, owed["id"], 10_000)["kept"] == 2_000
    assert pay_loan(api, owed["id"], 5_000)["kept"] == 0


def test_a_loan_without_a_due_date_keeps_nothing(api: Api) -> None:
    # It is in no plan, so a pot would be money taken from Left to spend that no row shows.
    assert keep(api, "loans", loan(api), 5_000)["kept"] == 0
    owed = loan(api, due_on="2027-03-01")
    keep(api, "loans", owed, 5_000)
    assert api.patch(f"/loans/{owed['id']}", {"due_on": None})["kept"] == 0


def test_a_loans_pot_is_never_more_than_what_is_left(api: Api) -> None:
    owed = loan(api, due_on="2027-03-01")
    assert keep(api, "loans", owed, 60_000)["kept"] == 50_000
    assert pay_loan(api, owed["id"], 45_000)["kept"] == 5_000
    assert pay_loan(api, owed["id"], 5_000)["kept"] == 0


def test_a_deposit_takes_from_the_savings_pot(api: Api) -> None:
    pot = weekly(api)
    assert keep(api, "savings", pot, 9_999)["kept"] == 3_000
    assert move(api, pot, "deposit", 2_000)["kept"] == 1_000
    assert move(api, pot, "withdrawal", 500)["kept"] == 1_000


def test_a_saving_without_a_plan_keeps_nothing(api: Api) -> None:
    pot = weekly(api)
    keep(api, "savings", pot, 3_000)
    assert api.patch(f"/savings/{pot['id']}", {"repeat": "none"})["kept"] == 0
    assert keep(api, "savings", pot, 100)["kept"] == 0


def test_today_is_untouched_by_pots(api: Api) -> None:
    wallet = api.account(opening=5_000)
    keep(api, "bills", bill(api, account_id=wallet), 1_000)
    assert api.balance(wallet) == 5_000
    assert api.get("/today")["date"] == TODAY
