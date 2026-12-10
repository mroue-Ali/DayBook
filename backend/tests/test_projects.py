from typing import Any

from .conftest import TODAY, Api, FakeClock

HOUR = 3600


def project(api: Api, name: str = "Shop website", rate: int = 2_000, status: int = 201) -> Any:
    return api.post("/projects", {"name": name, "hourly_rate": rate}, status=status)


def timer(api: Api, row: Any, action: str, status: int = 200) -> Any:
    return api.call("POST", f"/projects/{row['id']}/{action}", status=status)


def log(api: Api, row: Any, seconds: int, day: str = TODAY, status: int = 201) -> Any:
    body = {"worked_on": day, "seconds": seconds}
    return api.post(f"/projects/{row['id']}/sessions", body, status=status)


def sessions(api: Api, row: Any, month: str = "2026-12") -> Any:
    return api.get(f"/projects/{row['id']}/sessions?month={month}")


def paid(api: Api, row: Any, amount: int, status: int = 201, **extra: Any) -> Any:
    body = {"amount": amount, "paid_on": TODAY, **extra}
    return api.post(f"/projects/{row['id']}/payments", body, status=status)


def test_pending_grows_while_the_timer_runs(api: Api, clock: FakeClock) -> None:
    site = project(api)  # $20 an hour
    started = timer(api, site, "start")
    assert (started["running_since"] is not None, started["pending"]) == (True, 0)
    clock.advance(seconds=90 * 60)
    (running,) = api.get("/projects")
    assert (running["seconds"], running["earned"], running["pending"]) == (5_400, 3_000, 3_000)
    stopped = timer(api, site, "stop")
    assert (stopped["running_since"], stopped["seconds"], stopped["pending"]) == (
        None,
        5_400,
        3_000,
    )
    clock.advance(seconds=HOUR)
    assert api.get("/projects")[0]["pending"] == 3_000
    (session,) = sessions(api, site)
    assert (session["worked_on"], session["seconds"], session["amount"]) == (TODAY, 5_400, 3_000)


def test_only_one_timer_runs(api: Api, clock: FakeClock) -> None:
    site, logo = project(api), project(api, "Logo", 5_000)
    timer(api, site, "start")
    clock.advance(seconds=HOUR)
    timer(api, logo, "start")
    clock.advance(seconds=HOUR)
    first, second = api.get("/projects")
    assert (first["running_since"], first["earned"]) == (None, 2_000)
    assert (second["running_since"] is not None, second["earned"]) == (True, 5_000)


def test_starting_twice_is_one_session_and_stopping_needs_a_timer(
    api: Api, clock: FakeClock
) -> None:
    site = project(api)
    timer(api, site, "stop", status=409)
    timer(api, site, "start")
    clock.advance(seconds=HOUR)
    assert timer(api, site, "start")["running_since"] is not None
    (session,) = sessions(api, site)
    assert (session["seconds"], session["running_since"] is not None) == (HOUR, True)


def test_a_timer_stopped_at_once_leaves_nothing_behind(api: Api) -> None:
    site = project(api)
    timer(api, site, "start")
    timer(api, site, "stop")
    assert sessions(api, site) == []


