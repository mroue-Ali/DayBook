"""Freelance projects: time at a price per hour, and what each one still owes me."""

from collections.abc import Iterable
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, conflict, not_found, usable_account, usable_category
from app.models import (
    CategoryKind,
    Project,
    ProjectPayment,
    Transaction,
    TransactionKind,
    WorkSession,
)
from app.schemas import (
    Month,
    ProjectIn,
    ProjectOut,
    ProjectPatch,
    ProjectPaymentIn,
    ProjectPaymentOut,
    SessionIn,
    SessionOut,
    SessionPatch,
)
from app.security.auth import require_user

router = APIRouter(prefix="/api/projects", tags=["projects"], dependencies=[Depends(require_user)])


def _now(ctx: AppContext) -> datetime:
    return datetime.fromtimestamp(ctx.clock(), UTC)


def _seconds(session: WorkSession, now: datetime) -> int:
    """Its finished time plus, while the timer runs, the time since it started."""
    if session.started_at is None:
        return session.seconds
    return session.seconds + max(0, int((now - session.started_at).total_seconds()))


def earned(cent_seconds: int) -> int:
    """Seconds times cents-per-hour, as whole cents (half a cent rounds up)."""
    return (cent_seconds + 1800) // 3600


def session_out(session: WorkSession, now: datetime) -> SessionOut:
    seconds = _seconds(session, now)
    return SessionOut(
        id=session.id,
        worked_on=session.worked_on,
        seconds=seconds,
        rate=session.rate,
        amount=earned(seconds * session.rate),
        running_since=session.started_at,
    )


def projects_out(db: Session, projects: Iterable[Project], now: datetime) -> list[ProjectOut]:
    projects = list(projects)
    ids = [project.id for project in projects]
    finished = {
        project_id: (int(seconds), int(cent_seconds))
        for project_id, seconds, cent_seconds in db.execute(
            select(
                WorkSession.project_id,
                func.sum(WorkSession.seconds),
                func.sum(WorkSession.seconds * WorkSession.rate),
            )
            .where(WorkSession.project_id.in_(ids))
            .group_by(WorkSession.project_id)
        )
    }
    running = {
        session.project_id: session
        for session in db.scalars(
            select(WorkSession).where(
                WorkSession.project_id.in_(ids), WorkSession.started_at.is_not(None)
            )
        )
    }
    entries = db.scalars(
        select(Transaction)
        .where(Transaction.project_payment_id.in_([p.id for x in projects for p in x.payments]))
        .options(joinedload(Transaction.account))
    )
    account = {entry.project_payment_id: entry.account.name for entry in entries}

    result = []
    for project in projects:
        seconds, cent_seconds = finished.get(project.id, (0, 0))
        timer = running.get(project.id)
        if timer is not None:
            extra = _seconds(timer, now) - timer.seconds
            seconds, cent_seconds = seconds + extra, cent_seconds + extra * timer.rate
        paid = sum(p.amount for p in project.payments)
        result.append(
            ProjectOut(
                id=project.id,
                name=project.name,
                hourly_rate=project.hourly_rate,
                note=project.note,
                archived=project.archived,
                seconds=seconds,
                earned=earned(cent_seconds),
                paid=paid,
                pending=earned(cent_seconds) - paid,
                running_since=timer.started_at if timer else None,
                payments=[
                    ProjectPaymentOut(
                        id=p.id, amount=p.amount, paid_on=p.paid_on, account_name=account.get(p.id)
                    )
                    for p in project.payments
                ],
            )
        )
    return result


def all_projects(db: Session, now: datetime) -> list[ProjectOut]:
    """The ones being worked on first, archived ones last."""
    query = (
        select(Project)
        .options(selectinload(Project.payments))
        .order_by(Project.archived, Project.id)
    )
    return projects_out(db, db.scalars(query), now)


def _locked(db: Session, project_id: int) -> Project:
    project = db.get(Project, project_id, with_for_update=True)
    if project is None:
        raise not_found("Project")
    return project


def _open(db: Session, project_id: int) -> Project:
    project = _locked(db, project_id)
    if project.archived:
        raise conflict("This project is archived. Bring it back to record time on it.")
    return project


def _saved(db: Session, project: Project, now: datetime) -> ProjectOut:
    db.commit()
    db.refresh(project, ["payments"])
    return projects_out(db, [project], now)[0]


def _stop(db: Session, session: WorkSession, now: datetime) -> None:
    session.seconds = _seconds(session, now)
    session.started_at = None
    if session.seconds == 0:
        db.delete(session)


def _running(db: Session, project_id: int | None = None) -> list[WorkSession]:
    query = select(WorkSession).where(WorkSession.started_at.is_not(None)).with_for_update()
    if project_id is not None:
        query = query.where(WorkSession.project_id == project_id)
    return list(db.scalars(query))


def _session(db: Session, project_id: int, session_id: int) -> WorkSession:
    session = db.get(WorkSession, session_id, with_for_update=True)
    if session is None or session.project_id != project_id:
        raise not_found("Session")
    return session


