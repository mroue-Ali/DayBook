# Religious: easy to track every day

2026-12-22. Changes the page of `2026-12-22-religious-day-design.md`; its Hijri dates, fasts and
list of acts stay.

## Why

Ali doesn't find the checklist easy to track every day. The five prayers are lost among similar
rows, each act has a small tick of its own, and there is no way to see the week or to tick what
was done after midnight. He asked to take ideas from similar apps.

## What Ali decided

- He approved a clickable mockup of the pages below, including filling in yesterday.

## Approaches

| | For | Against |
|---|---|---|
| **Prayers first, extras by part of the day (picked)** | A day takes a few taps | Extras of other parts are one tap away |
| One grid of all acts and days | Everything in one place | Too dense for a phone |
| Points and streaks, as in other apps | Motivating to some | Worship shouldn't feel like a score |

## How it works

- **Today:** five big prayer buttons, and one button each for Dhuhr and Asr, and Maghrib and Isha,
  prayed together. Then what is only for today, then the extras of the current part of the day.
  The whole row can be tapped, and a tap shows at once.
- **Week:** one row per daily act and one circle per day, for the last seven days. Under it,
  **Yesterday** can be filled in like today. Older days never change.
- **Calendar** and **Manage** stay as they were.
- The landing page has the prayer buttons too, above what is only for today.

## For the builder

- `habits.prayer` says which of the five a habit is. The migration sets it on the ones from the
  list; the habit's dialog can change it, so a renamed or new one can get its button.
- `GET /api/habits/week` is the last seven days, today last.
- Ticks change the cached days first and are sent one after the other (`useTick`).

## Not in this version

Prayer times, late or in congregation, counting missed prayers, reminders.
