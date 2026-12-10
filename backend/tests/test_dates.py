from datetime import date

import pytest

from app.dates import next_occurrence
from app.models import Repeat

D = date.fromisoformat


@pytest.mark.parametrize(
    ("repeat", "anchor", "after", "expected"),
    [
        ("daily", "2026-12-01", "2026-12-03", "2026-12-04"),
        # Weekly stays on the anchor's weekday, however late it was done.
        ("weekly", "2026-12-04", "2026-12-04", "2026-12-11"),
        ("weekly", "2026-12-04", "2026-12-10", "2026-12-11"),
        ("weekly", "2026-12-04", "2026-12-20", "2026-12-25"),
        ("monthly", "2026-12-15", "2026-12-15", "2027-01-15"),
        ("monthly", "2026-11-15", "2026-12-03", "2026-12-15"),
        # The 31st is clamped in a short month, then goes back to the 31st.
        ("monthly", "2027-01-31", "2027-01-31", "2027-02-28"),
        ("monthly", "2027-01-31", "2027-02-28", "2027-03-31"),
        ("yearly", "2026-12-03", "2026-12-03", "2027-12-03"),
        ("yearly", "2024-02-29", "2026-12-03", "2027-02-28"),
        ("yearly", "2024-02-29", "2027-02-28", "2028-02-29"),
    ],
)
def test_next_occurrence(repeat: str, anchor: str, after: str, expected: str) -> None:
    assert next_occurrence(Repeat(repeat), D(anchor), D(after)) == D(expected)