# --- projects ------------------------------------------------------------------------------


@router.get("")
def list_projects(
    ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> list[ProjectOut]:
    return all_projects(db, _now(ctx))


@router.post("", status_code=status.HTTP_201_CREATED)
def create_project(
    body: ProjectIn, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> ProjectOut:
    project = Project(**body.model_dump())
    project.note = body.note or None
    db.add(project)
    return _saved(db, project, _now(ctx))


@router.patch("/{project_id}")
def update_project(
    project_id: int,
    body: ProjectPatch,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """A new price applies to time recorded from now on: sessions keep the price they had."""
    project, now = _locked(db, project_id), _now(ctx)
    for key, value in body.changes().items():
        setattr(project, key, value)
    project.note = project.note or None
    if project.archived:
        for session in _running(db, project_id):
            _stop(db, session, now)
    return _saved(db, project, now)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: int, db: Session = Depends(get_db)) -> None:
    """Its time, its payments and the income they recorded go with it (ON DELETE CASCADE)."""
    db.delete(_locked(db, project_id))
    db.commit()


# --- the timer -----------------------------------------------------------------------------


@router.post("/{project_id}/start")
def start_timer(
    project_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> ProjectOut:
    """Start working. Only one timer runs, so any other project's timer stops."""
    project, now = _open(db, project_id), _now(ctx)
    running = _running(db)
    if not any(session.project_id == project_id for session in running):
        for session in running:
            _stop(db, session, now)
        db.add(
            WorkSession(
                project_id=project_id,
                worked_on=ctx.today(),
                rate=project.hourly_rate,
                started_at=now,
            )
        )
    return _saved(db, project, now)


@router.post("/{project_id}/stop")
def stop_timer(
    project_id: int, ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)
) -> ProjectOut:
    project, now = _locked(db, project_id), _now(ctx)
    running = _running(db, project_id)
    if not running:
        raise conflict("The timer isn't running")
    for session in running:
        _stop(db, session, now)
    return _saved(db, project, now)


# --- time ----------------------------------------------------------------------------------


@router.get("/{project_id}/sessions")
def list_sessions(
    project_id: int,
    month: Month,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> list[SessionOut]:
    start, end = month_bounds(month)
    rows = db.scalars(
        select(WorkSession)
        .where(
            WorkSession.project_id == project_id,
            WorkSession.worked_on >= start,
            WorkSession.worked_on < end,
        )
        .order_by(WorkSession.worked_on.desc(), WorkSession.id.desc())
    )
    now = _now(ctx)
    return [session_out(row, now) for row in rows]


@router.post("/{project_id}/sessions", status_code=status.HTTP_201_CREATED)
def add_session(
    project_id: int,
    body: SessionIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> SessionOut:
    """Time typed in by hand, at the project's price now."""
    project = _open(db, project_id)
    session = WorkSession(project_id=project_id, rate=project.hourly_rate, **body.model_dump())
    db.add(session)
    db.commit()
    return session_out(session, _now(ctx))


@router.patch("/{project_id}/sessions/{session_id}")
def update_session(
    project_id: int,
    session_id: int,
    body: SessionPatch,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> SessionOut:
    session = _session(db, project_id, session_id)
    if session.started_at is not None:
        raise conflict("Stop the timer first")
    for key, value in body.changes().items():
        setattr(session, key, value)
    db.commit()
    return session_out(session, _now(ctx))


@router.delete("/{project_id}/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(project_id: int, session_id: int, db: Session = Depends(get_db)) -> None:
    db.delete(_session(db, project_id, session_id))
    db.commit()


# --- getting paid --------------------------------------------------------------------------


@router.post("/{project_id}/payments", status_code=status.HTTP_201_CREATED)
def add_payment(
    project_id: int,
    body: ProjectPaymentIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> ProjectOut:
    """The client paid: income in the account it landed in. More than is pending is allowed."""
    project = _locked(db, project_id)
    if body.account_id is not None:
        account = usable_account(db, body.account_id)
        if body.category_id is not None:
            usable_category(db, body.category_id, area=account.area, kind=CategoryKind.income)
    elif body.category_id is not None:
        raise bad_request("Choose the account too, or leave the category empty")

    payment = ProjectPayment(project_id=project_id, amount=body.amount, paid_on=body.paid_on)
    db.add(payment)
    if body.account_id is not None:
        db.flush()
        db.add(
            Transaction(
                kind=TransactionKind.income,
                account_id=body.account_id,
                category_id=body.category_id,
                amount=body.amount,
                occurred_on=body.paid_on,
                project_payment_id=payment.id,
            )
        )
    return _saved(db, project, _now(ctx))


@router.delete("/{project_id}/payments/{payment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_payment(project_id: int, payment_id: int, db: Session = Depends(get_db)) -> None:
    payment = db.get(ProjectPayment, payment_id)
    if payment is None or payment.project_id != project_id:
        raise not_found("Payment")
    db.delete(payment)
    db.commit()
