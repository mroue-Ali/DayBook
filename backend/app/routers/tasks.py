from datetime import UTC, date, datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.dates import next_occurrence
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found
from app.models import Repeat, Task, TaskArea, TaskCompletion
from app.schemas import CompleteIn, DoneOut, TaskIn, TaskOut, TaskPatch
from app.security.auth import require_user

router = APIRouter(prefix="/api/tasks", tags=["tasks"], dependencies=[Depends(require_user)])


def open_tasks(
    db: Session, *, area: TaskArea | None = None, due_by: date | None = None
) -> list[TaskOut]:
    query = select(Task).where(Task.completed_at.is_(None))
    if area is not None:
        query = query.where(Task.area == area)
    if due_by is not None:
        query = query.where(Task.due_on <= due_by)
    order = (Task.due_on.asc().nulls_last(), Task.important.desc(), Task.id)
    return [TaskOut.model_validate(t) for t in db.scalars(query.order_by(*order))]


def completions(
    db: Session, *, area: TaskArea | None = None, on: date | None = None, limit: int = 50
) -> list[DoneOut]:
    latest = select(func.max(TaskCompletion.id)).group_by(TaskCompletion.task_id)
    query = (
        select(TaskCompletion, TaskCompletion.id.in_(latest))
        .join(TaskCompletion.task)
        .options(joinedload(TaskCompletion.task))
        .order_by(TaskCompletion.id.desc())
        .limit(limit)
    )
    if area is not None:
        query = query.where(Task.area == area)
    if on is not None:
        query = query.where(TaskCompletion.completed_on == on)
    return [
        DoneOut(
            id=row.id,
            task_id=row.task_id,
            area=row.task.area,
            title=row.task.title,
            repeat=row.task.repeat,
            due_on=row.due_on,
            completed_on=row.completed_on,
            can_undo=is_latest,
        )
        for row, is_latest in db.execute(query)
    ]


def _locked(db: Session, task_id: int) -> Task:
    task = db.get(Task, task_id, with_for_update=True)
    if task is None:
        raise not_found("TODO")
    return task


def _saved(db: Session, task: Task) -> TaskOut:
    db.commit()
    return TaskOut.model_validate(task)


@router.get("")
def list_open(area: TaskArea | None = None, db: Session = Depends(get_db)) -> list[TaskOut]:
    return open_tasks(db, area=area)


@router.get("/done")
def list_done(
    area: TaskArea | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[DoneOut]:
    return completions(db, area=area, limit=limit)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_task(body: TaskIn, db: Session = Depends(get_db)) -> TaskOut:
    task = Task(**body.model_dump(), anchor_on=body.due_on)
    task.notes = body.notes or None
    db.add(task)
    return _saved(db, task)


@router.patch("/{task_id}")
def update_task(task_id: int, body: TaskPatch, db: Session = Depends(get_db)) -> TaskOut:
    task = _locked(db, task_id)
    if task.completed_at is not None:
        raise conflict("It's already done. Undo it first to change it.")
    previous_due = task.due_on
    for key, value in body.changes().items():
        setattr(task, key, value)
    task.notes = task.notes or None
    if task.repeat is not Repeat.none and task.due_on is None:
        raise bad_request("A repeating TODO needs a date")
    if task.due_on != previous_due:
        task.anchor_on = task.due_on
    return _saved(db, task)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int, db: Session = Depends(get_db)) -> None:
    db.delete(_locked(db, task_id))
    db.commit()


@router.post("/{task_id}/complete")
def complete_task(
    task_id: int,
    body: CompleteIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> TaskOut:
    """Finish it. A repeating one moves to its first date after today instead of closing."""
    task = _locked(db, task_id)
    if task.completed_at is not None or task.due_on != body.due_on:
        raise conflict("That one is already done")
    today = ctx.today()
    db.add(TaskCompletion(task_id=task.id, due_on=task.due_on, completed_on=today))
    if task.repeat is Repeat.none:
        task.completed_at = datetime.fromtimestamp(ctx.clock(), UTC)
    elif task.due_on is not None and task.anchor_on is not None:
        # After today, so days that were missed don't pile up.
        task.due_on = next_occurrence(task.repeat, task.anchor_on, max(today, task.due_on))
    return _saved(db, task)


@router.post("/{task_id}/undo")
def undo_task(task_id: int, db: Session = Depends(get_db)) -> TaskOut:
    """Take back the latest completion."""
    task = _locked(db, task_id)
    last = db.scalar(
        select(TaskCompletion)
        .where(TaskCompletion.task_id == task_id)
        .order_by(TaskCompletion.id.desc())
        .limit(1)
    )
    if last is None:
        raise conflict("It isn't done yet, so there is nothing to undo")
    task.completed_at = None
    task.due_on = last.due_on
    db.delete(last)
    return _saved(db, task)
