import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import cli
from app.bootstrap import BootstrapError, ensure_user
from app.config import Settings
from app.models import Account, Category, User

from .conftest import ORIGIN, PASSWORD, USERNAME, Api, FakeClock


def login(client: TestClient, password: str = PASSWORD, **kwargs: object) -> int:
    body = {"username": USERNAME, "password": password}
    return client.post("/api/auth/login", json=body, **kwargs).status_code  # type: ignore[arg-type]


def test_signing_in_and_out(anon: TestClient) -> None:
    assert anon.get("/api/auth/me").status_code == 401
    assert login(anon) == 200
    assert anon.get("/api/auth/me").json() == {"username": USERNAME}
    assert anon.post("/api/auth/logout").status_code == 204
    assert anon.get("/api/auth/me").status_code == 401


def test_wrong_password_is_refused(anon: TestClient) -> None:
    assert login(anon, "wrong password here") == 401
    assert anon.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize(
    "path", ["/accounts", "/categories", "/transactions?area=personal&month=2026-12", "/loans"]
)
def test_data_needs_a_session(anon: TestClient, path: str) -> None:
    assert anon.get(f"/api{path}").status_code == 401


def test_cookie_is_locked_down(anon: TestClient) -> None:
    response = anon.post("/api/auth/login", json={"username": USERNAME, "password": PASSWORD})
    cookie = response.headers["set-cookie"].lower()
    assert cookie.startswith("__host-")
    for flag in ("httponly", "secure", "samesite=strict", "path=/"):
        assert flag in cookie


def test_session_lasts_thirty_days_from_the_last_visit(anon: TestClient, clock: FakeClock) -> None:
    login(anon)
    clock.advance(days=29)
    assert anon.get("/api/auth/me").status_code == 200  # slides the deadline forward
    clock.advance(days=29)
    assert anon.get("/api/auth/me").status_code == 200
    clock.advance(days=31)
    assert anon.get("/api/auth/me").status_code == 401


def test_guessing_is_slowed_down_per_real_address(anon: TestClient) -> None:
    # nginx overwrites X-Real-IP but appends to X-Forwarded-For, so only the first is trusted.
    for i in range(5):
        headers = {"X-Real-IP": "203.0.113.9", "X-Forwarded-For": f"10.0.0.{i}"}
        assert login(anon, "wrong password here", headers=headers) == 401
    headers = {"X-Real-IP": "203.0.113.9", "X-Forwarded-For": "10.0.0.99"}
    assert login(anon, headers=headers) == 429
    assert login(anon, headers={"X-Real-IP": "198.51.100.7"}) == 200


def test_requests_from_a_sibling_site_are_refused(anon: TestClient) -> None:
    login(anon)
    sibling = {"Origin": "https://other.mroueali.com"}
    assert anon.post("/api/auth/logout", headers=sibling).status_code == 403
    del anon.headers["Origin"]
    assert anon.post("/api/auth/logout").status_code == 403
    assert anon.get("/api/auth/me").status_code == 200


def test_changing_the_password_ends_other_sessions(api: Api, app: FastAPI) -> None:
    other = TestClient(app, base_url=ORIGIN, headers={"Origin": ORIGIN})
    assert login(other) == 200

    new = "a brand new password"
    wrong = {"current_password": "nope", "new_password": new}
    api.post("/auth/password", wrong, status=400)
    short = {"current_password": PASSWORD, "new_password": "short"}
    api.post("/auth/password", short, status=422)
    api.post("/auth/password", {"current_password": PASSWORD, "new_password": new}, status=204)

    assert api.get("/auth/me") == {"username": USERNAME}
    assert other.get("/api/auth/me").status_code == 401
    assert login(other) == 401
    assert login(other, new) == 200


def test_first_start_creates_the_user_once(
    app: FastAPI, anon: TestClient, settings: Settings
) -> None:
    changed = settings.model_copy(update={"app_username": "someone-else"})
    with app.state.ctx.sessionmaker() as db:
        ensure_user(db, changed)
        db.commit()
        assert [u.username for u in db.query(User)] == [USERNAME]
        assert db.query(Account).count() == 2
        assert db.query(Category).filter_by(area="business").count() > 0


def test_placeholder_secrets_are_refused(
    app: FastAPI, anon: TestClient, settings: Settings
) -> None:
    with pytest.raises(ValidationError):
        Settings(app_url=ORIGIN, secret_key="change-me", _env_file=None)
    with app.state.ctx.sessionmaker() as db:
        db.query(User).delete()
        weak = Settings(**{**settings.model_dump(), "app_password": "change-me"}, _env_file=None)
        with pytest.raises(BootstrapError, match="APP_PASSWORD"):
            ensure_user(db, weak)


def test_unknown_api_paths_are_json_404s(api: Api) -> None:
    assert api.get("/nope", status=404) == {"detail": "Not Found"}


def test_healthz_needs_no_session(anon: TestClient) -> None:
    assert anon.get("/healthz").json() == {"ok": True}


def test_a_lost_password_can_be_reset_from_the_server(
    api: Api, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("APP_URL", settings.app_url)
    monkeypatch.setenv("SECRET_KEY", settings.secret_key.get_secret_value())
    monkeypatch.setenv("DATABASE_URL", settings.database_url)

    monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt: "short")
    assert cli.reset_password() == 1
    assert api.get("/auth/me") == {"username": USERNAME}

    monkeypatch.setattr(cli.getpass, "getpass", lambda _prompt: "a brand new password")
    assert cli.reset_password() == 0
    api.get("/auth/me", status=401)
    assert login(api.client) == 401
    assert login(api.client, "a brand new password") == 200
