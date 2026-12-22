# Religious: today's checklist

2026-12-22

## Why

Ali finds the Religious tab wrong: it shows him all his habits instead of a checklist. He wants
what a follower of Sayyid Khamenei does daily, weekly and on special days, grouped, with the acts
that aren't daily shown on the landing page.

## What Ali decided

- He approved the design below, and chose to have **everything on** from the start.

## Approaches

| | For | Against |
|---|---|---|
| Choose from a ready list | Starts small | Ali has to choose |
| **Everything on (picked)** | Complete from day one | A long list; he stops what he doesn't want |
| Groups only | Quickest | He would type every act himself |

## How it works

### The page

- It shows only today: the Hijri date and what the day is known for, then **Only today** (what
  isn't daily), then **Every day** in three parts: Dawn and morning, Noon and afternoon, Evening
  and night. The current part is open, the others are one line with a count.
- **Manage** (all habits, and correcting the Hijri date) and **Calendar** are their own views.
- The landing page shows today's and tomorrow's acts that aren't daily, and one line for the rest.
- As before: only today can be ticked, the past never changes, and nothing is called late.

### Hijri dates

- Computed from the Umm al-Qura calendar. Sightings differ, so Ali can move the date a day earlier
  or later. That applies from today until he changes it; past days keep the date they had.
- A habit can follow the Hijri calendar: chosen days of one month or of every month, also counted
  from its end, and also on chosen weekdays.
- An act for the night before a Hijri day shows on the evening before it.

### Fasts

- A habit can be marked as a fast. One that repeats never shows on Eid al-Fitr or Eid al-Adha
  (forbidden), nor on Ashura (disliked), and in Ramadan only Ramadan's own fast shows.
- A day shows one fast, the most specific, even when several fall on it.

### The full list

- Added once as ordinary habits, when the new version first starts, so each can be changed or
  stopped. His own habits stay. An act he already has (Quran, Kumayl, Tawassul, Ahd) isn't added
  again, and his own habits that are fasts are marked as fasts.
- Every act comes from a source read on 2026-12-22 (WikiShia, Mafatih al-Jinan, Sayyid Khamenei's
  site). They are recommended acts, not rulings. Where sources disagree on a date, the one
  WikiShia uses was taken.
- My calls: the day for al-Sahifa al-Sajjadiyya (Saturday), and the part of the day where the
  source names none. Left out: fasting all of Rajab and Shaban, and the last day of Shaban, which
  may already be Ramadan.

## For the builder

- `habits` gets `part`, `fast`, `hijri_month`, `hijri_days` and `hijri_eve`. A habit happens once
  only when it has neither weekdays nor Hijri days. `hijri_shifts` keeps from which day the date
  was moved, and by how much. The list lives in its migration; days of note in `app/hijri.py`.
- Outside 1924 to 2077 there is no Hijri date, and Hijri habits don't happen.

## Not in this version

Prayer times, texts of the duas, counting missed prayers, reminders.