def test_time_typed_by_hand_and_corrected(api: Api) -> None:
    site = project(api)
    session = log(api, site, 2 * HOUR, "2026-11-30")
    log(api, site, HOUR)
    assert [s["worked_on"] for s in sessions(api, site)] == [TODAY]
    assert [s["amount"] for s in sessions(api, site, "2026-11")] == [4_000]
    path = f"/projects/{site['id']}/sessions/{session['id']}"
    edited = api.patch(path, {"seconds": HOUR // 2, "worked_on": "2026-12-01"})
    assert (edited["amount"], edited["worked_on"]) == (1_000, "2026-12-01")
    assert api.get("/projects")[0]["earned"] == 3_000
    api.delete(path)
    assert api.get("/projects")[0]["earned"] == 2_000
    log(api, site, 0, status=422)
    log(api, site, 24 * HOUR + 1, status=422)


def test_a_running_session_is_stopped_before_it_is_corrected(api: Api) -> None:
    site = project(api)
    timer(api, site, "start")
    (running,) = sessions(api, site)
    api.patch(f"/projects/{site['id']}/sessions/{running['id']}", {"seconds": 60}, status=409)


def test_a_new_price_applies_to_new_time(api: Api) -> None:
    site = project(api)
    log(api, site, HOUR)
    api.patch(f"/projects/{site['id']}", {"hourly_rate": 3_000})
    log(api, site, HOUR)
    assert api.get("/projects")[0]["earned"] == 5_000
    assert sorted(s["rate"] for s in sessions(api, site)) == [2_000, 3_000]


def test_cents_are_rounded_once_for_the_whole_project(api: Api) -> None:
    site = project(api, rate=1_000)
    for _ in range(3):
        log(api, site, 2)  # 0.56 of a cent each
    assert [s["amount"] for s in sessions(api, site)] == [1, 1, 1]
    assert api.get("/projects")[0]["earned"] == 2


def test_getting_paid_is_income_and_lowers_what_is_pending(api: Api) -> None:
    wallet = api.account(opening=1_000)
    freelance = api.category("personal", "income", "Freelance")
    site = project(api)
    log(api, site, 5 * HOUR)
    after = paid(api, site, 6_000, account_id=wallet, category_id=freelance)
    assert (after["earned"], after["paid"], after["pending"]) == (10_000, 6_000, 4_000)
    assert after["payments"][0]["account_name"] == "Wallet"
    assert api.summary("personal") == {"balance": 7_000, "income": 6_000, "expense": 0}
    (entry,) = api.get("/transactions?area=personal&month=2026-12")
    assert (entry["kind"], entry["project_name"], entry["category_name"]) == (
        "income",
        "Shop website",
        "Freelance",
    )


def test_a_client_can_pay_ahead_or_outside_my_accounts(api: Api) -> None:
    site = project(api)
    assert paid(api, site, 5_000)["pending"] == -5_000
    assert api.summary("personal")["income"] == 0


def test_the_category_must_be_income_in_the_accounts_area(api: Api) -> None:
    till = api.account("business")
    site = project(api)
    paid(
        api,
        site,
        100,
        account_id=till,
        category_id=api.category("personal", "income", "X"),
        status=400,
    )
    paid(api, site, 100, category_id=api.category("business", "income", "Y"), status=400)
    paid(api, site, 100, account_id=till, category_id=api.category("business", "income", "Z"))
    assert api.summary("business")["income"] == 100


def test_payments_are_only_changed_from_the_project(api: Api) -> None:
    wallet = api.account()
    site = project(api)
    payment = paid(api, site, 5_000, account_id=wallet)["payments"][0]["id"]
    entry = api.get("/transactions?area=personal&month=2026-12")[0]["id"]
    api.delete(f"/transactions/{entry}", status=409)
    api.delete(f"/projects/{site['id']}/payments/{payment}")
    assert api.balance(wallet) == 0
    assert api.get("/projects")[0]["paid"] == 0


def test_a_finished_project_is_archived(api: Api) -> None:
    site, logo = project(api), project(api, "Logo")
    timer(api, site, "start")
    archived = api.patch(f"/projects/{site['id']}", {"archived": True})
    assert (archived["archived"], archived["running_since"]) == (True, None)
    timer(api, site, "start", status=409)
    log(api, site, HOUR, status=409)
    assert [p["name"] for p in api.get("/projects")] == ["Logo", "Shop website"]
    assert logo["archived"] is False


def test_deleting_a_project_removes_its_time_and_payments(api: Api) -> None:
    wallet = api.account()
    site = project(api)
    log(api, site, HOUR)
    paid(api, site, 2_000, account_id=wallet)
    api.delete(f"/projects/{site['id']}")
    assert api.get("/projects") == []
    assert api.balance(wallet) == 0


def test_today_adds_up_what_open_projects_owe(api: Api) -> None:
    site, done = project(api), project(api, "Old")
    log(api, site, HOUR)
    log(api, done, HOUR)
    paid(api, site, 500)
    api.patch(f"/projects/{done['id']}", {"archived": True})
    assert api.get("/today")["freelance_pending"] == 1_500
