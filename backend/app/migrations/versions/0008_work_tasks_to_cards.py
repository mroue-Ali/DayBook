"""Work tasks become cards on a "General" list, and the tasks left are all personal.

Revision ID: 0008
Revises: 0007
"""

from datetime import date, datetime
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from alembic import context, op

from app.config import Settings

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

tasks = sa.table(
    "tasks",
    sa.column("id", sa.Integer),
    sa.column("area", sa.String),
    sa.column("title", sa.String),
    sa.column("notes", sa.Text),
    sa.column("important", sa.Boolean),
    sa.column("due_on", sa.Date),
    sa.column("repeat", sa.String),
    sa.column("completed_at", sa.DateTime(timezone=True)),
    sa.column("created_at", sa.DateTime(timezone=True)),
)
completions = sa.table(
    "task_completions", sa.column("task_id", sa.Integer), sa.column("completed_on", sa.Date)
)
work_lists = sa.table("work_lists", sa.column("id", sa.Integer), sa.column("name", sa.String))
cards = sa.table(
    "cards",
    sa.column("list_id", sa.Integer),
    sa.column("title", sa.String),
    sa.column("notes", sa.Text),
    sa.column("important", sa.Boolean),
    sa.column("due_on", sa.Date),
    sa.column("stage", sa.String),
    sa.column("position", sa.Integer),
    sa.column("done_on", sa.Date),
    sa.column("created_at", sa.DateTime(timezone=True)),
)


def _day(moment: datetime) -> date:
    # The app passes its timezone in; the `alembic` command line falls back to the environment.
    zone = context.config.get_main_option("app_timezone") or Settings().timezone
    return moment.astimezone(ZoneInfo(zone)).date()


def upgrade() -> None:
    db = op.get_bind()
    # Cards don't repeat, so the repeating ones stay tasks.
    converted = sa.and_(tasks.c.area == "work", tasks.c.repeat == "none")
    finished_on = (
        sa.select(sa.func.max(completions.c.completed_on))
        .where(completions.c.task_id == tasks.c.id)
        .scalar_subquery()
    )
    rows = db.execute(
        sa.select(tasks, finished_on.label("finished_on"))
        .where(converted)
        .order_by(tasks.c.due_on.asc().nulls_last(), tasks.c.important.desc(), tasks.c.id)
    ).all()
    if rows:
        list_id = db.execute(
            sa.insert(work_lists).values(name="General").returning(work_lists.c.id)
        ).scalar_one()
        for position, row in enumerate(rows):
            done = row.completed_at is not None
            db.execute(
                sa.insert(cards).values(
                    list_id=list_id,
                    title=row.title,
                    notes=row.notes,
                    important=row.important,
                    due_on=row.due_on,
                    stage="done" if done else "todo",
                    position=position,
                    done_on=(row.finished_on or _day(row.completed_at)) if done else None,
                    created_at=row.created_at,
                )
            )
        db.execute(sa.delete(tasks).where(converted))
    op.drop_constraint(op.f("ck_tasks_area"), "tasks", type_="check")
    op.drop_column("tasks", "area")


def downgrade() -> None:
    """Every task left is personal. The converted ones stay cards."""
    op.add_column(
        "tasks",
        sa.Column("area", sa.String(length=20), server_default="personal", nullable=False),
    )
    op.alter_column("tasks", "area", server_default=None)
    op.create_check_constraint(op.f("ck_tasks_area"), "tasks", "area IN ('work', 'personal')")
