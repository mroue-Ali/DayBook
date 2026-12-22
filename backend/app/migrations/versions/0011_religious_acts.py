"""Adds the daily, weekly and yearly religious acts, once, as ordinary habits.

Read on 2026-12-22 in WikiShia (en.wikishia.net), Mafatih al-Jinan (the ziyarah of each
weekday) and arabic.khamenei.ir (al-Sahifa al-Sajjadiyya). They are recommended acts, not
rulings. See docs/superpowers/specs/2026-12-22-religious-day-design.md.

Revision ID: 0011
Revises: 0010
"""

from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import sqlalchemy as sa
from alembic import context, op

from app.config import Settings

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

habits = sa.table(
    "habits",
    sa.column("title", sa.String),
    sa.column("notes", sa.Text),
    sa.column("part", sa.String),
    sa.column("fast", sa.Boolean),
    sa.column("weekdays", sa.ARRAY(sa.SmallInteger)),
    sa.column("hijri_days", sa.ARRAY(sa.SmallInteger)),
    sa.column("hijri_month", sa.SmallInteger),
    sa.column("hijri_eve", sa.Boolean),
    sa.column("starts_on", sa.Date),
    sa.column("ends_on", sa.Date),
)

MON, TUE, WED, THU, FRI, SAT, SUN = range(7)
EVERY_DAY = list(range(7))
MUHARRAM, SAFAR, RABI_1, _, JUMADA_1, _, RAJAB, SHABAN, RAMADAN, SHAWWAL, QADA, HIJJA = range(1, 13)
FIRST_WEEK = list(range(1, 8))
LAST_WEEK = list(range(-7, 0))
QADR = [19, 21, 23]


def act(title: str, part: str, notes: str | None = None, **when: Any) -> dict[str, Any]:
    return {
        "title": title,
        "part": part,
        "notes": notes,
        "fast": when.get("fast", False),
        "weekdays": when.get("on"),
        "hijri_days": when.get("days"),
        "hijri_month": when.get("month"),
        "hijri_eve": when.get("eve", False),
    }


def daily(title: str, part: str, notes: str | None = None) -> dict[str, Any]:
    return act(title, part, notes, on=EVERY_DAY)


def fast(title: str, notes: str | None = None, **when: Any) -> dict[str, Any]:
    return act(title, "morning", notes, fast=True, **when)


