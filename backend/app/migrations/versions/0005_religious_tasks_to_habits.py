"""Religious tasks become habits, and tasks are only work or personal.

Revision ID: 0005
Revises: 0004
"""

from datetime import date, datetime
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from alembic import context, op

from app.config import Settings

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

tasks = sa.table(
    "tasks",
    sa.column("id", sa.Integer),
    sa.column("area", sa.String),
    sa.column("title", sa.String),
    sa.column("notes", sa.Text),
    sa.column("due_on", sa.Date),
    sa.column("repeat", sa.String),
    sa.column("anchor_on", sa.Date),
    sa.column("completed_at", sa.DateTime(timezone=True)),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
completions = sa.table(
    "task_completions", sa.column("task_id", sa.Integer), sa.column("completed_on", sa.Date)
)
habits = sa.table(
    "habits",
    sa.column("id", sa.Integer),
    sa.column("title", sa.String),
    sa.column("notes", sa.Text),
    sa.column("weekdays", sa.ARRAY(sa.SmallInteger)),
    sa.column("starts_on", sa.Date),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
ticks = sa.table("habit_ticks", sa.column("habit_id", sa.Integer), sa.column("day", sa.Date))


def _today() -> date:
    # The app passes its timezone in; the `alembic` command line falls back to the environment.
    zone = context.config.get_main_option("app_timezone") or Settings().timezone
    return datetime.now(ZoneInfo(zone)).date()


def upgrade() -> None:
    db, today = op.get_bind(), _today()
    done_today = set(
        db.scalars(sa.select(completions.c.task_id).where(completions.c.completed_on == today))
    )
    # Monthly, yearly, undated and finished ones can't be habits. They stay tasks.
    rows = db.execute(
        sa.select(tasks)
        .where(
            tasks.c.area == "religious",
            tasks.c.completed_at.is_(None),
            tasks.c.due_on.is_not(None),
            tasks.c.repeat.in_(["none", "daily", "weekly"]),
        )
        .order_by(tasks.c.id)
    ).all()
    for row in rows:
        weekdays = {
            "none": None,
            "daily": list(range(7)),
            "weekly": [row.anchor_on.weekday()] if row.anchor_on else None,
        }[row.repeat]
        ticked = weekdays is not None and today.weekday() in weekdays and row.id in done_today
        habit_id = db.execute(
            sa.insert(habits)
            .values(
                title=row.title,
                notes=row.notes,
                weekdays=weekdays,
                starts_on=today if ticked else max(row.due_on, today),
                created_at=row.created_at,
            )
            .returning(habits.c.id)
        ).scalar_one()
        if ticked:
            db.execute(sa.insert(ticks).values(habit_id=habit_id, day=today))
        db.execute(sa.delete(tasks).where(tasks.c.id == row.id))
    db.execute(sa.update(tasks).where(tasks.c.area == "religious").values(area="personal"))
    op.drop_constraint(op.f("ck_tasks_area"), "tasks", type_="check")
    op.create_check_constraint(op.f("ck_tasks_area"), "tasks", "area IN ('work', 'personal')")


def downgrade() -> None:
    """Allows religious tasks again. The converted ones stay habits."""
    op.drop_constraint(op.f("ck_tasks_area"), "tasks", type_="check")
    op.create_check_constraint(
        op.f("ck_tasks_area"), "tasks", "area IN ('work', 'personal', 'religious')"
    )
