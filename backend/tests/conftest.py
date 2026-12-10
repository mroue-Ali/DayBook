"""Tests run against a real Postgres (a throwaway container), through the HTTP API."""

from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from testcontainers.community.postgres import PostgresContainer
from testcontainers.core.config import testcontainers_config

from app.bootstrap import ensure_user
from app.config import Settings
from app.main import create_app
from app.models import Base

ORIGIN = "https://testserver"
USERNAME = "ali"
PASSWORD = "correct horse battery staple"
TODAY = "2026-12-03"

# The helper container that cleans up after a killed run. The fixture below already stops the
# database, and on Docker Desktop the helper often fails to start (it reads its port too early).
testcontainers_config.ryuk_disabled = True


class FakeClock:
    """Unix time under the test's control. Starts at 2026-12-03 12:00 in Beirut."""

    def __init__(self) -> None:
        self.now = 0.0
        self.reset()

    def __call__(self) -> float:
        return self.now

    def reset(self) -> None:
        self.now = datetime(2026, 12, 3, 10, 0, tzinfo=UTC).timestamp()

    def advance(self, *, days: float = 0, seconds: float = 0) -> None:
        self.now += days * 86400 + seconds


class Api:
    """Thin wrapper that checks the status and returns the JSON."""

    def __init__(self, client: TestClient) -> None:
        self.client = client

    def login(self) -> None:
        response = self.client.post(
            "/api/auth/login", json={"username": USERNAME, "password": PASSWORD}
        )
        assert response.status_code == 200, response.text

    def call(self, method: str, path: str, body: Any = None, status: int = 200) -> Any:
        response = self.client.request(method, f"/api{path}", json=body)
        assert response.status_code == status, f"{response.status_code}: {response.text}"
        return response.json() if response.content else None

    def get(self, path: str, status: int = 200) -> Any:
        return self.call("GET", path, status=status)

    def post(self, path: str, body: Any = None, status: int = 201) -> Any:
        return self.call("POST", path, body, status)

    def patch(self, path: str, body: Any, status: int = 200) -> Any:
        return self.call("PATCH", path, body, status)

    def put(self, path: str, body: Any, status: int = 200) -> Any:
        return self.call("PUT", path, body, status)

    def delete(self, path: str, status: int = 204) -> Any:
        return self.call("DELETE", path, status=status)

    # Shortcuts used by many tests.

    def account(self, area: str = "personal", name: str = "Wallet", opening: int = 0) -> int:
        body = {"area": area, "name": name, "type": "cash", "opening_balance": opening}
        return int(self.post("/accounts", body)["id"])

    def category(self, area: str, kind: str, name: str) -> int:
        return int(self.post("/categories", {"area": area, "kind": kind, "name": name})["id"])

    def balance(self, account_id: int) -> int:
        return next(int(a["balance"]) for a in self.get("/accounts") if a["id"] == account_id)

    def summary(self, area: str, month: str = "2026-12") -> Any:
        return self.get(f"/summary?area={area}&month={month}")


@pytest.fixture(scope="session")
def settings() -> Iterator[Settings]:
    with PostgresContainer("postgres:17", driver="psycopg") as postgres:
        yield Settings(
            app_url=ORIGIN,
            secret_key="test-secret-key-that-is-long-enough-0123456789",
            app_username=USERNAME,
            app_password=PASSWORD,
            database_url=postgres.get_connection_url(),
            _env_file=None,
        )


@pytest.fixture(scope="session")
def session_clock() -> FakeClock:
    return FakeClock()


@pytest.fixture(scope="session")
def app(settings: Settings, session_clock: FakeClock) -> Iterator[FastAPI]:
    app = create_app(settings, clock=session_clock)
    with TestClient(app):  # runs the startup: migrations and the first user
        yield app


@pytest.fixture
def clock(session_clock: FakeClock) -> FakeClock:
    return session_clock


@pytest.fixture
def anon(app: FastAPI, settings: Settings, clock: FakeClock) -> Iterator[TestClient]:
    """A signed-out browser on a fresh database that has only the user and the defaults."""
    clock.reset()
    app.state.ctx.throttle.reset()
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with app.state.ctx.sessionmaker() as db:
        db.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
        ensure_user(db, settings)
        db.commit()
    yield TestClient(app, base_url=ORIGIN, headers={"Origin": ORIGIN})


@pytest.fixture
def api(anon: TestClient) -> Api:
    """The same browser, signed in."""
    api = Api(anon)
    api.login()
    return api
