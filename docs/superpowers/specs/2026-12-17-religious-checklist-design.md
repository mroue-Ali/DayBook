# Religious: a daily checklist

2026-12-17

## Why

Ali wants Work, Personal and Religious to be three different things, not one task list with a
label. Religious is a checklist for each day of his life: a page of Quran every day, a du'aa
every Monday, fasting every Monday and Thursday. He wants to see today and tomorrow, and to
look back at what he did not do. Calling a missed day "overdue", like a payment, is wrong.

The current tasks can't do this. A repeating task is one row whose date moves forward when it
is finished, so a skipped day is never recorded, and it can't repeat on two weekdays.

## What Ali decided

- Three separate sections, each with its own storage and screen.
- The landing page shows today and tomorrow.
- A calendar shows what each day has. Past days show what was not done and can't be edited.
- Nothing religious is ever "late" or "overdue".
- Work comes after this, with its own design: boards for freelance projects and for separate
  lists.
- Personal stays as it is.

Everything else below is my call.

## Approaches

| | For | Against |
|---|---|---|
| **Its own tables for habits and ticks (picked)** | Missed days are known, and no due-date logic is involved | More to build |
| Stretch the current tasks | Quicker | Keeps the moving date that causes "overdue" and forgets missed days |

## How it works

### Habits

- A habit has a title, optional notes, and when it happens: **every day**, **chosen weekdays**,
  or **one date**. A repeating habit also has a start date, today by default.
- A new habit can't start in the past.
- Days before a habit starts don't count as missed.

### Ticking

- Only today can be ticked or unticked. Tomorrow and later are shown but can't be ticked yet.
- The day changes at midnight in the `TIMEZONE` setting. After that, yesterday is closed.
- The backend enforces this, not only the screen.

### Changing, stopping and deleting

The past always shows what was asked of Ali at the time.

- A change applies from today, or from tomorrow if today is already ticked. Earlier days keep
  the old title, notes and weekdays. This includes fixing a typo.
- **Stop** ends a habit from the same point, and its earlier days stay in the calendar.
- **Delete** is offered only while a habit has no past day and today isn't ticked. Otherwise
  the button is Stop.
- A one-date habit can't be changed once its day has passed.

### Landing page

A **Religious** card with two short lists, Today and Tomorrow. Today's rows can be ticked. The
"Today's tasks" card keeps only work and personal tasks.

### Religious tab in Tasks

- Today and Tomorrow, the same lists as on the landing page.
- A month calendar with weeks starting on Monday. A day shows how many were done out of how
  many, such as `2/3`; future days show only how many are planned. A day with nothing is blank.
- Choosing a day lists its habits: done, not done (grey, never red) or planned.
- "My habits" lists the current and upcoming ones, to add, change or stop them.

The "All" tab then covers work and personal only. Religious is no longer a choice when adding
a task.

## Existing religious tasks

They are converted once, when the new version first starts:

| Today's task | Becomes |
|---|---|
| Daily or weekly | A habit from today, or from its next date if that is later. Weekly uses its weekday. |
| One date, not done | A one-date habit on that date, or today if the date has passed |
| Monthly, yearly or no date | A **personal** task, unchanged, because a habit can't express it |
| Finished | A finished **personal** task |

A daily or weekly one already finished today starts today and stays ticked, if today is one of
its days. Habits have no "important" flag, so that is dropped. Older ticks of
converted repeating tasks are **deleted**: without the missed days they would make a misleading
history. The calendar starts on the day of the switch.

## For the builder

- `habits`: `title`, `notes`, `weekdays` (a set of days, or null for one date), `starts_on`
  and `ends_on` (null while it continues). `habit_ticks`: `habit_id` and `day`, unique
  together. What is missed is computed, never stored.
- Let `kept` be today if today is ticked, otherwise yesterday. If `starts_on` is after `kept`,
  change or delete the row itself. Otherwise set `ends_on` to `kept`, and for a change add a
  new row that starts the day after.
- A tick names its day. The backend refuses any day but `ctx.today()`, and any habit that
  doesn't happen that day, so a page left open past midnight can't tick the wrong day. The
  page reloads its data when the day changes.
- `religious` leaves `TaskArea`, with a migration for the conversion. It uses the `TIMEZONE`
  day, not UTC.
- The new router needs `require_user`, and titles and notes use `dir="auto"`.
- Test: weekdays, start and end days, refused past and future ticks, changes and stops with
  and without today ticked, month counts, midnight in `TIMEZONE`, and every conversion row.
- Update `CLAUDE.md` with the rule that past days are read-only.

## Not in this version

Prayer times, Hijri dates, reminders, streaks, monthly or yearly habits, and making up a missed
day.
