"""The built frontend, served by the backend itself."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def site(tmp_path: Path) -> TestClient:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<title>my money</title>")
    (tmp_path / "assets" / "index-abc123.js").write_text("1")
    settings = Settings(
        app_url="https://testserver",
        secret_key="x" * 40,
        database_url="postgresql+psycopg://nobody@localhost:1/none",  # never connected to
        static_dir=str(tmp_path),
        _env_file=None,
    )
    return TestClient(create_app(settings), base_url="https://testserver")


@pytest.mark.parametrize("path", ["/", "/money/business", "/todos/religious"])
def test_every_page_address_opens_the_app(site: TestClient, path: str) -> None:
    response = site.get(path)
    assert (response.status_code, response.text) == (200, "<title>my money</title>")
    # Checked again on every visit, so a deploy shows up right away.
    assert response.headers["cache-control"] == "no-cache"


def test_hashed_files_are_kept_by_the_browser(site: TestClient) -> None:
    assert "immutable" in site.get("/assets/index-abc123.js").headers["cache-control"]


@pytest.mark.parametrize("path", ["/api/nope", "/assets/index-old.js"])
def test_missing_files_and_api_paths_are_not_the_app(site: TestClient, path: str) -> None:
    assert site.get(path).status_code == 404


def test_pages_cannot_be_framed_or_run_foreign_scripts(site: TestClient) -> None:
    headers = site.get("/").headers
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert "script-src 'self'" in headers["content-security-policy"]
    assert "strict-transport-security" in headers