ACTS = [
    # Every day
    daily("Night prayer", "morning", "11 rak'as before Fajr: 8, then shaf' 2 and witr 1"),
    daily("Fajr nafila", "morning", "2 rak'as before the prayer"),
    daily("Fajr prayer", "morning"),
    daily("Dua al-Ahd", "morning"),
    daily("Dhuhr nafila", "noon", "8 rak'as before the prayer"),
    daily("Dhuhr prayer", "noon"),
    daily("Asr nafila", "noon", "8 rak'as before the prayer"),
    daily("Asr prayer", "noon"),
    daily("A page of Quran", "noon"),
    daily("Maghrib prayer", "night"),
    daily("Maghrib nafila", "night", "4 rak'as after the prayer"),
    daily("Isha prayer", "night"),
    daily("Isha nafila", "night", "2 rak'as sitting, after the prayer"),
    daily(
        "Tasbih of Lady Fatima after every prayer",
        "night",
        "34 Allahu akbar, 33 al-hamdu lillah, 33 subhan Allah",
    ),
    # Every week
    act("Ziyarah of the day: the Prophet (ص)", "morning", on=[SAT]),
    act("Ziyarah of the day: Imam Ali and Lady Fatima (ع)", "morning", on=[SUN]),
    act("Ziyarah of the day: Imams al-Hasan and al-Husayn (ع)", "morning", on=[MON]),
    act("Ziyarah of the day: Imams al-Sajjad, al-Baqir and al-Sadiq (ع)", "morning", on=[TUE]),
    act(
        "Ziyarah of the day: Imams al-Kazim, al-Rida, al-Jawad and al-Hadi (ع)",
        "morning",
        on=[WED],
    ),
    act("Ziyarah of the day: Imam al-Askari (ع)", "morning", on=[THU]),
    act("Ziyarah of the day: Imam al-Mahdi (عج)", "morning", on=[FRI]),
    act("Dua al-Tawassul", "night", "The eve of Wednesday", on=[TUE]),
    act("Dua Kumayl", "night", "The eve of Friday", on=[THU]),
    act("Dua al-Nudba", "morning", on=[FRI]),
    act("Friday ghusl", "morning", "From Fajr until noon", on=[FRI]),
    act("Friday prayer", "noon", "In place of Dhuhr", on=[FRI]),
    act("Dua al-Simat", "noon", "The last hours of Friday, before sunset", on=[FRI]),
    act(
        "Al-Sahifa al-Sajjadiyya: dua 5, 20 or 21",
        "night",
        "Slowly, thinking about it. Dua 20 is Makarim al-Akhlaq.",
        on=[SAT],
    ),
    # Every Hijri month
    fast("Fast: white days", days=[13, 14, 15]),
    fast("Fast: first Thursday of the month", on=[THU], days=FIRST_WEEK),
    fast("Fast: first Wednesday after the 10th", on=[WED], days=list(range(11, 18))),
    fast("Fast: last Thursday of the month", on=[THU], days=LAST_WEEK),
    # Muharram and Safar
    fast("Fast of Muharram", month=MUHARRAM, days=[1, 3, 7, 21]),
    act("Ziyarat Ashura and Ziyarat Warith", "morning", month=MUHARRAM, days=[10]),
    act("Ziyarat al-Arbaeen", "morning", "Then 2 rak'as and dua", month=SAFAR, days=[20]),
    # Rabi and Jumada
    fast("Fast: birth of the Prophet (ص)", month=RABI_1, days=[17]),
    fast("Fast: 15 Jumada al-Ula", month=JUMADA_1, days=[15]),
    # Rajab
    act(
        "Eve of 1 and 15 Rajab: ghusl and ziyarah of Imam al-Husayn (ع)",
        "night",
        month=RAJAB,
        days=[1, 15],
        eve=True,
    ),
    act(
        "1 and 15 Rajab: ghusl and ziyarah of Imam al-Husayn (ع)",
        "morning",
        month=RAJAB,
        days=[1, 15],
    ),
    act("Laylat al-Raghaib", "night", month=RAJAB, on=[THU], days=FIRST_WEEK),
    fast("Fast: 1 Rajab", month=RAJAB, days=[1]),
    fast("Fast: 25 Rajab", month=RAJAB, days=[25]),
    fast("Fast: Mab'ath", month=RAJAB, days=[27]),
    act(
        "Eve of Mab'ath: ghusl and ziyarah of Imam Ali (ع)",
        "night",
        month=RAJAB,
        days=[27],
        eve=True,
    ),
    act(
        "Mab'ath: ghusl, salawat, and ziyarah of the Prophet and Imam Ali",
        "morning",
        month=RAJAB,
        days=[27],
    ),
    # Shaban
    act("Munajat Shabaniyya and the salawat of Shaban", "noon", month=SHABAN, days=[*range(1, 31)]),
    fast("Fast: 1 and 3 Shaban", month=SHABAN, days=[1, 3]),
    fast("Fast: end of Shaban", month=SHABAN, days=[-3, -2]),
    act(
        "Eve of 15 Shaban: ghusl, vigil and ziyarah of Imam al-Husayn (ع)",
        "night",
        month=SHABAN,
        days=[15],
        eve=True,
    ),
    act("Eve of 15 Shaban: Dua Kumayl", "night", month=SHABAN, days=[15], eve=True),
    # Ramadan
    fast("Fast of Ramadan", month=RAMADAN, days=[*range(1, 31)]),
    act(
        "First night of Ramadan: ghusl, and dua 43 of al-Sahifa",
        "night",
        month=RAMADAN,
        days=[1],
        eve=True,
    ),
    act("Night of Qadr: ghusl and vigil", "night", month=RAMADAN, days=QADR, eve=True),
    act("Night of Qadr: Jawshan al-Kabir", "night", month=RAMADAN, days=QADR, eve=True),
    act(
        "Night of Qadr: Quran on the head, Surat al-Dukhan and al-Qadr",
        "night",
        month=RAMADAN,
        days=QADR,
        eve=True,
    ),
    act(
        "Night of Qadr: ziyarah of Imam al-Husayn (ع)",
        "night",
        month=RAMADAN,
        days=QADR,
        eve=True,
    ),
    act("Quds Day", "noon", month=RAMADAN, on=[FRI], days=LAST_WEEK),
    # Shawwal and Dhu al-Qada
    act(
        "Eve of Eid al-Fitr: ghusl, takbirs, and ziyarah of Imam al-Husayn (ع)",
        "night",
        month=SHAWWAL,
        days=[1],
        eve=True,
    ),
    act(
        "Eid al-Fitr: ghusl, takbirs, eat something, then the Eid prayer",
        "morning",
        month=SHAWWAL,
        days=[1],
    ),
    act("Eid al-Fitr: Dua al-Nudba", "morning", month=SHAWWAL, days=[1]),
    fast("Fast of Shawwal", month=SHAWWAL, days=[*range(4, 10)]),
    fast("Fast: Dahw al-Ard", month=QADA, days=[25]),
    act("Dahw al-Ard: ghusl, and 2 rak'as at noon", "noon", month=QADA, days=[25]),
    # Dhu al-Hijja
    fast(
        "Fast of Dhu al-Hijja",
        "On the 9th, only if it doesn't leave you too weak for the dua of Arafa",
        month=HIJJA,
        days=[*range(1, 10)],
    ),
    act("Arafa: the dua of Imam al-Husayn (ع)", "noon", month=HIJJA, days=[9]),
    act("Arafa: ghusl and ziyarah of Imam al-Husayn (ع)", "noon", month=HIJJA, days=[9]),
    act("Eid al-Adha: Dua al-Nudba", "morning", month=HIJJA, days=[10]),
    fast("Fast: Eid al-Ghadir", month=HIJJA, days=[18]),
    act("Ghadir: ghusl, Ziyarat Amin Allah and Dua al-Nudba", "morning", month=HIJJA, days=[18]),
    act("Ghadir: greet and visit the believers", "noon", month=HIJJA, days=[18]),
    fast("Fast: Mubahala", month=HIJJA, days=[24]),
    act("Mubahala: ghusl", "morning", month=HIJJA, days=[24]),
]

