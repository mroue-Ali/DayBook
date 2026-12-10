import pytest

from .conftest import TODAY, Api


def entry(
    account_id: int, kind: str = "expense", amount: int = 1000, **extra: object
) -> dict[str, object]:
    return {
        "kind": kind,
        "account_id": account_id,
        "amount": amount,
        "occurred_on": TODAY,
        **extra,
    }


def test_balance_is_opening_plus_every_entry(api: Api) -> None:
    wallet = api.account(opening=10_000)
    bank = api.account(name="Bank")
    api.post("/transactions", entry(wallet, "income", 5_000))
    api.post("/transactions", entry(wallet, "expense", 1_250))
    api.post("/transactions", entry(wallet, "expense", 1_250))
    api.post("/transactions", entry(wallet, "transfer", 2_000, transfer_account_id=bank))
    api.post("/transactions", entry(wallet, "transfer", 500, transfer_account_id=bank))
    api.post("/transactions", entry(bank, "transfer", 100, transfer_account_id=wallet))

    assert api.balance(wallet) == 10_000 + 5_000 - 2_500 - 2_500 + 100
    assert api.balance(bank) == 2_500 - 100


def test_personal_and_business_never_mix(api: Api) -> None:
    home = api.account("personal", opening=1_000)
    shop = api.account("business", opening=50_000)
    api.post("/transactions", entry(shop, "income", 8_000))
    api.post("/transactions", entry(home, "expense", 300))
    # Paying myself from the business moves cash without being income or expense.
    api.post("/transactions", entry(shop, "transfer", 2_000, transfer_account_id=home))

    assert api.summary("business") == {"balance": 56_000, "income": 8_000, "expense": 0}
    assert api.summary("personal") == {"balance": 2_700, "income": 0, "expense": 300}


def test_a_transfer_between_areas_is_listed_in_both(api: Api) -> None:
    home, shop = api.account("personal"), api.account("business")
    api.post("/transactions", entry(shop, "transfer", 2_000, transfer_account_id=home))
    for area in ("personal", "business"):
        rows = api.get(f"/transactions?area={area}&month=2026-12")
        assert [r["amount"] for r in rows] == [2_000]


def test_entries_are_listed_by_month_newest_first(api: Api) -> None:
    wallet = api.account()
    for day in ("2026-11-30", "2026-12-01", "2026-12-31", "2027-01-01"):
        api.post("/transactions", {**entry(wallet), "occurred_on": day})
    rows = api.get("/transactions?area=personal&month=2026-12")
    assert [r["occurred_on"] for r in rows] == ["2026-12-31", "2026-12-01"]
    assert api.summary("personal", "2026-12")["expense"] == 2_000


def test_month_must_be_a_real_month(api: Api) -> None:
    api.get("/transactions?area=personal&month=2026-13", status=422)
    api.get("/summary?area=personal&month=december", status=422)


def test_editing_an_entry_changes_the_balance(api: Api) -> None:
    wallet, bank = api.account(opening=5_000), api.account(name="Bank")
    row = api.post("/transactions", entry(wallet, "expense", 1_000, note="  Lunch "))
    assert row["note"] == "Lunch"
    api.put(f"/transactions/{row['id']}", entry(bank, "income", 700))
    assert (api.balance(wallet), api.balance(bank)) == (5_000, 700)
    api.delete(f"/transactions/{row['id']}")
    assert (api.balance(wallet), api.balance(bank)) == (5_000, 0)
    api.delete(f"/transactions/{row['id']}", status=404)


@pytest.mark.parametrize("amount", [0, -5, 12.5, "abc", 10**15])
def test_amount_must_be_whole_positive_cents(api: Api, amount: object) -> None:
    wallet = api.account()
    api.post("/transactions", {**entry(wallet), "amount": amount}, status=422)


def test_transfers_need_two_different_accounts(api: Api) -> None:
    wallet, bank = api.account(), api.account(name="Bank")
    api.post("/transactions", entry(wallet, "transfer"), status=422)
    api.post("/transactions", entry(wallet, "transfer", transfer_account_id=wallet), status=422)
    api.post("/transactions", entry(wallet, "expense", transfer_account_id=bank), status=422)


def test_category_must_fit_the_entry(api: Api) -> None:
    wallet = api.account("personal")
    food = api.category("personal", "expense", "Food")
    sales = api.category("business", "income", "Orders")
    row = api.post("/transactions", entry(wallet, category_id=food))
    assert (row["category_name"], row["account_name"], row["area"]) == (
        "Food",
        "Wallet",
        "personal",
    )
    api.post("/transactions", entry(wallet, "income", category_id=food), status=400)
    api.post("/transactions", entry(wallet, "income", category_id=sales), status=400)
    api.post("/transactions", entry(wallet, category_id=9999), status=400)


def test_loan_kinds_cannot_be_entered_by_hand(api: Api) -> None:
    api.post("/transactions", entry(api.account(), "loan_in"), status=422)


def test_account_names_are_unique_within_an_area(api: Api) -> None:
    api.account("personal", "Bank")
    api.account("business", "Bank")
    body = {"area": "personal", "name": "Bank", "type": "bank", "opening_balance": 0}
    assert "already" in api.post("/accounts", body, status=409)["detail"]


def test_used_accounts_are_archived_not_deleted(api: Api) -> None:
    wallet, unused = api.account(), api.account(name="Mistake")
    row = api.post("/transactions", entry(wallet, "income", 900))
    api.delete(f"/accounts/{unused}")
    api.delete(f"/accounts/{wallet}", status=409)

    # Money can't disappear into an archived account.
    api.patch(f"/accounts/{wallet}", {"archived": True}, status=409)
    api.put(f"/transactions/{row['id']}", entry(wallet, "income", 1))
    api.post("/transactions", entry(wallet, "expense", 1))
    assert api.patch(f"/accounts/{wallet}", {"archived": True})["archived"] is True
    api.post("/transactions", entry(wallet), status=400)


def test_editing_an_account(api: Api) -> None:
    wallet = api.account(opening=1_000)
    updated = api.patch(f"/accounts/{wallet}", {"name": "Pocket", "opening_balance": -200})
    assert (updated["name"], updated["balance"]) == ("Pocket", -200)
    api.patch(f"/accounts/{wallet}", {"name": None}, status=422)


def test_used_categories_are_archived_not_deleted(api: Api) -> None:
    wallet = api.account()
    food = api.category("personal", "expense", "Food")
    unused = api.category("personal", "expense", "Typo")
    api.post("/transactions", entry(wallet, category_id=food))
    api.delete(f"/categories/{unused}")
    api.delete(f"/categories/{food}", status=409)
    assert api.patch(f"/categories/{food}", {"archived": True})["archived"] is True
    api.post("/transactions", entry(wallet, category_id=food), status=400)
