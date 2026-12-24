# Habits: gaining good ones and stopping bad ones

2026-12-24

## Why

Ali has a list of habits he wants to gain (cold shower, out of bed at the alarm, clean the room,
read) and to stop (biting nails, phone in the toilet, bad videos, wasting time, anger, waiting
for care). Religious was meant to carry this too, but it stays for simple religious acts. He wants
a page of its own that works the way habits are usually built: a few at a time, not all at once.

## What Ali decided

- A standalone page, separate from Religious.
- Both kinds on it: habits to gain and habits to stop.
- Not all at the same time.
- Anger and waiting for care go on it as habits, written as what he does when the feeling comes.

Everything else below is my call.

## Approaches

| | For | Against |
|---|---|---|
| **Its own page and tables: a few now, the rest waiting (picked)** | Fits how habits are built; a stop habit can count clean days | A second thing named "habit" in the code |
| Add them to Religious | Nothing new to build | Ali wants Religious simple; it has no waiting list and can't count clean days |
| Repeating tasks in Tasks | Already there | A task can't be "stopped", and nothing limits how many run at once |

## How it works

- **Habits** is a page in the menu, under Workspace. It has three lists:
  - **Now**: the ones he is working on. At most three.
  - **Later**: the rest, in the order he wants to take them. He can reorder them.
  - **Kept**: the ones that became part of him.
- A habit has a name, a kind (**gain** or **stop**) and a plan line: "After ___, I ___" for a
  gain, "When ___, I ___ instead" for a stop. The plan can wait while the habit is in Later, but
  starting it asks for one.
- Every habit is daily.
- **Gain**: he ticks it on the day he did it. It shows how many of the last 14 days were done.
- **Stop**: it shows the clean days since the last slip. **Slipped** records a slip for the day and
  asks what set it off (he may leave that empty). The count starts again; past slips and their
  notes stay and are listed under the habit.
- Only today and yesterday can be ticked, marked as a slip, or undone, as on Religious.
- After 60 days in Now, a gain done on 24 of the last 30 days, or a stop with 30 clean days, is
  offered for Kept. It is only an offer. He can also move a habit to Kept or back to Later himself
  at any time.
- When Now has room and Later isn't empty, the page offers the first one in Later.
- A Kept habit that came back can be started again. Its count starts from that day; its history
  stays.
- The Now habits also show on Today, where they can be ticked or marked as a slip.
- A habit can be deleted, after asking, with everything recorded on it.

```
Now (3)
  ☐ Out of bed at the alarm          12 of 14 days
     After the alarm, feet on the floor
  ☐ Cold shower                       5 of 14 days
  ✋ No phone in the toilet            9 clean days   [Slipped]
     When I go, the phone stays on the desk
Later (6)   Stop biting nails · Clean room · Read · ...
Kept (0)
```

## For the builder

- "Habit" in the code already means a religious act (`Habit`, `/api/habits`). These are `Aim`
  (`aims`, `/api/aims`, `routers/aims.py`); the screen says Habits. Nothing is shared with
  `routers/habits.py`.
- `aims`: `title`, `kind` (gain or stop), `plan` (nullable), `position` (order in Later),
  `started_on` and `kept_on` (both nullable). Where it is, is computed: Later has no
  `started_on`, Now has one and no `kept_on`, Kept has `kept_on`.
- `aim_marks`: `aim_id` and `day` as the key, `note` (nullable). For a gain it means done that
  day; for a stop, a slip that day. One per day: a second slip on a day only changes the note.
- The counts are computed, never stored, and only read marks from `started_on` on. Clean days are
  the days from the last slip (or from `started_on`) to today, so a habit started or slipped
  today shows 0.
- The backend refuses a fourth habit in Now, starting one without a plan, and a mark on a day
  other than today or yesterday or on a habit that isn't in Now.
- "Today" is `ctx.today()`. Names, plans and notes may be Arabic: `dir="auto"`.
- Add a line for this to the Rules in `CLAUDE.md`, and the spec to its list.

## Not in this version

Reminders, habits on certain weekdays only, counting several times a day, charts, and any link
to Religious or the diary.