# If a habit already has one of these words, the act isn't added a second time.
ALREADY = {
    "A page of Quran": ("quran", "qur'an", "قرآن", "قران", "القرءان"),
    "Dua Kumayl": ("kumayl", "komeil", "kumail", "كميل"),
    "Dua al-Tawassul": ("tawassul", "tawasul", "توسل"),
    "Dua al-Ahd": ("al-ahd", "العهد"),
}
FAST_WORDS = ("fast", "صوم", "صيام")


def _today() -> date:
    # The app passes its timezone in; the `alembic` command line falls back to the environment.
    zone = context.config.get_main_option("app_timezone") or Settings().timezone
    return datetime.now(ZoneInfo(zone)).date()


def upgrade() -> None:
    db, today = op.get_bind(), _today()
    current = sa.or_(habits.c.ends_on.is_(None), habits.c.ends_on >= today)
    db.execute(
        sa.update(habits)
        .where(
            current,
            habits.c.title.not_ilike("%breakfast%"),
            sa.or_(*(habits.c.title.ilike(f"%{word}%") for word in FAST_WORDS)),
        )
        .values(fast=True)
    )
    titles = [title.lower() for title in db.scalars(sa.select(habits.c.title).where(current))]

    def there(name: str) -> bool:
        words = ALREADY.get(name, ())
        return any(word in title for title in titles for word in words)

    rows = [{**a, "starts_on": today} for a in ACTS if not there(a["title"])]
    db.execute(sa.insert(habits), rows)


def downgrade() -> None:
    """The acts stay: they are ordinary habits now, some with ticks."""
