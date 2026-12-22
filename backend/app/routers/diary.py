import unicodedata

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.dates import month_bounds
from app.db import AppContext, get_context, get_db
from app.ledger import bad_request, commit_unique, conflict
from app.models import DiaryPage
from app.schemas import Day, DiaryFoundOut, DiaryIn, DiaryOut, DiarySearchIn, Month
from app.security.auth import require_user

router = APIRouter(prefix="/api/diary", tags=["diary"], dependencies=[Depends(require_user)])

SNIPPET = 120  # characters
BEFORE = 40  # of them before what was found
SAME_LETTER = str.maketrans({"ى": "ي", "ة": "ه", "ـ": None})  # noqa: RUF001
CHANGED = "This day was changed somewhere else"


def _fold(text: str) -> tuple[str, list[int]]:
    """The text as it is searched, and where each of its characters came from. Case, vowel
    marks and the forms of alef, ya and ta marbuta make no difference."""
    folded: list[str] = []
    origin: list[int] = []
    for index, char in enumerate(text):
        for part in unicodedata.normalize("NFKD", char).translate(SAME_LETTER).casefold():
            if not unicodedata.combining(part):
                folded.append(part)
                origin.append(index)
    return "".join(folded), origin


def _cut(text: str, start: int = 0) -> str:
    end = start + SNIPPET
    return f"{'…' if start else ''}{text[start:end]}{'…' if end < len(text) else ''}"


def _one_line(text: str) -> str:
    return " ".join(text.split())


def find(text: str, query: str) -> str | None:
    """The part of the text around the first match."""
    line = _one_line(text)
    folded, origin = _fold(line)
    wanted = _fold(_one_line(query))[0]
    at = folded.find(wanted) if wanted else -1
    return None if at < 0 else _cut(line, max(origin[at] - BEFORE, 0))


@router.get("")
def written_days(month: Month, db: Session = Depends(get_db)) -> list[DiaryFoundOut]:
    start, end = month_bounds(month)
    pages = db.scalars(
        select(DiaryPage)
        .where(DiaryPage.day >= start, DiaryPage.day < end, DiaryPage.text != "")
        .order_by(DiaryPage.day.desc())
    )
    return [DiaryFoundOut(day=page.day, snippet=_cut(_one_line(page.text))) for page in pages]


@router.post("/search")
def search(body: DiarySearchIn, db: Session = Depends(get_db)) -> list[DiaryFoundOut]:
    """A POST, so that what is searched for stays out of the access logs."""
    pages = db.scalars(select(DiaryPage).order_by(DiaryPage.day.desc()))
    found = ((page.day, find(page.text, body.q)) for page in pages)
    return [DiaryFoundOut(day=day, snippet=snippet) for day, snippet in found if snippet]


@router.get("/{day}")
def read_day(day: Day, db: Session = Depends(get_db)) -> DiaryOut:
    page = db.get(DiaryPage, day)
    return DiaryOut.model_validate(page) if page else DiaryOut(day=day, text="", version=0)


@router.put("/{day}")
def write_day(
    day: Day,
    body: DiaryIn,
    ctx: AppContext = Depends(get_context),
    db: Session = Depends(get_db),
) -> DiaryOut:
    if day > ctx.today():
        raise bad_request("That day hasn't come yet")
    page = db.get(DiaryPage, day, with_for_update=True)
    if body.version != (page.version if page else 0):
        raise conflict(CHANGED)
    if page is None:
        page = DiaryPage(day=day, version=0)
        db.add(page)
    page.text = body.text if body.text.strip() else ""
    page.version += 1
    commit_unique(db, CHANGED)
    return DiaryOut.model_validate(page)
