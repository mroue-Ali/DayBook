from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.ledger import area_summary
from app.models import LoanDirection, MoneyArea
from app.routers.bills import all_bills
from app.routers.loans import all_loans
from app.routers.projects import all_projects
from app.routers.savings import all_savings
from app.routers.tasks import completions, open_tasks
from app.routers.work import cards_done, due_cards
from app.schemas import TodayOut
from app.security.auth import require_user

router = APIRouter(prefix="/api/today", tags=["today"], dependencies=[Depends(require_user)])

WARNING = timedelta(days=7)


@router.get("")
def today(ctx: AppContext = Depends(get_context), db: Session = Depends(get_db)) -> TodayOut:
    day = ctx.today()
    month = month_bounds(f"{day:%Y-%m}")
    loans = [loan for loan in all_loans(db) if not loan.settled]
    savings = all_savings(db)
    projects = all_projects(db, datetime.fromtimestamp(ctx.clock(), UTC))
    return TodayOut(
        date=day,
        personal=area_summary(db, MoneyArea.personal, *month),
        business=area_summary(db, MoneyArea.business, *month),
        i_owe=sum(x.remaining for x in loans if x.direction is LoanDirection.i_owe),
        owed_to_me=sum(x.remaining for x in loans if x.direction is LoanDirection.owed_to_me),
        loans_due=[x for x in loans if x.due_on is not None and x.due_on <= day + WARNING],
        bills_due=all_bills(db, due_by=day + WARNING),
        saved=sum(x.balance for x in savings),
        savings_due=[x for x in savings if x.due_on is not None and x.due_on <= day],
        freelance_pending=sum(x.pending for x in projects if not x.archived),
        tasks=open_tasks(db, due_by=day),
        done_today=completions(db, on=day),
        cards=due_cards(db, day),
        cards_done=cards_done(db, day),
    )
