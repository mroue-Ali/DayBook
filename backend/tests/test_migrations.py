from collections.abc import Iterator
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from fastapi import FastAPI
from sqlalchemy import Connection, Engine, create_engine, make_url, text

from app import migrate
from app.config import Settings
from app.models import Base

ZONE = "Asia/Beirut"
EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]


def test_migrations_match_the_models(app: FastAPI) -> None:
    with app.state.ctx.engine.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


@pytest.fixture
def old_database(settings: Settings) -> Iterator[Engine]:
    """A database of its own, as it was before religious tasks became habits."""
    server = create_engine(settings.database_url, isolation_level="AUTOCOMMIT")
    url = make_url(settings.database_url).set(database="before_habits")
    with server.connect() as connection:
        connection.execute(text("CREATE DATABASE before_habits"))
    engine = create_engine(url)
    migrate.upgrade(url.render_as_string(hide_password=False), ZONE, "0004")
    yield engine
    engine.dispose()
    with server.connect() as connection:
        connection.execute(text("DROP DATABASE before_habits"))
    server.dispose()


def add_task(
    db: Connection,
    title: str,
    due_on: date | None = None,
    repeat: str = "none",
    *,
    area: str = "religious",
    notes: str | None = None,
    done: tuple[date | None, date] | None = None,  # the date it was for, and the day it was done
    finished: bool = False,
) -> None:
    task_id = db.execute(
        text(
            "INSERT INTO tasks (area, title, notes, important, due_on, repeat, anchor_on,"
            " completed_at) VALUES (:area, :title, :notes, true, :due_on, :repeat, :due_on,"
            " CASE WHEN :finished THEN now() END) RETURNING id"
        ),
        {
            "area": area,
            "title": title,
            "notes": notes,
            "due_on": due_on,
            "repeat": repeat,
            "finished": finished,
        },
    ).scalar_one()
    if done:
        db.execute(
            text(
                "INSERT INTO task_completions (task_id, due_on, completed_on)"
                " VALUES (:task_id, :due_on, :completed_on)"
            ),
            {"task_id": task_id, "due_on": done[0], "completed_on": done[1]},
        )


def test_religious_tasks_become_habits(old_database: Engine) -> None:
    today = datetime.now(ZoneInfo(ZONE)).date()

    def day(n: int) -> date:
        return today + timedelta(days=n)

    with old_database.begin() as db:
        add_task(db, "daily, late", day(-3), "daily", notes="after Fajr")
        add_task(db, "daily, done today", day(1), "daily", done=(today, today))
        add_task(db, "daily, done yesterday", today, "daily", done=(day(-1), day(-1)))
        add_task(db, "weekly, later", day(4), "weekly")
        add_task(db, "weekly, done today", day(7), "weekly", done=(today, today))
        add_task(db, "weekly, done today for another day", day(5), "weekly", done=(day(-2), today))
        add_task(db, "once, late", day(-2))
        add_task(db, "once, later", day(9))
        add_task(db, "monthly", day(3), "monthly")
        add_task(db, "yearly", day(3), "yearly")
        add_task(db, "no date")
        add_task(db, "finished", day(-1), done=(day(-1), day(-1)), finished=True)
        add_task(db, "work", today, "daily", area="work")
        add_task(db, "personal", area="personal")

    url = old_database.url.render_as_string(hide_password=False)
    migrate.upgrade(url, ZONE)

    with old_database.connect() as db:
        rows: list[Any] = list(
            db.execute(
                text(
                    "SELECT title, weekdays, starts_on, ends_on,"
                    " (SELECT array_agg(day) FROM habit_ticks WHERE habit_id = habits.id)"
                    " FROM habits ORDER BY id"
                )
            )
        )
        assert [tuple(row) for row in rows] == [
            ("daily, late", EVERY_DAY, today, None, None),
            ("daily, done today", EVERY_DAY, today, None, [today]),
            ("daily, done yesterday", EVERY_DAY, today, None, None),
            ("weekly, later", [day(4).weekday()], day(4), None, None),
            ("weekly, done today", [today.weekday()], today, None, [today]),
            ("weekly, done today for another day", [day(5).weekday()], day(5), None, None),
            ("once, late", None, today, None, None),
            ("once, later", None, day(9), None, None),
        ]
        notes = db.execute(text("SELECT notes FROM habits WHERE title = 'daily, late'")).scalar()
        assert notes == "after Fajr"
        tasks = db.execute(text("SELECT title, area FROM tasks ORDER BY id"))
        assert [tuple(row) for row in tasks] == [
            ("monthly", "personal"),
            ("yearly", "personal"),
            ("no date", "personal"),
            ("finished", "personal"),
            ("work", "work"),
            ("personal", "personal"),
        ]
        assert db.execute(text("SELECT count(*) FROM task_completions")).scalar() == 1
        checks = db.execute(
            text(
                "SELECT pg_get_constraintdef(oid) FROM pg_constraint"
                " WHERE conrelid = 'tasks'::regclass AND contype = 'c'"
            )
        ).scalars()
        assert not any("religious" in check for check in checks)
